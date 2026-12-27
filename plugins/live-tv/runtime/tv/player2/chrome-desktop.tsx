'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { getTvGlassMenu, type TvGlassMenuTarget } from '@/lib/plugin-sdk'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock, progressOf } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { trackLabel } from '../../av-prefs'
import { AUDIO_DELAY_MAX_MS, AUDIO_DELAY_STEP_MS } from '../../av-prefs'
import { isReminded, toggleReminder } from '../../reminders'
import { PlayerReplayBadge, PlayerReplayInfo } from '../../sport/tv/player-replay-badge'
import { RecordingErrorNote } from '../recording-error-note'
import { PlayerStatsPanel, ScreenOffLayer } from '../player-overlays'
import { filterPlayerMenu } from '../player-menu-items'
import { REMOTE_ACTION_EVENT } from '../use-remote-keys'
import type { RemoteAction } from '../remote-keys'
import { TV } from '../tv-ui'
import type { TvPlayerChromeProps } from '../tv-player-chrome'
import { P2, P2_SCRIM, glassSurface } from './tokens'
import { P2Icon, type P2IconName } from './icons'
import { formatLag } from './timeline-model'
import { cleanChannelName, cleanProgrammeTitle, splitEpisode } from './title-clean'
import { PlayerTimeline } from './timeline'
import { TitleBlock } from './title-block'
import { LogoPlate } from './logo-plate'
import { multiviewKeyFor, panelModel, type PanelRow } from './side-panel'
import { guideChannels, useGuideRows } from './guide-sheet'
import { usePlayerModel } from './use-player-model'
import type { PanelTab } from './player-nav'

type Panel = PanelTab | 'av' | null
type ToolId = 'av' | 'source' | 'channels' | 'matches' | 'guide' | 'record' | 'picture' | 'sleep' | 'fullscreen' | 'lock'

const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const NO_BUTTON: CSSProperties = { border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }
const formatDelay = (ms: number) => (ms > 0 ? `+${ms} ms` : `${ms} ms`)

/**
 * Live-spelarens krom på desktop (handoffen 2026-12-27, ritad i 1440 × 810).
 * Nerifrån och upp: knapprad, tidslinje, titelblock; paus och hopp mitt i
 * bilden. Kanaler, matcher och källor delar en panel till höger, ovanför
 * titelblocket, så att spelaren går att använda medan den är öppen.
 * Utseendet följer valen från TV:n (Jerry 2026-12-27): mörkt glas med
 * oskärpa, markering med ljust glas, halvfet text.
 */
export function PlayerChromeDesktop({ channel, tv, controls, paused, onTogglePause, onClose, surface = 'desktop' }: TvPlayerChromeProps & {
  /**
   * `phoneLandscape`: telefonen liggande (handoffen, ritad i 844 × 390) har samma knappar som
   * desktop utom volym och helskärm. Paneler öppnas från höger i full höjd och kontrollerna göms
   * medan en panel är öppen; låset gömmer allt utom låsknappen.
   */
  surface?: 'desktop' | 'phoneLandscape'
}) {
  const phone = surface === 'phoneLandscape'
  /** Sidoluft: desktop 28 px, telefonen 56 px men aldrig innanför urtaget. */
  const sideL = phone ? 'max(56px, env(safe-area-inset-left, 0px))' : '28px'
  const sideR = phone ? 'max(56px, env(safe-area-inset-right, 0px))' : '28px'
  const [locked, setLocked] = useState(false)
  const [visible, setVisible] = useState(true)
  const [panel, setPanel] = useState<Panel>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [guideIndex, setGuideIndex] = useState(0)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [hoverTool, setHoverTool] = useState<string | null>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const [menu, setMenu] = useState<TvGlassMenuTarget | null>(null)
  const [screenOff, setScreenOff] = useState(false)
  useEffect(() => { if (tv.gateOpen) setScreenOff(false) }, [tv.gateOpen])
  const rootRef = useRef<HTMLDivElement | null>(null)
  const TvGlassMenu = getTvGlassMenu()
  const m = usePlayerModel({ channel, tv, controls, paused, onTogglePause, onClose, scrubbing, clockActive: visible })
  const { tt } = m
  const layerOpen = panel !== null || guideOpen || menu !== null

  // Kontrollerna göms av sig själva; musen visar dem, och de står kvar medan
  // en panel är öppen eller musen vilar på dem.
  const hoverRef = useRef(false)
  const timerRef = useRef<number | null>(null)
  const clearTimer = useCallback(() => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); timerRef.current = null }, [])
  const reveal = useCallback(() => {
    setVisible(true)
    clearTimer()
    if (tv.bannerHideMs > 0 && !layerOpen && !hoverRef.current) timerRef.current = window.setTimeout(() => setVisible(false), tv.bannerHideMs)
  }, [tv.bannerHideMs, layerOpen, clearTimer])
  useEffect(() => { reveal(); return clearTimer }, [reveal, clearTimer, m.key])
  useEffect(() => {
    // Telefonen har ingen mus: där växlar ett tryck i bilden.
    if (phone) return
    const onPointer = () => reveal()
    window.addEventListener('pointermove', onPointer)
    return () => window.removeEventListener('pointermove', onPointer)
  }, [reveal, phone])
  const keep = () => { hoverRef.current = true; setVisible(true); clearTimer() }
  const release = () => { hoverRef.current = false; reveal() }

  // Panelen: samma modell som på TV.
  const tabs: PanelTab[] = ['channels', ...(tv.sport ? ['matches' as const] : []), ...(m.sources.length > 1 ? ['sources' as const] : [])]
  const minute = Math.floor(tv.nowMs / 60_000)
  /* eslint-disable react-hooks/exhaustive-deps */
  const rows = useMemo(() => (panel && panel !== 'av' ? panelModel({ tab: panel, channel, tv, sources: m.sources, nowMs: minute * 60_000, picked }).rows : []), [panel, m.key, tv.neighbours, tv.pinnedKeys, tv.sport, m.sources, picked, minute])
  const gChannels = useMemo(() => guideChannels(channel, tv), [m.key, tv.neighbours, tv.pinnedKeys])
  /* eslint-enable react-hooks/exhaustive-deps */
  const gChannel = gChannels[Math.min(guideIndex, gChannels.length - 1)] ?? channel
  const guide = useGuideRows(guideOpen ? gChannel : null, tv.nowMs)

  const closeLayers = () => { setPanel(null); setGuideOpen(false) }
  const togglePanel = (next: Exclude<Panel, null>) => { setGuideOpen(false); setPanel((p) => (p === next ? null : next)) }
  const toggleGuide = () => { setPanel(null); setGuideIndex(0); setGuideOpen((g) => !g) }
  const switchChannel = (next: M3uChannel) => { closeLayers(); tv.onSwitchChannel(next) }

  const pickRow = (row: PanelRow) => {
    if (row.kind === 'channel') { if (!row.playing) switchChannel(row.channel); else setPanel(null) }
    else if (row.kind === 'match') { closeLayers(); tv.sport?.onSwitchMatch(row.match) }
    else if (row.kind === 'source') { if (!row.source.current) row.source.pick(); setPanel(null) }
    else if (row.kind === 'together' && tv.sport) {
      const sport = tv.sport
      const keys = sport.matches.filter((x) => picked.has(x.id)).map((x) => multiviewKeyFor(x, sport)).filter((k): k is string => k !== null).slice(0, 4)
      if (keys.length >= 2) sport.onOpenMultiview(keys)
    }
  }
  const markMatch = (id: string) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else if (next.size < 4) next.add(id); return next })

  // Tangenter: Escape stänger det översta lagret, annars spelaren; kanal upp/ned zappar direkt.
  const step = (delta: 1 | -1) => {
    const list = tv.neighbours
    if (list.length === 0) return
    const index = list.findIndex((c) => channelKey(c) === m.key)
    const next = list[(index + delta + list.length) % list.length]
    if (next) tv.onSwitchChannel(next)
  }
  const keyRef = useRef<(event: KeyboardEvent) => void>(() => {})
  keyRef.current = (event) => {
    if (menu || tv.gateOpen) return
    const swallow = () => { event.preventDefault(); event.stopImmediatePropagation() }
    if (screenOff) { swallow(); setScreenOff(false); reveal(); return }
    if (event.key === 'ChannelUp' || event.key === 'PageUp') { swallow(); step(1); return }
    if (event.key === 'ChannelDown' || event.key === 'PageDown') { swallow(); step(-1); return }
    if (event.key === 'Escape') {
      swallow()
      if (panel !== null || guideOpen) closeLayers()
      else onClose()
      return
    }
    reveal()
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keyRef.current(event)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const openMenu = () => {
    const element = rootRef.current
    if (!element) return
    setMenu({
      title: `${m.channelName}${m.title !== m.channelName ? ` · ${m.title}` : ''}`,
      element,
      actions: filterPlayerMenu([
        { key: 'multi', label: tt('menuMultiview'), run: tv.onOpenMultiview },
        { key: 'multi-add', label: tt('menuAddMultiview'), run: () => tv.onAddToMultiview(channel) },
        { key: 'fav', label: tv.favourite ? tt('menuRemoveFavourite') : tt('menuAddFavourite'), run: tv.onToggleFavourite },
        { key: 'info', label: tt('menuChannelDetails'), run: tv.onOpenChannelDetails },
        ...(controls?.stats ? [{ key: 'stats', label: controls.stats.on ? tt('menuStatsHide') : tt('menuStatsShow'), run: controls.stats.toggle }] : []),
        { key: 'screen-off', label: tt('menuScreenOff'), run: () => { setScreenOff(true); setVisible(false) } },
      ], tv.playerMenuHidden ?? []),
    })
  }
  // Fjärrens och tangentbordets mappade knappar (use-remote-keys.ts).
  const remoteRef = useRef<(action: RemoteAction) => boolean>(() => false)
  remoteRef.current = (action) => {
    if (tv.gateOpen || menu) return true
    switch (action) {
      case 'miniGuide': toggleGuide(); return true
      case 'menu': openMenu(); return true
      case 'info': tv.onOpenChannelDetails(); return true
      case 'favourite': tv.onToggleFavourite(); reveal(); return true
      case 'playPause': onTogglePause(); reveal(); return true
      case 'channelUp': step(1); return true
      case 'channelDown': step(-1); return true
      default: return false
    }
  }
  useEffect(() => {
    const onAction = (event: Event) => {
      const action = (event as CustomEvent<{ action: RemoteAction }>).detail?.action
      if (action && remoteRef.current(action)) event.preventDefault()
    }
    window.addEventListener(REMOTE_ACTION_EVENT, onAction)
    return () => window.removeEventListener(REMOTE_ACTION_EVENT, onAction)
  }, [])

  /* ------------------------------------------------------------ knappar */
  const tool = (id: ToolId, icon: P2IconName, label: string, run: () => void, opts: { on?: boolean; text?: string | null; gap?: boolean; tone?: 'rec' } = {}) => {
    const hovered = hoverTool === id
    const background = opts.tone === 'rec' ? P2.recButton : opts.on ? P2.focus : hovered ? P2.surfaceHover : 'transparent'
    return (
      <button
        key={id}
        type="button"
        data-p2-tool={id}
        aria-label={label}
        aria-pressed={opts.on === undefined ? undefined : opts.on}
        onClick={run}
        onMouseEnter={() => setHoverTool(id)}
        onMouseLeave={() => setHoverTool((h) => (h === id ? null : h))}
        onFocus={() => setHoverTool(id)}
        onBlur={() => setHoverTool((h) => (h === id ? null : h))}
        style={{ ...NO_BUTTON, position: 'relative', height: 44, minWidth: 44, marginLeft: opts.gap ? 14 : 0, padding: '0 10px', borderRadius: 10, background, color: opts.tone === 'rec' ? P2.recIcon : P2.text, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' }}
      >
        <P2Icon name={icon} size={24} />
        {opts.text ? <span>{opts.text}</span> : null}
        {/* Knappar utan text visar namnet i en bubbla vid hover och tangentbordsfokus. */}
        {hovered ? <span role="tooltip" style={{ position: 'absolute', bottom: 50, left: '50%', transform: 'translateX(-50%)', padding: '5px 10px', borderRadius: 8, background: '#0A0D14', border: `1px solid ${P2.lineButton}`, color: P2.text, fontSize: 13, fontWeight: 600, whiteSpace: 'nowrap', pointerEvents: 'none' }}>{label}</span> : null}
      </button>
    )
  }
  const round = (label: string, icon: P2IconName, size: number, run: () => void, disabled = false) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={run} style={{ ...NO_BUTTON, pointerEvents: 'auto', width: size, height: size, borderRadius: '50%', border: size > 60 ? '1.5px solid rgba(255,255,255,.34)' : 0, background: P2.surfaceOverVideo, color: disabled ? 'rgba(255,255,255,.35)' : '#fff', display: 'grid', placeItems: 'center', cursor: disabled ? 'default' : 'pointer' }}>
      <P2Icon name={icon} size={size > 60 ? 36 : size} />
    </button>
  )

  /* -------------------------------------------------------------- panel */
  const rowStyle = (active: boolean, playing: boolean): CSSProperties => ({ flex: 'none', display: 'flex', alignItems: 'center', borderRadius: 10, background: playing ? P2.selected : active ? P2.surfaceHover : 'transparent' })
  const [hoverRow, setHoverRow] = useState<number | null>(null)
  const drawRow = (r: PanelRow, i: number): ReactNode => {
    const hover = { onMouseEnter: () => setHoverRow(i), onMouseLeave: () => setHoverRow((h) => (h === i ? null : h)) }
    const body = (playing: boolean, children: ReactNode) => (
      <button type="button" data-testid="p2-row" aria-current={playing ? 'true' : undefined} onClick={() => pickRow(r)} style={{ ...NO_BUTTON, flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, padding: '8px 12px', background: 'transparent', color: P2.text, textAlign: 'left' }}>{children}</button>
    )
    if (r.kind === 'channel') {
      const programme = tv.nowFor(r.channel).now
      const title = displayTitle(programme?.title)
      return (
        <div key={i} {...hover} style={rowStyle(hoverRow === i, r.playing)}>
          {body(r.playing, <>
            <LogoPlate channel={r.channel} width={46} height={34} radius={6} />
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 15, fontWeight: 600, ...ONE_LINE }}>{cleanChannelName(r.channel.name).name}</span>
              {title ? <span style={{ fontSize: 13, color: P2.textMuted, ...ONE_LINE }}>{cleanProgrammeTitle(title).title}</span> : null}
              {programme ? <span style={{ display: 'block', height: 3, marginTop: 3, borderRadius: 2, background: P2.progressRail }}><span style={{ display: 'block', height: 3, borderRadius: 2, width: `${Math.round(progressOf(programme.start, programme.stop, tv.nowMs) * 100)}%`, background: P2.progress }} /></span> : null}
            </span>
            {programme ? <span style={{ flex: 'none', fontSize: 13, fontWeight: 600, color: P2.textMuted }}>{formatClock(programme.stop, tv.locale)}</span> : null}
          </>)}
        </div>
      )
    }
    if (r.kind === 'match') {
      const title = r.match.home && r.match.away ? `${r.match.home} – ${r.match.away}` : r.match.event ?? r.match.league
      const marked = picked.has(r.match.id)
      const canMulti = tv.sport ? multiviewKeyFor(r.match, tv.sport) !== null : false
      return (
        <div key={i} {...hover} style={rowStyle(hoverRow === i, r.playing)}>
          {body(r.playing, <>
            <span style={{ flex: 'none', width: 46, fontSize: 15, fontWeight: 700, color: r.live ? P2.liveText : P2.textSecondary }}>{r.live ? tt('live') : formatClock(r.match.start, tv.locale)}</span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 15, fontWeight: 600, ...ONE_LINE }}>{title}</span>
              <span style={{ fontSize: 13, color: P2.textMuted, ...ONE_LINE }}>{r.match.league}</span>
            </span>
          </>)}
          {canMulti ? (
            <button type="button" data-testid="p2-multi" aria-label={tt('menuAddMultiview')} aria-pressed={marked} onClick={() => markMatch(r.match.id)} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, marginRight: 10, borderRadius: 10, background: marked ? P2.selectedStrong : P2.surfaceChip, color: P2.text, display: 'grid', placeItems: 'center' }}>
              <P2Icon name={marked ? 'check' : 'multiview'} size={22} />
            </button>
          ) : null}
        </div>
      )
    }
    if (r.kind === 'source') {
      return (
        <div key={i} {...hover} style={rowStyle(hoverRow === i, r.source.current)}>
          {body(r.source.current, <>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 15, fontWeight: 600, ...ONE_LINE }}>{r.source.label}</span>
              {r.source.origin ? <span style={{ fontSize: 13, color: P2.textMuted, ...ONE_LINE }}>{r.source.origin}</span> : null}
            </span>
            {r.source.quality ? <span style={{ flex: 'none', padding: '2px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,.3)', fontSize: 12, fontWeight: 700 }}>{r.source.quality}</span> : null}
            {r.source.current ? <P2Icon name="check" size={22} /> : null}
          </>)}
        </div>
      )
    }
    if (r.kind === 'together') return null
    return <p key={i} data-testid="p2-row" style={{ margin: 0, padding: '18px 12px', fontSize: 15, color: P2.textMuted }}>{tt('playerNoLiveMatches')}</p>
  }
  const together = rows.find((r): r is Extract<PanelRow, { kind: 'together' }> => r.kind === 'together')
  const tabLabel: Record<PanelTab, string> = { channels: tt('playerChannels'), matches: tt('playerMatches'), sources: tt('playerSources') }
  const av = controls?.av

  const avPanel = av ? (() => {
    const label = (t: (typeof av.audio)[number], i: number) => trackLabel(t, tv.locale, tt('avTrackN', { n: i + 1 }))
    const loading = av.audio.length === 0 && av.subs.length === 0
    const option = (key: string, text: string, on: boolean, run: () => void) => (
      <button key={key} type="button" data-testid="p2-av-option" aria-pressed={on} onClick={run} style={{ ...NO_BUTTON, flex: '1 1 30%', height: 52, padding: '0 12px', borderRadius: 10, background: on ? P2.selected : P2.surfaceChip, color: P2.text, fontSize: 15, fontWeight: 600, ...ONE_LINE }}>{text}</button>
    )
    const group = (head: string, children: ReactNode) => (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 600, color: P2.textMuted }}>{head}</span>{children}</div>
    )
    const note = (text: string) => <span style={{ fontSize: 14, color: P2.textMuted }}>{text}</span>
    const step = (aria: string, d: string, delta: number) => (
      <button type="button" aria-label={aria} onClick={() => av.setDelay(Math.max(-AUDIO_DELAY_MAX_MS, Math.min(AUDIO_DELAY_MAX_MS, av.delayMs + delta)))} style={{ ...NO_BUTTON, width: 60, height: 52, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}>
        <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
      </button>
    )
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 10px 4px 22px' }}>
          <div role="heading" aria-level={2} style={{ fontSize: 18, fontWeight: 700 }}>{tt('playerAudioSubs')}</div>
          <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setPanel(null)} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button>
        </div>
        <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 22px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
          {group(tt('audioLabel'), av.audio.length > 1
            ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{av.audio.map((t, i) => option(`a${t.id}`, label(t, i), t.id === av.selectedAudio, () => av.chooseAudio(t.id)))}</div>
            : note(loading ? tt('avLoading') : tt('avOneAudio')))}
          {group(tt('avSubtitles'), av.subs.length > 0
            ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{option('s-off', tt('avSubsOff'), av.selectedSub === null, () => av.chooseSub(null))}{av.subs.map((t, i) => option(`s${t.id}`, label(t, i), t.id === av.selectedSub, () => av.chooseSub(t.id)))}</div>
            : note(loading ? tt('avLoading') : tt('avNoSubs')))}
          {group(tt('avSync'), (
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 52, borderRadius: 10, background: P2.surfaceChip }}>
              {step(tt('avSyncEarlier'), 'M6 12h12', -AUDIO_DELAY_STEP_MS)}
              <span data-testid="av-delay" style={{ fontSize: 17, fontWeight: 700 }}>{formatDelay(av.delayMs)}</span>
              {step(tt('avSyncLater'), 'M6 12h12M12 6v12', AUDIO_DELAY_STEP_MS)}
            </div>
          ))}
          {av.hasChannelChoice ? <button type="button" onClick={av.applyToAll} style={{ ...NO_BUTTON, height: 44, borderRadius: 10, background: P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 600 }}>{tt('avApplyAll')}</button> : null}
          <span style={{ fontSize: 13, color: P2.textMuted }}>{tt('avSavedHere')}</span>
        </div>
      </>
    )
  })() : null

  const showCentre = visible && panel === null && !guideOpen && m.seekable
  const recOn = !!m.rec.active

  return (
    <div ref={rootRef} data-p2={surface} style={{ position: 'absolute', inset: 0, zIndex: 30, color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3, pointerEvents: 'none' }}>
      {/* Klick i bilden döljer och visar kontrollerna; högerklick ger alternativmenyn. */}
      <button type="button" data-testid="p2-stage" aria-label={tt('playerShowHide')} onClick={() => { if (locked) return; if (visible) { clearTimer(); closeLayers(); setVisible(false) } else reveal() }} onContextMenu={(event) => { event.preventDefault(); openMenu() }} style={{ ...NO_BUTTON, position: 'absolute', inset: 0, width: '100%', height: '100%', background: 'transparent', pointerEvents: 'auto', cursor: visible ? 'default' : 'none' }} />
      {locked ? (
        <button type="button" aria-label={tt('playerUnlock')} onClick={() => { setLocked(false); reveal() }} style={{ ...NO_BUTTON, position: 'absolute', right: sideR, bottom: 18, width: 48, height: 48, borderRadius: 12, background: P2.surfaceOverVideo, color: P2.text, display: 'grid', placeItems: 'center', pointerEvents: 'auto' }}><P2Icon name="unlock" size={24} /></button>
      ) : null}
      {visible && !locked ? (
        <>
          <div data-testid="p2-bar" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: P2_SCRIM.desktop }} />
          {m.replayMatch ? <PlayerReplayBadge match={m.replayMatch} ps={(n) => n} top={76} /> : null}
          <div style={{ position: 'absolute', top: phone ? 12 : 20, right: sideR, display: 'flex', gap: 8, pointerEvents: 'auto' }}>
            <button type="button" aria-label={tt('playerClose')} onClick={onClose} style={{ ...NO_BUTTON, height: 44, padding: '0 18px', borderRadius: 10, border: `1px solid ${P2.lineButton}`, background: 'rgba(8,11,18,.72)', color: P2.text, fontSize: 14, fontWeight: 600 }}>{tt('playerClose')}</button>
          </div>

          {showCentre ? (
            <div style={{ position: 'absolute', left: 0, right: 0, top: '42%', pointerEvents: 'none', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 56 }}>
              {round(tt('playerBack30'), 'back30', 60, () => { m.seekBy(-30) })}
              {round(paused ? tt('playerPlay') : tt('playerPause'), paused ? 'play' : 'pause', 88, onTogglePause)}
              {round(tt('playerForward30'), 'forward30', 60, () => { m.seekBy(30) }, !m.behind)}
            </div>
          ) : null}

          {panel !== null ? (
            <section data-testid="p2-panel" aria-label={panel === 'av' ? tt('playerAudioSubs') : tabLabel[panel]} onMouseEnter={keep} onMouseLeave={release} style={{ position: 'absolute', display: 'flex', flexDirection: 'column', overflow: 'hidden', pointerEvents: 'auto', ...glassSurface(surface), ...(phone ? { right: 0, top: 0, bottom: 0, width: 430, borderRadius: '20px 0 0 20px' } : { right: 28, top: 76, bottom: 236, width: 480, borderRadius: 16 }) }}>
              {panel === 'av' ? avPanel : (
                <>
                  <div role="tablist" style={{ display: 'flex', gap: 4, padding: '10px 10px 8px' }}>
                    {tabs.map((t) => (
                      <button key={t} type="button" role="tab" aria-selected={t === panel} data-p2-tab={t} onClick={() => setPanel(t)} style={{ ...NO_BUTTON, flex: 1, height: 44, borderRadius: 10, background: t === panel ? P2.focus : 'transparent', color: t === panel ? P2.text : P2.textMuted, fontSize: 14, fontWeight: 600 }}>{tabLabel[t]}</button>
                    ))}
                  </div>
                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,.28) transparent', padding: '0 10px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                    {rows.map(drawRow)}
                  </div>
                  {together ? (
                    <div style={{ padding: 10, borderTop: `1px solid ${P2.lineRow}` }}>
                      <button type="button" onClick={() => pickRow(together)} style={{ ...NO_BUTTON, width: '100%', height: 48, borderRadius: 10, background: P2.focus, color: P2.text, fontSize: 15, fontWeight: 700 }}>{tt('playerWatchTogether', { n: together.count })}</button>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          ) : null}

          {guideOpen ? (
            <section data-testid="p2-guide" aria-label={tt('playerGuide')} onMouseEnter={keep} onMouseLeave={release} style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: phone ? 346 : '66%', display: 'flex', flexDirection: 'column', borderRadius: '22px 22px 0 0', pointerEvents: 'auto', ...glassSurface(surface), borderBottom: 0 }}>
              <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 24, padding: '14px 20px 14px 28px', borderBottom: `1px solid ${P2.lineRow}` }}>
                <div role="heading" aria-level={2} style={{ flex: 'none', fontSize: 22, fontWeight: 700 }}>{tt('playerToday')}</div>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none' }}>
                  {gChannels.map((c, i) => (
                    <button key={channelKey(c)} type="button" aria-pressed={i === guideIndex} onClick={() => setGuideIndex(i)} style={{ ...NO_BUTTON, flex: 'none', height: 44, padding: '0 16px', borderRadius: 10, background: i === guideIndex ? P2.focus : P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>{cleanChannelName(c.name).name}</button>
                  ))}
                </div>
                <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setGuideOpen(false)} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={24} /></button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,.28) transparent' }}>
                {guide.rows.length === 0 && !guide.loading ? <p style={{ margin: 0, padding: 28, fontSize: 16, color: P2.textMutedTv }}>{tt('playerNoGuideForChannel')}</p> : null}
                {guide.rows.map((p, i) => {
                  const current = p.start <= tv.nowMs && p.stop > tv.nowMs
                  const cleaned = cleanProgrammeTitle(displayTitle(p.title) ?? p.title)
                  const split = splitEpisode(p.description ?? '')
                  const kindLine = [cleaned.kind, split.episode].filter(Boolean).join(' · ')
                  const set = !current && isReminded(gChannel, p)
                  const otherChannel = channelKey(gChannel) !== m.key
                  return (
                    <div key={`${p.start}-${i}`} data-testid="p2-guide-row" aria-current={current ? 'true' : undefined} style={{ position: 'relative', display: 'flex', alignItems: 'center', gap: 28, minHeight: 96, boxSizing: 'border-box', padding: '14px 28px', borderBottom: `1px solid ${P2.lineRow}`, background: current ? P2.selected : 'transparent' }}>
                      <div style={{ flex: 'none', width: 92, alignSelf: 'flex-start', display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <span style={{ fontSize: 19, fontWeight: 700 }}>{formatClock(p.start, tv.locale)}</span>
                        <span style={{ fontSize: 14, color: P2.textMuted }}>{formatClock(p.stop, tv.locale)}</span>
                      </div>
                      <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 14px' }}>
                          <span style={{ fontSize: 19, fontWeight: 700 }}>{cleaned.title}</span>
                          {kindLine ? <span style={{ fontSize: 14, color: P2.textMuted }}>{kindLine}</span> : null}
                        </div>
                        {/* Beskrivningen skrivs ut i sin helhet; bara TV klipper den. */}
                        {split.description ? <span style={{ fontSize: 15, lineHeight: 1.45, color: P2.textDescription }}>{split.description}</span> : null}
                      </div>
                      <span style={{ flex: 'none', fontSize: 15, fontWeight: 600, color: P2.textDescription, whiteSpace: 'nowrap' }}>
                        {current ? tt('playerMinLeft', { n: Math.max(0, Math.ceil((p.stop - tv.nowMs) / 60_000)) }) : tt('minutesShort', { min: Math.round((p.stop - p.start) / 60_000) })}
                      </span>
                      {!current ? (
                        <button type="button" aria-pressed={set} onClick={() => toggleReminder(gChannel, p)} style={{ ...NO_BUTTON, flex: 'none', width: 156, height: 44, borderRadius: 10, background: set ? P2.selectedStrong : P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' }}>
                          <P2Icon name={set ? 'check' : 'bell'} size={20} />{set ? tt('reminderSet') : tt('remindMe')}
                        </button>
                      ) : otherChannel ? (
                        <button type="button" onClick={() => switchChannel(gChannel)} style={{ ...NO_BUTTON, flex: 'none', width: 156, height: 44, borderRadius: 10, background: P2.focus, color: P2.text, fontSize: 14, fontWeight: 700 }}>{tt('playerWatchChannel')}</button>
                      ) : null}
                      {current ? <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, background: 'rgba(255,255,255,.14)' }}><span style={{ display: 'block', height: 4, width: `${Math.round(progressOf(p.start, p.stop, tv.nowMs) * 100)}%`, background: P2.progress }} /></span> : null}
                    </div>
                  )
                })}
              </div>
            </section>
          ) : null}

          {!guideOpen && !(phone && panel !== null) ? (
            <div data-testid="p2-bottom" data-p2-safe={phone ? '1' : undefined} onMouseEnter={keep} onMouseLeave={release} style={{ position: 'absolute', left: sideL, right: sideR, bottom: phone ? 18 : 16, display: 'flex', flexDirection: 'column', gap: phone ? 10 : 14, pointerEvents: 'auto' }}>
              {m.replayMatch ? <PlayerReplayInfo match={m.replayMatch} ps={(n) => n} nowMs={tv.nowMs} locale={tv.locale} /> : null}
              {m.rec.error ? <RecordingErrorNote error={m.rec.error} ps={(n) => n} tt={tt} onOpenSupporter={m.rec.openSupporter} /> : null}
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 32 }}>
                <TitleBlock channel={channel} channelLine={m.channelLine} title={m.title} quality={m.quality} meta={m.meta} recSeconds={m.recSeconds} surface={surface} />
                {m.next ? (
                  <div data-testid="p2-next" style={{ opacity: scrubbing ? 0 : 1, transition: 'opacity .15s', flex: 'none', maxWidth: '40%', display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ minWidth: 0, textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 13, color: P2.textMuted }}>{m.next.label}</span>
                      <span style={{ fontSize: 15, fontWeight: 600, ...ONE_LINE }}>{m.next.title}</span>
                    </div>
                    <button type="button" aria-label={m.reminded ? tt('reminderSet') : tt('remindMe')} aria-pressed={m.reminded} onClick={m.toggleRemind} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, border: `1px solid ${P2.lineButton}`, background: m.reminded ? P2.selectedStrong : 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}>
                      <P2Icon name={m.reminded ? 'check' : 'bell'} size={22} />
                    </button>
                  </div>
                ) : null}
              </div>
              <div onMouseEnter={() => setScrubbing(true)} onMouseLeave={() => setScrubbing(false)}>
                <PlayerTimeline tl={m.tl} surface={surface} focused={scrubbing && m.seekable} pending={m.pending} lag={m.input.lag} locale={tv.locale} onSeekPct={m.seekPct} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20 }}>
                <div data-testid="p2-left" style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button type="button" aria-label={paused ? tt('playerPlay') : tt('playerPause')} onClick={onTogglePause} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name={paused ? 'play' : 'pause'} size={24} /></button>
                  {m.isReplay ? null : m.behind ? (
                    <button type="button" data-testid="p2-live" onClick={m.goLive} style={{ ...NO_BUTTON, height: 44, padding: '0 16px', borderRadius: 10, background: P2.behind, color: P2.onBehind, fontSize: 14, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 9, whiteSpace: 'nowrap' }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: P2.onBehind }} />{tt('playerGoLive', { lag: formatLag(m.input.lag) })}
                    </button>
                  ) : (
                    <span data-testid="p2-live" style={{ height: 44, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 9, fontSize: 14, fontWeight: 700, color: P2.liveText, whiteSpace: 'nowrap' }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: P2.live }} />{tt('live')}
                    </span>
                  )}
                  {controls && !phone ? (
                    <>
                      <span aria-hidden="true" style={{ width: 1, height: 22, margin: '0 8px', background: 'rgba(255,255,255,.2)' }} />
                      <button type="button" aria-label={controls.muted ? tt('playerUnmute') : tt('playerMute')} aria-pressed={controls.muted} onClick={controls.onToggleMute} style={{ ...NO_BUTTON, width: 36, height: 44, background: 'transparent', color: controls.muted ? P2.liveText : '#D5DBE6', display: 'grid', placeItems: 'center' }}><P2Icon name="volume" size={24} /></button>
                      <div style={{ position: 'relative', width: 104, height: 44, marginLeft: 6 }}>
                        <div style={{ position: 'absolute', left: 0, right: 0, top: 20, height: 4, borderRadius: 2, background: 'rgba(255,255,255,.22)' }} />
                        <div style={{ position: 'absolute', left: 0, width: `${Math.round((controls.muted ? 0 : controls.volume) * 100)}%`, top: 20, height: 4, borderRadius: 2, background: P2.text }} />
                        <div style={{ position: 'absolute', left: `${Math.round((controls.muted ? 0 : controls.volume) * 100)}%`, top: 15, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: '#fff' }} />
                        <input type="range" aria-label={tt('playerVolume')} min={0} max={100} value={Math.round(controls.volume * 100)} onChange={(event) => controls.onVolume(Number(event.target.value) / 100)} style={{ position: 'absolute', inset: 0, width: '100%', height: 44, margin: 0, opacity: 0, cursor: 'pointer' }} />
                      </div>
                    </>
                  ) : null}
                </div>
                <div data-testid="p2-tools" style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  {av ? tool('av', 'audioSubtitles', tt('playerAudioSubs'), () => togglePanel('av'), { on: panel === 'av' }) : null}
                  {m.sourceLabel ? tool('source', 'source', tt('playerSource'), () => togglePanel('sources'), { on: panel === 'sources', text: m.sourceLabel }) : null}
                  {tool('channels', 'channels', tt('playerChannels'), () => togglePanel('channels'), { on: panel === 'channels', gap: true })}
                  {tv.sport ? tool('matches', 'matches', tt('playerMatches'), () => togglePanel('matches'), { on: panel === 'matches', text: m.liveMatches > 0 ? String(m.liveMatches) : null }) : null}
                  {tool('guide', 'guide', tt('playerGuide'), toggleGuide, { on: guideOpen })}
                  {m.rec.enabled ? tool('record', 'record', recOn ? tt('stopRecording') : m.rec.locked ? `${tt('playerRecord')} · ${tt('plusBadge')}` : tt('playerRecord'), () => { void m.rec.toggle() }, { on: recOn, gap: true, tone: recOn ? 'rec' : undefined }) : null}
                  {controls ? tool('picture', 'pictureFormat', `${tt('playerPicture')} · ${controls.aspectLabel}`, controls.onCycleAspect, { gap: !m.rec.enabled }) : null}
                  {controls?.sleep ? tool('sleep', 'sleep', tt('playerSleep'), controls.sleep.onCycle, { on: m.sleepLabel !== null, text: m.sleepLabel }) : null}
                  {phone ? tool('lock', 'lock', tt('playerLock'), () => { closeLayers(); setLocked(true) }) : null}
                  {controls && !phone ? tool('fullscreen', controls.fullscreen ? 'exitFullscreen' : 'fullscreen', controls.fullscreen ? tt('playerExitFullscreen') : tt('playerFullscreen'), controls.onToggleFullscreen) : null}
                </div>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {TvGlassMenu && menu ? <div style={{ pointerEvents: 'auto' }}><TvGlassMenu target={menu} onClose={() => setMenu(null)} /></div> : null}
      {controls?.stats?.on && controls.stats.lines.length > 0 ? <PlayerStatsPanel lines={controls.stats.lines} ps={(n) => n} /> : null}
      {screenOff ? <ScreenOffLayer hint={tt('screenOffHint')} ps={(n) => n} onWake={() => { setScreenOff(false); reveal() }} /> : null}
    </div>
  )
}
