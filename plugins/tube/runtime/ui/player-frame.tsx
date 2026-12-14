import { useEffect, useMemo, useRef, useState } from 'react'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { chapterAt, parseChapters } from '../chapters'
import { createYtController, embedUrl, type YtController, type YtState } from '../player/yt-frame'
import { fetchSegments, getActions, segmentToSkip, segmentUnder, type SbSegment } from '../sponsorblock'
import { useTubeText } from '../tube-strings'

export type Platform = 'tv' | 'desktop' | 'phone'
const STEP_SEC = 10
/** Kontrollerna tonar bort när inget hänt på en stund; vilken tangent som helst tar fram dem. */
const CONTROLS_REST_MS = 4000
const SKIPPED_NOTE_MS = 3500
/** Så länge litar vi på vårt eget senaste spolmål i stället för spelarens rapport. */
const SEEK_SETTLE_MS = 1200

export function formatClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec))
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), r = s % 60
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}` : `${m}:${String(r).padStart(2, '0')}`
}

/**
 * LUMOVIS RAM RUNT YOUTUBES SPELARE (Y1, spec §2.1 väg A).
 *
 * Bilden är YouTubes egen inbäddade spelare (youtube-nocookie, `controls=0`);
 * allt runt den är vårt: fjärrstyrning, tidslinje med kapitel ur beskrivningen
 * och SponsorBlock-segment, "Hoppa över". Ingen extraktion, inget ljud utan
 * bild — spelaren är YouTubes.
 *
 * Måtten på TV följer Live TV:s skala (rubrik 26, text 21/19, knappar 56).
 */
export function PlayerFrame({ videoId, description, platform, onClose, onEnded, onProgress, startSec, controllerFactory = createYtController, loadSegments = fetchSegments }: {
  videoId: string
  /** Videons beskrivning, när den är känd: kapitlen läses ur den. */
  description?: string
  platform: Platform
  onClose(): void
  /** Videon tog slut: anroparen väljer nästa i sitt sammanhang. */
  onEnded?(): void
  /** Varje rapport från spelaren: anroparen minns titel och position. */
  onProgress?(state: YtState): void
  startSec?: number
  controllerFactory?: typeof createYtController
  loadSegments?: (videoId: string) => Promise<SbSegment[]>
}) {
  const { tt } = useTubeText()
  const tv = platform === 'tv'
  const frameRef = useRef<HTMLIFrameElement | null>(null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const controller = useRef<YtController | null>(null)
  const [state, setState] = useState<YtState>({ positionSec: 0, durationSec: 0, status: 'loading', title: '', author: '' })
  const [segments, setSegments] = useState<SbSegment[]>([])
  const [skipped, setSkipped] = useState<SbSegment | null>(null)
  const [controlsShown, setControlsShown] = useState(true)
  const done = useRef(new Set<string>())
  const lastSeek = useRef<{ to: number; at: number } | null>(null)
  const actions = useMemo(() => getActions(), [])
  const src = useMemo(() => embedUrl(videoId, typeof window !== 'undefined' ? window.location.origin : '', startSec), [videoId, startSec])

  const onProgressRef = useRef(onProgress)
  onProgressRef.current = onProgress
  useEffect(() => {
    const c = controllerFactory({ frameWindow: () => frameRef.current?.contentWindow ?? null, onState: (next) => { setState(next); onProgressRef.current?.(next) } })
    controller.current = c
    c.connect()
    return () => { c.dispose(); controller.current = null }
  }, [videoId, controllerFactory])

  useEffect(() => {
    let alive = true
    done.current = new Set()
    setSegments([])
    void loadSegments(videoId).then((s) => { if (alive) setSegments(s) })
    return () => { alive = false }
  }, [videoId, loadSegments])

  // SponsorBlock: ett "skip"-segment hoppas över en gång; sedan får man spola in i det själv.
  useEffect(() => {
    const hit = segmentToSkip(segments, actions, state.positionSec, done.current)
    if (!hit) return
    done.current.add(hit.uuid)
    controller.current?.seek(hit.endSec)
    // Ett spoltryck strax efter räknas från hoppets mål, inte från trycket före.
    lastSeek.current = { to: hit.endSec, at: Date.now() }
    setSkipped(hit)
  }, [segments, actions, state.positionSec])
  useEffect(() => {
    if (!skipped) return
    const timer = setTimeout(() => setSkipped(null), SKIPPED_NOTE_MS)
    return () => clearTimeout(timer)
  }, [skipped])

  const [started, setStarted] = useState(false)
  useEffect(() => { if (state.status === 'playing') setStarted(true) }, [state.status])
  const ended = state.status === 'ended'
  const onEndedRef = useRef(onEnded)
  onEndedRef.current = onEnded
  useEffect(() => { if (ended) onEndedRef.current?.() }, [ended])

  // En video är öppen: resten av appen får veta (musiken pausar, mini-spelare
  // viker), samma signal som Live TV:s spelare skickar.
  useEffect(() => {
    if (typeof window === 'undefined') return
    window.dispatchEvent(new CustomEvent('lumio-player-open', { detail: { open: true } }))
    return () => { window.dispatchEvent(new CustomEvent('lumio-player-open', { detail: { open: false } })) }
  }, [])

  // Fokus in i ramen, och kontrollerna vilar när inget händer medan det spelar.
  useEffect(() => { rootRef.current?.focus({ preventScroll: true }) }, [])
  const restTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const wake = () => {
    setControlsShown(true)
    if (restTimer.current) clearTimeout(restTimer.current)
    restTimer.current = setTimeout(() => setControlsShown(false), CONTROLS_REST_MS)
  }
  useEffect(() => { wake(); return () => { if (restTimer.current) clearTimeout(restTimer.current) } }, [])
  const visible = controlsShown || state.status !== 'playing'

  const playing = state.status === 'playing' || state.status === 'buffering'
  const toggle = () => { if (playing) controller.current?.pause(); else controller.current?.play() }
  // Spelaren rapporterar positionen några gånger i sekunden. Flera tryck i
  // följd räknas därför från dit vi senast spolade, inte från en gammal rapport.
  const seekBy = (delta: number) => {
    const max = state.durationSec > 0 ? state.durationSec - 1 : Number.MAX_SAFE_INTEGER
    const recent = lastSeek.current && Date.now() - lastSeek.current.at < SEEK_SETTLE_MS ? lastSeek.current.to : null
    const to = Math.min(max, Math.max(0, (recent ?? state.positionSec) + delta))
    lastSeek.current = { to, at: Date.now() }
    controller.current?.seek(to)
  }
  const onKeyDown = (e: React.KeyboardEvent) => {
    wake()
    if (e.key === 'Escape' || e.key === 'Backspace' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); e.stopPropagation(); onClose(); return }
    if ((e.target as HTMLElement).closest('[data-f]')) return // knapparna sköter OK själva
    // stopPropagation: appens fokusmotor lyssnar på window och hade annars
    // flyttat fokus till en knapp på första trycket — sedan gick det inte att spola.
    if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); seekBy(-STEP_SEC) }
    else if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); seekBy(STEP_SEC) }
    else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); toggle() }
  }

  const chapters = useMemo(() => parseChapters(description ?? '', state.durationSec || undefined), [description, state.durationSec])
  const chapterIndex = chapterAt(chapters, state.positionSec)
  const under = segmentUnder(segments, actions, state.positionSec)
  const askSkip = under && (actions[under.category] === 'ask' || done.current.has(under.uuid)) ? under : null
  const duration = state.durationSec
  const pct = (sec: number) => (duration > 0 ? `${Math.min(100, Math.max(0, (sec / duration) * 100))}%` : '0%')
  const size = (phone: number, desktop: number, tvPx: number) => (tv ? tvPx : platform === 'phone' ? phone : desktop)
  const round = { width: size(44, 48, 56), height: size(44, 48, 56), borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 } as const

  return (
    <div ref={rootRef} data-testid="tube-player" data-panel-root="" tabIndex={-1} onKeyDown={onKeyDown} onMouseMove={wake}
      style={{ position: 'fixed', inset: 0, zIndex: 80, background: '#000', color: TV.text, fontFamily: TV.font, outline: 'none' }}>
      <iframe ref={frameRef} data-testid="tube-frame" src={src} title={state.title || 'YouTube'} allow="autoplay; encrypted-media; picture-in-picture" referrerPolicy="strict-origin-when-cross-origin"
        // Ramen tar aldrig fokus, och på TV aldrig pekaren. Med pekskärm eller mus går
        // den att trycka i TILLS videon startat: YouTube kan kräva ett eget tryck
        // (blockerad autostart, samtycke, åldersspärr) som vi inte kan ge åt den.
        tabIndex={-1} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', border: 0, pointerEvents: tv || started ? 'none' : 'auto' }} />

      {state.status === 'error' ? (
        <div role="alert" style={{ position: 'absolute', left: 0, right: 0, top: '42%', textAlign: 'center', fontSize: size(16, 18, 23), color: '#e5a03a' }}>{tt('cantPlay')}</div>
      ) : null}

      {skipped ? (
        <div data-testid="tube-skipped" role="status" style={{ position: 'absolute', top: size(16, 24, 40), right: size(16, 24, 48), padding: tv ? '14px 26px' : '10px 18px', borderRadius: 999, background: 'rgba(8,8,10,0.82)', border: '1px solid rgba(255,255,255,0.14)', fontSize: size(14, 15, 21) }}>
          {tt('skipped', { what: tt(skipped.category) })}
        </div>
      ) : null}

      {askSkip ? (
        <div {...station(() => { done.current.add(askSkip.uuid); controller.current?.seek(askSkip.endSec) }, undefined, { 'data-testid': 'tube-skip' })}
          style={{ position: 'absolute', right: size(16, 24, 48), bottom: size(120, 150, 210), height: size(44, 48, 56), padding: tv ? '0 26px' : '0 18px', borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', fontSize: size(15, 16, 21), fontWeight: 600, cursor: 'pointer' }}>
          {tt('skip', { what: tt(askSkip.category) })}
        </div>
      ) : null}

      <div data-testid="tube-controls" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, padding: tv ? '120px 48px 44px' : '80px 24px 20px', background: 'linear-gradient(to top, rgba(0,0,0,0.88), rgba(0,0,0,0))', opacity: visible ? 1 : 0, transition: 'opacity .25s', pointerEvents: visible ? 'auto' : 'none' }}>
        <div data-testid="tube-title" style={{ fontSize: size(17, 20, 26), fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{state.title}</div>
        <div style={{ display: 'flex', gap: 12, fontSize: size(13, 15, 19), color: TV.dim, marginTop: 4 }}>
          <span>{state.author}</span>
          {chapterIndex >= 0 ? <span data-testid="tube-chapter" style={{ color: TV.text }}>{chapters[chapterIndex]!.title}</span> : null}
        </div>
        <div style={{ position: 'relative', height: tv ? 8 : 5, borderRadius: 4, background: 'rgba(255,255,255,0.22)', margin: tv ? '22px 0 18px' : '14px 0 12px' }}>
          {segments.filter((s) => actions[s.category] !== 'off').map((s) => (
            <div key={s.uuid} data-testid="tube-segment-mark" style={{ position: 'absolute', top: 0, bottom: 0, left: pct(s.startSec), width: `calc(${pct(s.endSec)} - ${pct(s.startSec)})`, background: '#35c46b', borderRadius: 4 }} />
          ))}
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: pct(state.positionSec), background: '#fff', borderRadius: 4, opacity: 0.92 }} />
          {chapters.slice(1).map((c) => (
            <div key={c.startSec} data-testid="tube-chapter-mark" style={{ position: 'absolute', top: -2, bottom: -2, left: pct(c.startSec), width: 2, background: '#000' }} />
          ))}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: tv ? 14 : 10 }}>
          <div {...station(() => seekBy(-STEP_SEC), undefined, { 'data-testid': 'tube-back10', 'aria-label': tt('back10') })} style={round}><StepIcon dir="back" size={size(22, 24, 28)} /></div>
          <div {...station(toggle, undefined, { 'data-testid': 'tube-toggle', 'data-init': '', 'aria-label': playing ? tt('pause') : tt('play') })} style={{ ...round, background: '#fff', color: '#000' }}>
            {playing ? <Icons.Pause size={size(20, 22, 26)} /> : <Icons.Play size={size(20, 22, 26)} />}
          </div>
          <div {...station(() => seekBy(STEP_SEC), undefined, { 'data-testid': 'tube-forward10', 'aria-label': tt('forward10') })} style={round}><StepIcon dir="forward" size={size(22, 24, 28)} /></div>
          <div data-testid="tube-time" style={{ fontSize: size(14, 16, 21), fontVariantNumeric: 'tabular-nums', marginLeft: 8 }}>{formatClock(state.positionSec)} / {formatClock(duration)}</div>
          <div style={{ flex: 1 }} />
          <div {...station(onClose, undefined, { 'data-testid': 'tube-close', 'aria-label': tt('close') })} style={round}>
            <svg width={size(20, 22, 26)} height={size(20, 22, 26)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </div>
        </div>
      </div>
    </div>
  )
}

function StepIcon({ dir, size }: { dir: 'back' | 'forward'; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ transform: dir === 'forward' ? 'scaleX(-1)' : undefined }}>
      <path d="M4 5v5h5" /><path d="M4.6 10A8 8 0 1 1 6 17.3" />
    </svg>
  )
}
