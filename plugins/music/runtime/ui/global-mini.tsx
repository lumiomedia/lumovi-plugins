import { mountScrobbler } from '../scrobble/scrobbler'
import { statsTarget } from '../library/play-stats'
import { activeTargets } from '../scrobble/targets'
import { mountRadioRefill } from '../player/radio'
import { useEffect, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { requestOpenBrowsePage, useTvMode } from '@/lib/plugin-sdk'
import { TV } from '../../../_shared/tv-kit/tv-ui'
import { MUSIC_PAGE_ID } from '../ids'
import { musicPlayer, usePlayerField } from '../player/engine'
import { resumeParty } from '../party/party-controller'
import { CornerSign, useCornerSlot } from './corner-sign'
import { Cover } from './cover'
import { MINI_GLASS, MINI_GLASS_LINE, MiniPlayer, PHONE_BOTTOM_INSET } from './mini-player'
import { useMusicPageOpen } from './page-presence'

/** Värdens telefongräns (TV_SCENE_PHONE_PX): kortaste sidan under 640 css-px. */
const PHONE_PX = 640
/** Ovanför Live TV:s flikrad när den syns, annars ovanför skärmkanten. */
const PHONE_PLACEMENT_CSS = `[data-music-global-mini-phone]{bottom:calc(8px + ${PHONE_BOTTOM_INSET})}`

/**
 * Mini-spelaren utanför musiksidan (skärm 13, "följer med i hela appen").
 * Monteras som bootstrap, så den lever så länge pluginet är på:
 * - skrivbord: pillen nere till höger, med knappar;
 * - telefon: kortet ovanför Live TV:s flikrad när den syns
 *   (`--lumio-phone-tab-bar`), annars ovanför skärmkanten;
 * - TV: skylten på klockans plats (corner-sign.tsx) där sidan har en klocka —
 *   ▴ till toppmenyn, ▸ förbi sista posten. På sidor utan klocka en tyst skylt
 *   utan fokusstopp nere till höger: fjärrens fokus är geometriskt, och ett
 *   fast element i hörnet hade dykt upp som mål från varje sida.
 * Döljs medan musiksidan är öppen (den har sin egen) och medan en video spelar.
 *
 * Avmonteras den har pluginet stängts av: då tystnar musiken och kön töms.
 */
export function GlobalMiniPlayer() {
  useEffect(() => () => musicPlayer.stop(), [])
  // En fest som var öppen före omladdningen: TV:ns ström tas upp igen, annars
  // stänger värden rummet efter 90 s.
  useEffect(() => { void resumeParty() }, [])
  // Radion fylls på så länge pluginet är på (bootstrapen lever med appen).
  useEffect(() => mountRadioRefill(), [])
  // ... och uppspelningar anmäls (egen server, ListenBrainz) med samma livslängd.
  useEffect(() => mountScrobbler(async () => [statsTarget, ...(await activeTargets())]), [])
  const isTv = useTvMode()
  const phone = usePhoneViewport() && !isTv
  const pageOpen = useMusicPageOpen()
  const videoOpen = useVideoOpen()
  const hasCurrent = usePlayerField((p) => p.queue.current !== null)
  const shown = hasCurrent && !pageOpen && !videoOpen
  // TV: sidor med klocka lånar ut hörnet uppe till höger; skylten bor där.
  const cornerSlot = useCornerSlot(isTv && shown)
  if (!shown || typeof document === 'undefined') return null
  const open = () => requestOpenBrowsePage({ pageId: MUSIC_PAGE_ID, params: { np: '1' } })

  if (isTv) return cornerSlot ? <CornerSign slot={cornerSlot} /> : createPortal(<TvIndicator />, document.body)
  if (phone) {
    return createPortal(
      <div data-testid="music-global-mini" data-music-global-mini-phone="" style={{ position: 'fixed', left: 8, right: 8, zIndex: 60, color: TV.text, fontFamily: TV.font }}>
        <style>{PHONE_PLACEMENT_CSS}</style>
        <MiniPlayer platform="phone" onOpen={open} inline />
      </div>,
      document.body,
    )
  }
  return createPortal(
    <div data-testid="music-global-mini" style={{ position: 'fixed', right: 24, bottom: 24, zIndex: 60, color: TV.text, fontFamily: TV.font, backdropFilter: 'blur(30px)', borderRadius: 999 }}>
      <MiniPlayer platform="tv" onOpen={open} />
    </div>,
    document.body,
  )
}

function TvIndicator() {
  const t = usePlayerField((p) => p.queue.current)
  const playing = usePlayerField((p) => p.playing)
  if (!t) return null
  return (
    <div data-testid="music-global-mini" aria-hidden="true" style={{
      position: 'fixed', right: 48, bottom: 40, zIndex: 60, pointerEvents: 'none',
      display: 'flex', alignItems: 'center', gap: 16, maxWidth: 620, minHeight: 84, padding: '0 30px 0 12px',
      borderRadius: 999, background: MINI_GLASS, border: `1px solid ${MINI_GLASS_LINE}`, boxShadow: '0 10px 30px rgba(0,0,0,0.45)', color: TV.text, fontFamily: TV.font,
    }}>
      <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={60} radius={999} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: 23, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
        <div style={{ fontSize: 19, color: TV.dim, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{playing ? '▶ ' : '❚❚ '}{t.artist}</div>
      </div>
    </div>
  )
}

function usePhoneViewport(): boolean {
  const read = () => typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < PHONE_PX
  const [phone, setPhone] = useState(read)
  useEffect(() => {
    const onResize = () => setPhone(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return phone
}

/** Kärnans spelare sätter `data-has-player-open` på <html>; Live TV/mpv skickar `lumio-player-open`. */
let eventVideoOpen = false
function subscribeVideo(cb: () => void): () => void {
  if (typeof document === 'undefined') return () => {}
  const onEvent = (e: Event) => { eventVideoOpen = Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open); cb() }
  window.addEventListener('lumio-player-open', onEvent)
  const obs = typeof MutationObserver !== 'undefined' ? new MutationObserver(cb) : null
  obs?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-has-player-open'] })
  return () => { window.removeEventListener('lumio-player-open', onEvent); obs?.disconnect() }
}
function useVideoOpen(): boolean {
  return useSyncExternalStore(
    subscribeVideo,
    () => eventVideoOpen || (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-has-player-open')),
    () => false,
  )
}
