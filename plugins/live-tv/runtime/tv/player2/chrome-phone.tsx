'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock } from '../../live-tv-ui'
import { RecordingErrorNote } from '../recording-error-note'
import { PHONE_STAGE_BOX } from '../mobile/player-chrome-phone'
import { TV } from '../tv-ui'
import { MIcons } from '../mobile/mobile-icons'
import { MT } from '../mobile/mobile-tokens'
import { lt, useLargeText } from '../mobile/use-large-text'
import { filterPlayerMenu } from '../player-menu-items'
import type { TvPlayerChromeProps } from '../tv-player-chrome'
import { P2, P2_SCRIM, glassSurface } from './tokens'
import { P2Icon, type P2IconName } from './icons'
import { formatLag } from './timeline-model'
import { cleanChannelName, splitEpisode } from './title-clean'
import { PlayerTimeline } from './timeline'
import { formatRecElapsed } from './title-block'
import { PanelBody, cardColours, multiviewKeyFor, panelModel, type PanelRow } from './side-panel'
import { gridProgrammes, guideCategories, guideGridChannels, useGridSchedules } from './guide-grid-sheet'
import { programmeAt } from './guide-grid'
import { GuideTouch } from './guide-touch'
import { usePlayerModel } from './use-player-model'
import { MenuRow, NO_BUTTON } from './menu'
import { AvPointerRows } from './av-panel-tv'
import { isReminded, toggleReminder } from '../../reminders'
import { useTvSettings } from '../tv-settings-store'

type Tab = 'channels' | 'matches'
type Over = 'guide' | 'av' | 'more' | 'source' | null

/** Ikonen för varje val i More. */
const MORE_ICON: Record<string, P2IconName | undefined> = { multi: 'multiview', 'multi-add': 'add', info: 'details', stats: 'statistics' }

/** Telefonens toppmarginal: kameran i skärmen och statusfältet. */
const SAFE_TOP = 'max(0px, var(--android-inset-top, 0px), env(safe-area-inset-top, 0px))'
const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const TWO_LINES = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as const
// Appens bakgrund, inte svart (telefonens handoff).
const BG = P2.phoneBg

/**
 * Live-spelarens krom på telefon, stående (handoffen 2026-12-27 och omgång 2,
 * telefonens handoff 2026-12-28; ritad i 390 × 844). Bilden ligger överst med
 * kontrollerna i. Under: kanal, program och beskrivning, verktygen, flikarna
 * Channels/Matches/Guide, Next (bara på Channels) och listan med samma kort
 * som på TV. Audio, Source och More är ark nerifrån och guiden en svepbar
 * tidslinje; bilden syns hela tiden.
 *
 * Spelarroten är en kolumn med scenen först (live-tv-player.tsx). Kromet
 * lägger därför sina delar som syskon: luften för statusfältet före scenen,
 * överlägget absolut över scenen, och resten som kolumnens sista barn.
 */
export function PlayerChromePhone({ channel, tv, controls, paused, onTogglePause, onClose }: TvPlayerChromeProps) {
  const [visible, setVisible] = useState(true)
  const [tab, setTab] = useState<Tab>('channels')
  const [over, setOver] = useState<Over>(null)
  /** Guiden: valt program, kategori och raden överst (för tablåhämtningen). */
  const [grid, setGrid] = useState<{ row: number; time: number; category: number; first: number }>({ row: 0, time: 0, category: 0, first: 0 })
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [scrubbing, setScrubbing] = useState(false)
  // Synläget (stor text): texten skalas och tryckytorna växer, som i den gamla telefonspelaren.
  const large = useLargeText()
  const hit = large.active ? 56 : 44
  // Sekundklockan går bara medan kontrollerna i bilden syns: varje tick ritar om hela kolumnen.
  const m = usePlayerModel({ channel, tv, controls, paused, onTogglePause, onClose, scrubbing, clockActive: visible })
  const { tt } = m

  // Kontrollerna i bilden göms av sig själva; ett tryck i bilden växlar dem.
  const timerRef = useRef<number | null>(null)
  const clearTimer = useCallback(() => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); timerRef.current = null }, [])
  const reveal = useCallback(() => {
    setVisible(true)
    clearTimer()
    if (tv.bannerHideMs > 0) timerRef.current = window.setTimeout(() => setVisible(false), tv.bannerHideMs)
  }, [tv.bannerHideMs, clearTimer])
  useEffect(() => { reveal(); return clearTimer }, [reveal, clearTimer, m.key])
  const onStageTap = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('button, [role="slider"]')) { reveal(); return }
    if (visible) { clearTimer(); setVisible(false) } else reveal()
  }

  // Bakåt: det som ligger över stängs först, sedan spelaren.
  const keyRef = useRef<(event: KeyboardEvent) => void>(() => {})
  keyRef.current = (event) => {
    if (event.key !== 'Escape' && event.key !== 'Backspace') return
    if (tv.gateOpen) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (over) setOver(null)
    else onClose()
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keyRef.current(event)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const minute = Math.floor(tv.nowMs / 60_000)
  /* eslint-disable react-hooks/exhaustive-deps */
  const model = useMemo(() => panelModel({ tab, channel, tv, sources: m.sources, nowMs: minute * 60_000, picked }), [tab, m.key, tv.neighbours, tv.pinnedKeys, tv.sport, m.sources, picked, minute])
  const guideOpen = over === 'guide'
  // Telefonens inställning för kategorival: chiprad eller dropdown (då ryms alla grupper).
  const catDropdown = useTvSettings().phoneGroupFilter === 'dropdown'
  const gCats = useMemo(() => guideCategories(tv, tt, catDropdown ? Infinity : undefined), [tv.neighbours, tv.pinnedKeys, tt, catDropdown])
  const gCat = Math.min(grid.category, gCats.length - 1)
  const gChannels = useMemo(() => guideGridChannels(channel, tv, gCats[gCat]?.id ?? 'all'), [m.key, tv.neighbours, tv.pinnedKeys, gCats, gCat])
  /* eslint-enable react-hooks/exhaustive-deps */
  const gSchedules = useGridSchedules(guideOpen, gChannels, grid.first, tv.nowMs)

  const switchChannel = (next: M3uChannel) => { setOver(null); tv.onSwitchChannel(next) }
  const pickRow = (row: PanelRow) => {
    if (row.kind === 'channel') { if (!row.playing) tv.onSwitchChannel(row.channel) }
    else if (row.kind === 'match') tv.sport?.onSwitchMatch(row.match)
    else if (row.kind === 'together' && tv.sport) {
      const sport = tv.sport
      const keys = sport.matches.filter((x) => picked.has(x.id)).map((x) => multiviewKeyFor(x, sport)).filter((k): k is string => k !== null).slice(0, 4)
      if (keys.length >= 2) sport.onOpenMultiview(keys)
    }
  }
  const markMatch = (id: string) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else if (next.size < 4) next.add(id); return next })
  /** Guiden öppnar i All, med kanalen som spelas och programmet som sänds nu valt. */
  const openGuide = () => {
    const all = guideGridChannels(channel, tv, 'all')
    const row = Math.max(0, all.findIndex((c) => channelKey(c) === m.key))
    // Tablån hämtas från kanalen som spelas: guiden rullar dit när den öppnas.
    setGrid({ row, time: tv.nowMs, category: 0, first: row })
    setOver('guide')
  }
  /** Knappen i guidens kort: sänds nu (eller utan tablå) → byt kanal, kommande → påminnelse. */
  const runGuide = () => {
    const target = gChannels[grid.row]
    if (!target) return
    const list = gridProgrammes(gSchedules[channelKey(target)])
    const programme = list[programmeAt(list, grid.time)] ?? null
    if (!programme || (programme.start <= tv.nowMs && programme.stop > tv.nowMs)) { if (channelKey(target) !== m.key) switchChannel(target); else setOver(null) }
    else if (programme.start > tv.nowMs) toggleReminder(target, programme)
  }

  const icon = (label: string, name: P2IconName, run: () => void, opts: { on?: boolean; tone?: string } = {}) => (
    <button type="button" aria-label={label} aria-pressed={opts.on} onClick={run} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: opts.tone ?? '#fff', display: 'grid', placeItems: 'center' }}><P2Icon name={name} size={24} /></button>
  )
  const round = (label: string, name: P2IconName, size: number, run: () => void, disabled = false) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={run} style={{ ...NO_BUTTON, width: size, height: size, borderRadius: '50%', border: size > 50 ? '1.5px solid rgba(255,255,255,.34)' : 0, background: 'rgba(8,11,18,.6)', color: disabled ? 'rgba(255,255,255,.35)' : '#fff', display: 'grid', placeItems: 'center' }}><P2Icon name={name} size={size > 50 ? 28 : size} /></button>
  )
  const tool = (id: string, name: P2IconName, label: string, text: string, run: () => void, opts: { on?: boolean; tone?: string } = {}) => (
    <button key={id} type="button" data-p2-tool={id} aria-label={label} aria-pressed={opts.on} onClick={run} style={{ ...NO_BUTTON, height: large.active ? 72 : 60, borderRadius: 12, background: 'transparent', color: opts.tone ?? (opts.on ? P2.accentTextStrong : P2.text), fontSize: lt(12, large), fontWeight: 400, whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, minWidth: 0 }}>
      <P2Icon name={name} size={24} /><span style={{ maxWidth: '100%', ...ONE_LINE }}>{text}</span>
    </button>
  )
  const recOn = !!m.rec.active
  const tools = [
    controls?.av ? tool('av', 'audioSubtitles', tt('playerAudioSubs'), tt('playerAudio'), () => setOver('av')) : null,
    // Source öppnar en lista: att hoppa till nästa källa vid varje tryck sa inte vad man fick.
    m.sources.length > 1 ? tool('source', 'source', tt('playerSource'), m.quality ?? tt('playerSource'), () => setOver('source')) : null,
    m.rec.enabled ? tool('record', 'record', recOn ? tt('stopRecording') : tt('playerRecord'), recOn ? `REC ${formatRecElapsed(m.recSeconds ?? 0)}` : m.rec.locked ? tt('plusBadge') : tt('playerRecord'), () => { void m.rec.toggle() }, { on: recOn, tone: recOn ? P2.recIcon : undefined }) : null,
    controls?.sleep ? tool('sleep', 'sleep', tt('playerSleep'), m.sleepLabel ?? tt('playerSleep'), controls.sleep.onCycle, { on: m.sleepLabel !== null }) : null,
    controls ? tool('picture', 'pictureFormat', `${tt('playerPicture')} · ${controls.aspectLabel}`, controls.aspectLabel, controls.onCycleAspect) : null,
    tool('more', 'more', tt('moreActions'), tt('moreActions'), () => setOver('more')),
  ].filter(Boolean)
  // Det som saknar egen knapp: kanalinfo, multiview, statistik.
  const moreActions = filterPlayerMenu([
    { key: 'info', label: tt('menuChannelDetails'), run: tv.onOpenChannelDetails },
    { key: 'multi', label: tt('menuMultiview'), run: tv.onOpenMultiview },
    { key: 'multi-add', label: tt('menuAddMultiview'), run: () => tv.onAddToMultiview(channel) },
    ...(controls?.stats ? [{ key: 'stats', label: controls.stats.on ? tt('menuStatsHide') : tt('menuStatsShow'), run: controls.stats.toggle }] : []),
  ], tv.playerMenuHidden ?? [])
  const tabs: { id: Tab | 'guide'; label: string }[] = [{ id: 'channels', label: tt('playerChannels') }, ...(tv.sport ? [{ id: 'matches' as const, label: m.liveMatches > 0 ? `${tt('playerMatches')} ${m.liveMatches}` : tt('playerMatches') }] : []), { id: 'guide', label: tt('playerGuide') }]
  const range = m.tl.scale === 'program' ? `${formatClock(m.tl.from * 1000, tv.locale)} – ${formatClock(m.tl.to * 1000, tv.locale)}` : ''
  const description = splitEpisode(m.info.now?.description ?? '').description
  const sheetTitle = over === 'av' ? tt('playerAudioSubs') : over === 'source' ? tt('playerSource') : over === 'more' ? tt('moreActions') : ''
  const sheetOpen = over === 'av' || over === 'source' || over === 'more'

  return (
    <>
      {/* order −1: luften ritas före scenen i spelarrotens kolumn. */}
      <div aria-hidden="true" style={{ order: -1, flexShrink: 0, height: SAFE_TOP, background: BG }} />
      <div data-testid="p2-stage" onPointerDown={onStageTap} style={{ position: 'absolute', top: SAFE_TOP, left: 0, right: 0, ...PHONE_STAGE_BOX, zIndex: 30, color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums' }}>
        {visible ? (
          <div style={{ position: 'absolute', inset: 0, background: P2_SCRIM.phone }}>
            <div style={{ position: 'absolute', left: 6, right: 6, top: 4, display: 'flex', justifyContent: 'space-between' }}>
              {icon(tt('playerClose'), 'close', onClose)}
              <span style={{ display: 'flex' }}>
                {controls ? icon(controls.muted ? tt('playerUnmute') : tt('playerMute'), controls.muted ? 'volumeOff' : 'volume', controls.onToggleMute, { on: controls.muted, tone: controls.muted ? P2.liveText : undefined }) : null}
                {controls?.onEnterPip ? <button type="button" aria-label={tt('playerPip')} onClick={controls.onEnterPip} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: '#fff', display: 'grid', placeItems: 'center' }}><MIcons.Pip size={22} /></button> : null}
                <button type="button" aria-label={tv.favourite ? tt('menuRemoveFavourite') : tt('menuAddFavourite')} aria-pressed={tv.favourite} onClick={tv.onToggleFavourite} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: '#fff', display: 'grid', placeItems: 'center' }}><MIcons.Heart size={22} filled={tv.favourite} /></button>
                {controls ? icon(controls.fullscreen ? tt('playerExitFullscreen') : tt('playerFullscreen'), controls.fullscreen ? 'exitFullscreen' : 'fullscreen', controls.onToggleFullscreen) : null}
              </span>
            </div>
            <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-60%)', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 34 }}>
              {m.seekable ? round(tt('playerBack30'), 'back30', 50, () => { m.seekBy(-30) }) : null}
              {round(paused ? tt('playerPlay') : tt('playerPause'), paused ? 'play' : 'pause', 66, onTogglePause)}
              {m.seekable ? round(tt('playerForward30'), 'forward30', 50, () => { m.seekBy(30) }, !m.behind) : null}
            </div>
            {m.isReplay ? (
              <span data-testid="p2-live" style={{ position: 'absolute', left: 10, bottom: 34, height: 30, padding: '0 10px', borderRadius: 8, background: 'rgba(8,11,18,.55)', color: P2.textSecondary, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center' }}>{tt('replay')}</span>
            ) : m.behind ? (
              // 30 px hög enligt handoffen; tryckytan är större än den ser ut (padding utanför).
              <button type="button" data-testid="p2-live" onClick={m.goLive} style={{ ...NO_BUTTON, position: 'absolute', left: 4, bottom: 28, padding: 6, background: 'transparent' }}>
                <span style={{ height: 30, padding: '0 10px', borderRadius: 8, background: P2.behind, color: P2.onBehind, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: P2.onBehind }} />{tt('playerGoLive', { lag: formatLag(m.input.lag) })}</span>
              </button>
            ) : (
              <span data-testid="p2-live" style={{ position: 'absolute', left: 10, bottom: 34, height: 30, padding: '0 10px', borderRadius: 8, background: 'rgba(8,11,18,.55)', color: P2.liveText, fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 7 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: P2.live }} />{tt('live')}</span>
            )}
            {range ? <span style={{ position: 'absolute', right: 16, bottom: 40, fontSize: 13, fontWeight: 400 }}>{range}</span> : null}
            <div style={{ position: 'absolute', left: 16, right: 16, bottom: 0 }} onPointerDown={() => setScrubbing(true)} onPointerUp={() => window.setTimeout(() => setScrubbing(false), 1500)} onPointerCancel={() => setScrubbing(false)}>
              <PlayerTimeline tl={m.tl} surface="phone" focused={scrubbing && m.seekable} pending={m.pending} lag={m.input.lag} locale={tv.locale} onSeekPct={m.seekPct} labels={false} />
            </div>
          </div>
        ) : null}
      </div>

      {/* Allt under bilden. Arken och guiden ligger över det här, aldrig över bilden. */}
      <div data-p2="phone" style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: BG, color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>
        {guideOpen ? (
          <GuideTouch surface="phone" channels={gChannels} categories={gCats} category={gCat} playingKey={m.key} schedules={gSchedules} reminded={isReminded} numberOf={tv.numberOf} nowMs={tv.nowMs} locale={tv.locale}
            selected={{ row: grid.row, time: grid.time }}
            onSelect={(row, time) => setGrid((g) => ({ ...g, row, time }))}
            onCategory={(category) => setGrid({ row: 0, time: tv.nowMs, category, first: 0 })}
            onAction={runGuide}
            onClose={() => setOver(null)}
            onFirst={(first) => setGrid((g) => (g.first === first ? g : { ...g, first }))}
            dropdown={catDropdown}
          />
        ) : (
          <div data-p2-safe-bottom="1" style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', paddingBottom: MT.SAFE_BOTTOM, boxSizing: 'border-box', display: 'flex', flexDirection: 'column' }}>
            <div style={{ flex: 'none', padding: '16px 16px 12px', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span data-testid="p2-channel" style={{ fontSize: lt(14, large), fontWeight: 400, color: P2.textSecondary, display: 'flex', alignItems: 'center', gap: 10 }}>
                {m.channelLine}
                {m.recSeconds !== null ? <span data-testid="p2-rec" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 6, background: P2.rec, color: '#fff', fontSize: 12, fontWeight: 600 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: '#fff' }} />REC {formatRecElapsed(m.recSeconds)}</span> : null}
              </span>
              <div role="heading" aria-level={1} data-testid="p2-title" style={{ fontSize: lt(23, large), lineHeight: 1.2, fontWeight: 600, letterSpacing: '-.01em' }}>{m.title}</div>
              {m.quality || m.meta ? (
                <div data-testid="p2-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: lt(14, large), color: P2.textSecondary }}>
                  {m.quality ? <span style={{ padding: '2px 7px', borderRadius: 5, border: '1px solid rgba(255,255,255,.3)', color: P2.text, fontSize: 12, fontWeight: 600 }}>{m.quality}</span> : null}
                  {m.meta ? <span style={ONE_LINE}>{m.meta}</span> : null}
                </div>
              ) : null}
              {/* Saknas beskrivningen visas inget. */}
              {description ? <div data-testid="p2-desc" style={{ marginTop: 4, fontSize: lt(14, large), lineHeight: 1.45, color: P2.textSecondary, ...TWO_LINES }}>{description}</div> : null}
            </div>
            {m.rec.error ? <div style={{ flex: 'none', padding: '0 16px 10px' }}><RecordingErrorNote error={m.rec.error} ps={(n) => n} tt={tt} onOpenSupporter={m.rec.openSupporter} /></div> : null}
            {tools.length > 0 ? <div data-testid="p2-tools" style={{ flex: 'none', display: 'grid', gridTemplateColumns: `repeat(${tools.length}, minmax(0, 1fr))`, padding: '0 8px 12px' }}>{tools}</div> : null}
            <div role="tablist" style={{ flex: 'none', display: 'flex', gap: 2, margin: '0 16px', padding: 4, borderRadius: 999, background: P2.card, boxShadow: `inset 0 0 0 1px ${P2.cardLine}` }}>
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => { if (t.id === 'guide') openGuide(); else setTab(t.id) }} style={{ ...NO_BUTTON, flex: 1, height: hit, padding: '0 10px', borderRadius: 999, background: t.id === tab ? 'rgba(252, 252, 255, .18)' : 'transparent', color: t.id === tab ? P2.text : P2.textSecondary, fontSize: lt(15, large), fontWeight: t.id === tab ? 600 : 400, ...ONE_LINE }}>{t.label}</button>
              ))}
            </div>
            {m.next && tab === 'channels' ? (
              <div data-testid="p2-next" style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '14px 16px 0', padding: '4px 4px 4px 14px', borderRadius: 14, ...cardColours({ focused: false, playing: false }) }}>
                <span style={{ fontSize: lt(14, large), ...ONE_LINE }}><span style={{ color: P2.textSecondary }}>{tt('playerNext')} {formatClock(m.next.programme.start, tv.locale)}</span>{' '}<span style={{ fontWeight: 600 }}>{m.next.title}</span></span>
                <button type="button" aria-label={m.reminded ? tt('reminderSet') : tt('remindMe')} aria-pressed={m.reminded} onClick={m.toggleRemind} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, background: 'transparent', color: m.reminded ? P2.accent : P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name={m.reminded ? 'bellFilled' : 'bell'} size={22} /></button>
              </div>
            ) : null}
            {/* Kanalen som spelas fälls inte ut här: informationen står redan ovanför. */}
            <div style={{ flex: 'none', padding: '14px 16px 24px' }}>
              <PanelBody surface="phone" bare expand="none" tab={tab} tabs={[tab]} row={-2} col={0} tv={tv} model={model} picked={picked} nowMs={tv.nowMs} textScale={large.active ? large.textScale : 1} onRow={(index, col) => { const r = model.rows[index]; if (!r) return; if (col === 1 && r.kind === 'match') markMatch(r.match.id); else pickRow(r) }} />
            </div>
          </div>
        )}

        {sheetOpen ? (
          <>
            <button type="button" data-testid="p2-sheet-dim" aria-label={tt('playerClosePanel')} onClick={() => setOver(null)} style={{ ...NO_BUTTON, position: 'absolute', inset: 0, width: '100%', height: '100%', background: 'rgba(8, 10, 16, .55)', zIndex: 5 }} />
            <section data-testid={over === 'av' ? 'p2-av' : over === 'more' ? 'p2-more' : 'p2-sources'} aria-label={sheetTitle} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, zIndex: 6, maxHeight: '100%', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', borderRadius: '24px 24px 0 0', paddingBottom: MT.SAFE_BOTTOM, ...glassSurface('phone'), borderBottom: 0 }}>
              <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 8px 4px 20px' }}>
                <div role="heading" aria-level={2} style={{ fontSize: lt(18, large), fontWeight: 600 }}>{sheetTitle}</div>
                <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setOver(null)} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', display: 'flex', flexDirection: 'column', gap: 8, padding: '4px 14px 16px' }}>
                {over === 'av' && controls?.av ? <AvPointerRows surface="phone" av={controls.av} locale={tv.locale} /> : null}
                {over === 'source' ? m.sources.map((source) => (
                  // Kvaliteten först, sedan namnet; spellistan till höger. Aldrig serveradressen.
                  <MenuRow key={source.key} surface="phone" testId="p2-source-row" focused={false} on={source.current} pressed={source.current} label={[source.quality, source.quality ? cleanChannelName(source.label).name : source.label].filter(Boolean).join(' ')} right={source.origin ? <span style={{ flex: 'none', maxWidth: '40%', fontSize: 13, color: P2.textSecondary, ...ONE_LINE }}>{source.origin}</span> : undefined} onClick={() => { if (!source.current) source.pick(); setOver(null) }} />
                )) : null}
                {over === 'more' ? moreActions.map((a) => <MenuRow key={a.key} surface="phone" testId="p2-more-row" focused={false} icon={MORE_ICON[a.key]} label={a.label} onClick={() => { setOver(null); a.run() }} />) : null}
              </div>
            </section>
          </>
        ) : null}
      </div>
    </>
  )
}
