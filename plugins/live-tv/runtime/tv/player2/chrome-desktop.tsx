'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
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
import { PANEL_DIMS, PanelBody, multiviewKeyFor, panelModel, type PanelRow } from './side-panel'
import { GRID_VISIBLE, GuideGrid, gridProgrammes, guideCategories, guideGridChannels, useGridSchedules } from './guide-grid-sheet'
import { programmeAt, scrollFirst } from './guide-grid'
import { MenuBox, MenuLabel, MenuRow } from './menu'
import { avRows } from './av-panel-tv'
import { guideChannels, useGuideRows } from './guide-sheet'
import { usePlayerModel } from './use-player-model'
import { AvOptions, GuideRows, NO_BUTTON, PanelRows } from './pointer-panels'
import type { PanelTab } from './player-nav'

type Panel = PanelTab | 'av' | 'more' | null
type ToolId = 'av' | 'source' | 'channels' | 'matches' | 'guide' | 'record' | 'picture' | 'sleep' | 'fullscreen' | 'lock' | 'more'

const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const formatDelay = (ms: number) => (ms > 0 ? `+${ms} ms` : `${ms} ms`)
/** Ikonen för varje val i More. */
const MORE_ICON: Record<string, P2IconName | undefined> = { multi: 'multiview', 'multi-add': 'add', fav: 'favourite', info: 'details', stats: 'statistics', 'screen-off': 'screenOff' }

/**
 * Live-spelarens krom på desktop (handoffen 2026-12-27, ritad i 1440 × 810).
 * Nerifrån och upp: knapprad, tidslinje, titelblock; paus och hopp mitt i
 * bilden. Kanaler, matcher och källor delar en panel till höger, ovanför
 * titelblocket, så att spelaren går att använda medan den är öppen.
 * Utseendet följer valen från TV:n (Jerry 2026-12-27): mörkt glas med
 * oskärpa, markering med ljust glas, halvfet text.
 *
 * Omgång 2 (handoffen 2026-12-28) gäller desktop: kanaler, matcher och källor är en panel i
 * full höjd till vänster med samma kort som på TV, Audio & subtitles och More är menyer nere
 * till höger, och guiden är rutnätet. Telefonen liggande behåller de gamla formerna.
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
  /** Guidens rutnät (desktop): rutan under pekaren, kategorin och raden överst. */
  const [grid, setGrid] = useState<{ row: number; time: number; category: number; first: number }>({ row: 0, time: 0, category: 0, first: 0 })
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [hoverTool, setHoverTool] = useState<string | null>(null)
  const [scrubbing, setScrubbing] = useState(false)
  const [screenOff, setScreenOff] = useState(false)
  useEffect(() => { if (tv.gateOpen) setScreenOff(false) }, [tv.gateOpen])
  const rootRef = useRef<HTMLDivElement | null>(null)
  const m = usePlayerModel({ channel, tv, controls, paused, onTogglePause, onClose, scrubbing, clockActive: visible })
  const { tt } = m
  const layerOpen = panel !== null || guideOpen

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
    // Var musen vilar läses ur rörelsens mål, inte ur mouseenter/leave: ett lager som stängs
    // under pekaren (man valde en kanal i panelen) skickar aldrig något leave, och då stod
    // kontrollerna kvar över den nya kanalen.
    const onPointer = (event: PointerEvent) => {
      hoverRef.current = event.target instanceof Element && event.target.closest('[data-p2-keep]') !== null
      reveal()
    }
    window.addEventListener('pointermove', onPointer)
    return () => window.removeEventListener('pointermove', onPointer)
  }, [reveal, phone])
  // Lagret som stängdes kan ha varit det musen vilade på.
  useEffect(() => { if (panel === null && !guideOpen) { hoverRef.current = false; reveal() } }, [panel, guideOpen, reveal])

  // Panelen: samma modell som på TV.
  const tabs: PanelTab[] = ['channels', ...(tv.sport ? ['matches' as const] : []), ...(m.sources.length > 1 ? ['sources' as const] : [])]
  const minute = Math.floor(tv.nowMs / 60_000)
  /* eslint-disable react-hooks/exhaustive-deps */
  const rows = useMemo(() => (panel && panel !== 'av' && panel !== 'more' ? panelModel({ tab: panel, channel, tv, sources: m.sources, nowMs: minute * 60_000, picked }).rows : []), [panel, m.key, tv.neighbours, tv.pinnedKeys, tv.sport, m.sources, picked, minute])
  const gChannels = useMemo(() => guideChannels(channel, tv), [m.key, tv.neighbours, tv.pinnedKeys])
  /* eslint-enable react-hooks/exhaustive-deps */
  const gChannel = gChannels[Math.min(guideIndex, gChannels.length - 1)] ?? channel
  const guide = useGuideRows(guideOpen && phone ? gChannel : null, tv.nowMs)
  // Desktop: samma modell som TV:ns panel och rutnät.
  /* eslint-disable react-hooks/exhaustive-deps */
  const listPanel = panel === 'channels' || panel === 'matches' || panel === 'sources' ? panel : null
  const model = useMemo(() => (listPanel && !phone ? panelModel({ tab: listPanel, channel, tv, sources: m.sources, nowMs: minute * 60_000, picked }) : null), [listPanel, phone, m.key, tv.neighbours, tv.pinnedKeys, tv.sport, m.sources, picked, minute])
  const gridOpen = guideOpen && !phone
  const gridCats = useMemo(() => guideCategories(tv, tt), [tv.neighbours, tv.pinnedKeys, tt])
  const gridCat = Math.min(grid.category, gridCats.length - 1)
  const gridChannels = useMemo(() => guideGridChannels(channel, tv, gridCats[gridCat]?.id ?? 'all'), [m.key, tv.neighbours, tv.pinnedKeys, gridCats, gridCat])
  /* eslint-enable react-hooks/exhaustive-deps */
  const gridFirst = Math.max(0, Math.min(grid.first, gridChannels.length - GRID_VISIBLE))
  const gridSchedules = useGridSchedules(gridOpen, gridChannels, gridFirst, tv.nowMs)
  /** Klick på en ruta eller på knappen: sänds nu (eller utan tablå) → byt kanal, kommande → påminnelse. */
  const runGrid = (row: number, time: number) => {
    const target = gridChannels[row]
    if (!target) return
    const list = gridProgrammes(gridSchedules[channelKey(target)])
    const programme = list[programmeAt(list, time)] ?? null
    if (!programme || (programme.start <= tv.nowMs && programme.stop > tv.nowMs)) { if (channelKey(target) !== m.key) switchChannel(target); else closeLayers() }
    else if (programme.start > tv.nowMs) { toggleReminder(target, programme); setGrid((g) => ({ ...g, row, time })) }
  }

  const closeLayers = () => { setPanel(null); setGuideOpen(false) }
  const togglePanel = (next: Exclude<Panel, null>) => { setGuideOpen(false); setPanel((p) => (p === next ? null : next)) }
  const toggleGuide = () => {
    setPanel(null)
    setGuideIndex(0)
    // Rutnätet öppnar i All, på kanalen som spelas, på programmet som sänds nu.
    const all = guideGridChannels(channel, tv, 'all')
    const row = Math.max(0, all.findIndex((c) => channelKey(c) === m.key))
    setGrid({ row, time: tv.nowMs, category: 0, first: scrollFirst(-1, row, all.length, GRID_VISIBLE) })
    setGuideOpen((g) => !g)
  }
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
    if (tv.gateOpen) return
    const swallow = () => { event.preventDefault(); event.stopImmediatePropagation() }
    if (screenOff) { swallow(); setScreenOff(false); reveal(); return }
    if (event.key === 'ChannelUp' || event.key === 'PageUp') { swallow(); step(1); return }
    if (event.key === 'ChannelDown' || event.key === 'PageDown') { swallow(); step(-1); return }
    if (event.key === 'Escape' || event.key === 'Backspace') {
      if (event.key === 'Backspace' && event.target instanceof HTMLElement && /^(INPUT|TEXTAREA)$/.test(event.target.tagName)) return
      swallow()
      // Låst (telefon liggande): bara låsknappen gör något.
      if (locked) return
      if (panel !== null || guideOpen) closeLayers()
      else onClose()
      return
    }
    // Fokus står ofta kvar på kortet BAKOM spelaren (den tar inte fokus): OK och sidopilar
    // får inte nå det — annars startar OK om samma kanal och pilarna bläddrar vyn bakom.
    const target = event.target
    const inside = target instanceof Node && (rootRef.current?.contains(target) === true || (target instanceof Element && target.closest('[data-player-error]') !== null))
    if (!inside && (event.key === 'ArrowLeft' || event.key === 'ArrowRight' || event.key === 'Enter' || event.key === ' ')) { swallow(); reveal(); return }
    if (!inside && (event.key === 'ArrowUp' || event.key === 'ArrowDown')) event.preventDefault()
    reveal()
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keyRef.current(event)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  // Högerklick och fjärrens Meny öppnar Mer-panelen. Appens glasmeny används inte: den är ett
  // eget lager på sidan, och appen gömmer allt utom spelaren medan video spelas.
  const openMenu = () => { setGuideOpen(false); setPanel('more'); reveal() }
  // Fjärrens och tangentbordets mappade knappar (use-remote-keys.ts).
  const remoteRef = useRef<(action: RemoteAction) => boolean>(() => false)
  remoteRef.current = (action) => {
    if (tv.gateOpen) return true
    if (screenOff) { setScreenOff(false); reveal(); return true }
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
        // Pekfingret lämnar aldrig knappen: utan musen ingen bubbla (den fastnade efter ett tryck).
        onMouseEnter={phone ? undefined : () => setHoverTool(id)}
        onMouseLeave={phone ? undefined : () => setHoverTool((h) => (h === id ? null : h))}
        onFocus={phone ? undefined : () => setHoverTool(id)}
        onBlur={phone ? undefined : () => setHoverTool((h) => (h === id ? null : h))}
        style={{ ...NO_BUTTON, position: 'relative', height: 44, minWidth: 44, marginLeft: opts.gap ? 14 : 0, padding: '0 10px', borderRadius: 10, background, color: opts.tone === 'rec' ? P2.recIcon : P2.text, fontSize: 14, fontWeight: 400, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' }}
      >
        <P2Icon name={icon} size={24} />
        {opts.text ? <span>{opts.text}</span> : null}
        {/* Knappar utan text visar namnet i en bubbla vid hover och tangentbordsfokus. */}
        {hovered ? <span role="tooltip" style={{ position: 'absolute', bottom: 50, left: '50%', transform: 'translateX(-50%)', padding: '5px 10px', borderRadius: 8, background: P2.tooltipBg, border: `1px solid ${P2.tooltipLine}`, color: P2.text, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', pointerEvents: 'none' }}>{label}</span> : null}
      </button>
    )
  }
  const round = (label: string, icon: P2IconName, size: number, run: () => void, disabled = false) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={run} style={{ ...NO_BUTTON, pointerEvents: 'auto', width: size, height: size, borderRadius: '50%', border: size > 60 ? '1.5px solid rgba(255,255,255,.34)' : 0, background: P2.surfaceOverVideo, color: disabled ? 'rgba(255,255,255,.35)' : '#fff', display: 'grid', placeItems: 'center', cursor: disabled ? 'default' : 'pointer' }}>
      <P2Icon name={icon} size={size > 60 ? 36 : size} />
    </button>
  )

  /* -------------------------------------------------------------- panel */
  const together = rows.find((r): r is Extract<PanelRow, { kind: 'together' }> => r.kind === 'together')
  const tabLabel: Record<PanelTab, string> = { channels: tt('playerChannels'), matches: tt('playerMatches'), sources: tt('playerSources') }
  const av = controls?.av

  const panelHead = (title: string) => (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 10px 4px 22px' }}>
      <div role="heading" aria-level={2} style={{ fontSize: 18, fontWeight: 600 }}>{title}</div>
      <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setPanel(null)} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button>
    </div>
  )
  // Det som saknar egen knapp i raden: syns under Mer, inte bara bakom högerklick.
  const moreActions = filterPlayerMenu([
    { key: 'fav', label: tv.favourite ? tt('menuRemoveFavourite') : tt('menuAddFavourite'), run: tv.onToggleFavourite },
    { key: 'info', label: tt('menuChannelDetails'), run: tv.onOpenChannelDetails },
    { key: 'multi', label: tt('menuMultiview'), run: tv.onOpenMultiview },
    { key: 'multi-add', label: tt('menuAddMultiview'), run: () => tv.onAddToMultiview(channel) },
    ...(controls?.onEnterPip ? [{ key: 'pip', label: tt('playerPip'), run: controls.onEnterPip }] : []),
    ...(controls?.stats ? [{ key: 'stats', label: controls.stats.on ? tt('menuStatsHide') : tt('menuStatsShow'), run: controls.stats.toggle }] : []),
    { key: 'screen-off', label: tt('menuScreenOff'), run: () => { setScreenOff(true); setVisible(false) } },
  ], tv.playerMenuHidden ?? [])
  const avPanel = av ? (() => {
    return (
      <>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '10px 10px 4px 22px' }}>
          <div role="heading" aria-level={2} style={{ fontSize: 18, fontWeight: 600 }}>{tt('playerAudioSubs')}</div>
          <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setPanel(null)} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button>
        </div>
        <AvOptions av={av} locale={tv.locale} />
      </>
    )
  })() : null

  // Paus mitt i bilden finns alltid; hoppen bara när det finns en cache att spola i.
  const showCentre = visible && panel === null && !guideOpen
  const recOn = !!m.rec.active

  return (
    <div ref={rootRef} data-p2={surface} style={{ position: 'absolute', inset: 0, zIndex: 30, color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3, pointerEvents: 'none' }}>
      {/* Klick i bilden döljer och visar kontrollerna; högerklick ger alternativmenyn. */}
      <button type="button" data-testid="p2-stage" aria-label={tt('playerShowHide')} onClick={(event) => {
        if (locked) return
        // Felskärmens knappar och målets "Hoppa dit" ligger UNDER kromet: klicket är deras.
        const under = typeof document.elementsFromPoint === 'function' ? document.elementsFromPoint(event.clientX, event.clientY) : []
        const below = under.find((el) => !rootRef.current?.contains(el) && el.closest('button, [role="button"], [data-f]') !== null)?.closest<HTMLElement>('button, [role="button"], [data-f]')
        if (below) { below.click(); reveal(); return }
        // Desktop: ett klick i bilden stänger först det som är öppet.
        if (!phone && (panel !== null || guideOpen)) { closeLayers(); reveal(); return }
        if (visible) { clearTimer(); closeLayers(); setVisible(false) } else reveal()
      }} onContextMenu={(event) => { event.preventDefault(); openMenu() }} style={{ ...NO_BUTTON, position: 'absolute', inset: 0, width: '100%', height: '100%', background: 'transparent', pointerEvents: 'auto', cursor: visible ? 'default' : 'none' }} />
      {locked ? (
        <button type="button" aria-label={tt('playerUnlock')} onClick={() => { setLocked(false); reveal() }} style={{ ...NO_BUTTON, position: 'absolute', right: sideR, bottom: 18, width: 48, height: 48, borderRadius: 12, background: P2.surfaceOverVideo, color: P2.text, display: 'grid', placeItems: 'center', pointerEvents: 'auto' }}><P2Icon name="unlock" size={24} /></button>
      ) : null}
      {visible && !locked ? (
        <>
          <div data-testid="p2-bar" style={{ position: 'absolute', inset: 0, pointerEvents: 'none', background: P2_SCRIM.desktop }} />
          {m.replayMatch ? <PlayerReplayBadge match={m.replayMatch} ps={(n) => n} top={76} /> : null}
          <div style={{ position: 'absolute', top: phone ? 'max(12px, env(safe-area-inset-top, 0px))' : 20, right: sideR, display: 'flex', gap: 8, pointerEvents: 'auto' }}>
            <button type="button" aria-label={tt('playerClose')} onClick={onClose} style={{ ...NO_BUTTON, height: 44, padding: '0 18px', borderRadius: 10, border: `1px solid ${P2.lineButton}`, background: 'rgba(8,11,18,.72)', color: P2.text, fontSize: 14, fontWeight: 400 }}>{tt('playerClose')}</button>
          </div>

          {showCentre ? (
            <div data-testid="p2-centre" style={{ position: 'absolute', left: 0, right: 0, top: phone ? '30%' : '42%', transform: phone ? 'translateY(-50%)' : undefined, pointerEvents: 'none', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: phone ? 40 : 56, zIndex: 2 }}>
              {m.seekable ? round(tt('playerBack30'), 'back30', 60, () => { m.seekBy(-30) }) : null}
              {round(paused ? tt('playerPlay') : tt('playerPause'), paused ? 'play' : 'pause', 88, onTogglePause)}
              {m.seekable ? round(tt('playerForward30'), 'forward30', 60, () => { m.seekBy(30) }, !m.behind) : null}
            </div>
          ) : null}

          {!phone && listPanel && model ? (
            <div data-testid="p2-panel" data-p2-keep="" style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `min(${PANEL_DIMS.desktop.w}px, 60%)`, boxSizing: 'border-box', borderRadius: `0 ${PANEL_DIMS.desktop.radius}px ${PANEL_DIMS.desktop.radius}px 0`, pointerEvents: 'auto', color: P2.text, ...glassSurface('desktop'), borderLeft: 0 }}>
              <PanelBody surface="desktop" hover scroll tab={listPanel} tabs={tabs} row={-2} col={0} tv={tv} model={model} picked={picked} nowMs={tv.nowMs} onTab={(t) => setPanel(t)} onRow={(index, col) => { const r = model.rows[index]; if (!r) return; if (col === 1 && r.kind === 'match') markMatch(r.match.id); else pickRow(r) }} />
            </div>
          ) : null}
          {!phone && panel === 'more' ? (
            <MenuBox surface="desktop" testId="p2-panel" title={tt('moreActions')}>
              {moreActions.map((a) => <MenuRow key={a.key} surface="desktop" testId="p2-more-row" hover focused={false} icon={MORE_ICON[a.key]} label={a.label} onClick={() => { setPanel(null); a.run() }} />)}
            </MenuBox>
          ) : null}
          {!phone && panel === 'av' && av ? (
            <MenuBox surface="desktop" testId="p2-panel" title={tt('playerAudioSubs')}>
              {av.audio.length <= 1 ? <span style={{ marginLeft: 6, fontSize: 14, color: P2.textMuted }}>{av.audio.length === 0 && av.subs.length === 0 ? tt('avLoading') : tt('avOneAudio')}</span> : null}
              {av.subs.length === 0 && av.audio.length > 0 ? <span style={{ marginLeft: 6, fontSize: 14, color: P2.textMuted }}>{tt('avNoSubs')}</span> : null}
              {avRows(av, tv.locale, tt).map((r, i, all) => {
                const head = i === 0 || all[i - 1].kind !== r.kind ? (r.kind === 'audio' ? tt('audioLabel') : r.kind === 'sub' ? tt('avSubtitles') : r.kind === 'sync' ? tt('avSync') : null) : null
                const nudge = (delta: number) => av.setDelay(Math.max(-AUDIO_DELAY_MAX_MS, Math.min(AUDIO_DELAY_MAX_MS, av.delayMs + delta)))
                return (
                  <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {head ? <MenuLabel surface="desktop">{head}</MenuLabel> : null}
                    <MenuRow surface="desktop" testId="p2-av-option" hover focused={false} on={r.on} pressed={r.kind === 'audio' || r.kind === 'sub' ? r.on : undefined} label={r.kind === 'sync' ? formatDelay(av.delayMs) : r.label} onClick={r.kind === 'sync' ? undefined : r.run} right={r.kind === 'sync' ? (
                      <span style={{ flex: 'none', display: 'flex', gap: 4 }}>
                        <button type="button" aria-label={tt('avSyncEarlier')} onClick={() => nudge(-AUDIO_DELAY_STEP_MS)} style={{ ...NO_BUTTON, width: 34, height: 34, borderRadius: 8, background: P2.surfaceChip, color: P2.text, display: 'grid', placeItems: 'center' }}><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg></button>
                        <button type="button" aria-label={tt('avSyncLater')} onClick={() => nudge(AUDIO_DELAY_STEP_MS)} style={{ ...NO_BUTTON, width: 34, height: 34, borderRadius: 8, background: P2.surfaceChip, color: P2.text, display: 'grid', placeItems: 'center' }}><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg></button>
                      </span>
                    ) : undefined} />
                  </div>
                )
              })}
              <span style={{ margin: '4px 0 0 6px', fontSize: 13, color: P2.textMuted }}>{tt('avSavedHere')}</span>
            </MenuBox>
          ) : null}
          {phone && panel !== null ? (
            <section data-testid="p2-panel" aria-label={panel === 'av' ? tt('playerAudioSubs') : panel === 'more' ? tt('moreActions') : tabLabel[panel]} data-p2-keep="" style={{ position: 'absolute', display: 'flex', flexDirection: 'column', overflow: 'hidden', pointerEvents: 'auto', ...glassSurface(surface), ...(phone ? { right: 0, top: 0, bottom: 0, width: 430, borderRadius: '20px 0 0 20px', paddingRight: 'env(safe-area-inset-right, 0px)', paddingBottom: 'env(safe-area-inset-bottom, 0px)', boxSizing: 'border-box' } : { right: 28, top: 76, width: 480, borderRadius: 16, ...(panel === 'more' || panel === 'av' ? { maxHeight: 'calc(100% - 312px)' } : { bottom: 236 }) }) }}>
              {panel === 'av' ? avPanel : panel === 'more' ? (
                <>
                  {panelHead(tt('moreActions'))}
                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 10px 10px', display: 'flex', flexDirection: 'column', gap: 4 }}>
                    {moreActions.map((a) => (
                      <button key={a.key} type="button" onClick={() => { setPanel(null); a.run() }} style={{ ...NO_BUTTON, minHeight: 52, padding: '0 14px', borderRadius: 10, background: P2.surfaceChip, color: P2.text, fontSize: 15, fontWeight: 400, textAlign: 'left' }}>{a.label}</button>
                    ))}
                  </div>
                </>
              ) : (
                <>
                  <div role="tablist" style={{ display: 'flex', gap: 4, padding: '10px 10px 8px' }}>
                    {tabs.map((t) => (
                      <button key={t} type="button" role="tab" aria-selected={t === panel} data-p2-tab={t} onClick={() => setPanel(t)} style={{ ...NO_BUTTON, flex: 1, height: 44, borderRadius: 10, background: t === panel ? P2.focus : 'transparent', color: t === panel ? P2.text : P2.textMuted, fontSize: 14, fontWeight: 400 }}>{tabLabel[t]}</button>
                    ))}
                    {/* Panelen täcker Stäng och knappraden i liggande: den behöver en egen väg ut. */}
                    {phone ? <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setPanel(null)} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button> : null}
                  </div>
                  <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,.28) transparent', padding: '0 10px 10px', display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <PanelRows rows={rows} tv={tv} picked={picked} onPick={pickRow} onMark={markMatch} />
                  </div>
                  {together ? (
                    <div style={{ padding: 10, borderTop: `1px solid ${P2.lineRow}` }}>
                      <button type="button" onClick={() => pickRow(together)} style={{ ...NO_BUTTON, width: '100%', height: 48, borderRadius: 10, background: P2.focus, color: P2.text, fontSize: 15, fontWeight: 600 }}>{tt('playerWatchTogether', { n: together.count })}</button>
                    </div>
                  ) : null}
                </>
              )}
            </section>
          ) : null}

          {gridOpen ? (
            <GuideGrid surface="desktop" height="min(600px, 76%)" channels={gridChannels} row={grid.row} focusTime={grid.time} first={gridFirst} categories={gridCats} category={gridCat} playingKey={m.key} schedules={gridSchedules} reminded={isReminded} numberOf={tv.numberOf} nowMs={tv.nowMs} locale={tv.locale}
              onHover={(row, time) => setGrid((g) => (g.row === row && g.time === time ? g : { ...g, row, time }))}
              onCell={runGrid}
              onAction={() => runGrid(grid.row, grid.time)}
              onCategory={(category) => setGrid((g) => ({ ...g, category, row: 0, time: tv.nowMs, first: 0 }))}
              onScroll={(rows) => setGrid((g) => ({ ...g, first: Math.max(0, Math.min(g.first + rows, gridChannels.length - GRID_VISIBLE)) }))}
            />
          ) : null}
          {guideOpen && phone ? (
            <section data-testid="p2-guide" aria-label={tt('playerGuide')} data-p2-keep="" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: phone ? 346 : '66%', display: 'flex', flexDirection: 'column', borderRadius: '22px 22px 0 0', pointerEvents: 'auto', ...glassSurface(surface), borderBottom: 0 }}>
              <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 24, padding: '14px 20px 14px 28px', borderBottom: `1px solid ${P2.lineRow}` }}>
                <div role="heading" aria-level={2} style={{ flex: 'none', fontSize: 22, fontWeight: 600 }}>{tt('playerToday')}</div>
                <div style={{ flex: 1, minWidth: 0, display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none' }}>
                  {gChannels.map((c, i) => (
                    <button key={channelKey(c)} type="button" aria-pressed={i === guideIndex} onClick={() => setGuideIndex(i)} style={{ ...NO_BUTTON, flex: 'none', height: 44, padding: '0 16px', borderRadius: 10, background: i === guideIndex ? P2.focus : P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 400, whiteSpace: 'nowrap' }}>{cleanChannelName(c.name).name}</button>
                  ))}
                </div>
                <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setGuideOpen(false)} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={24} /></button>
              </div>
              <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'thin', scrollbarColor: 'rgba(255,255,255,.28) transparent' }}>
                <GuideRows rows={guide.rows} loading={guide.loading} gChannel={gChannel} playingKey={m.key} tv={tv} onWatch={switchChannel} />
              </div>
            </section>
          ) : null}

          {/* Listpanelen och guiden döljer kontrollerna; menyerna ligger ovanför knappraden. */}
          {!guideOpen && !(phone ? panel !== null : listPanel !== null) ? (
            <div data-testid="p2-bottom" data-p2-safe={phone ? '1' : undefined} data-p2-keep="" style={{ position: 'absolute', left: sideL, right: sideR, bottom: phone ? 'max(18px, env(safe-area-inset-bottom, 0px))' : 16, display: 'flex', flexDirection: 'column', gap: phone ? 10 : 14, pointerEvents: 'none' }}>
              {m.replayMatch ? <PlayerReplayInfo match={m.replayMatch} ps={(n) => n} nowMs={tv.nowMs} locale={tv.locale} /> : null}
              {m.rec.error ? <RecordingErrorNote error={m.rec.error} ps={(n) => n} tt={tt} onOpenSupporter={m.rec.openSupporter} /> : null}
              <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 32 }}>
                <TitleBlock channel={channel} channelLine={m.channelLine} title={m.title} quality={m.quality} meta={m.meta} recSeconds={m.recSeconds} surface={surface} />
                {m.next ? (
                  <div data-testid="p2-next" style={{ opacity: scrubbing || (!phone && (panel === 'av' || panel === 'more')) ? 0 : 1, pointerEvents: scrubbing || (!phone && (panel === 'av' || panel === 'more')) ? 'none' : 'auto', transition: 'opacity .15s', flex: 'none', maxWidth: '40%', display: 'flex', alignItems: 'center', gap: 16 }}>
                    <div style={{ minWidth: 0, textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 2 }}>
                      <span style={{ fontSize: 13, color: P2.textMuted }}>{m.next.label}</span>
                      <span style={{ fontSize: 15, fontWeight: 400, ...ONE_LINE }}>{m.next.title}</span>
                    </div>
                    <button type="button" aria-label={m.reminded ? tt('reminderSet') : tt('remindMe')} aria-pressed={m.reminded} onClick={m.toggleRemind} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, border: `1px solid ${P2.lineButton}`, background: m.reminded ? P2.selectedStrong : 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}>
                      <P2Icon name={m.reminded ? 'check' : 'bell'} size={22} />
                    </button>
                  </div>
                ) : null}
              </div>
              {/* Mus: hovring zoomar linjen. Finger: zoomen följer trycket och släpper en stund efteråt. */}
              <div style={{ pointerEvents: 'auto' }} onPointerEnter={(event) => { if (event.pointerType === 'mouse') setScrubbing(true) }} onPointerLeave={(event) => { if (event.pointerType === 'mouse') setScrubbing(false) }} onPointerDown={(event) => { if (event.pointerType !== 'mouse') setScrubbing(true) }} onPointerUp={(event) => { if (event.pointerType !== 'mouse') window.setTimeout(() => setScrubbing(false), 1500) }}>
                <PlayerTimeline tl={m.tl} surface={surface} focused={scrubbing && m.seekable} pending={m.pending} lag={m.input.lag} locale={tv.locale} onSeekPct={m.seekPct} />
              </div>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, pointerEvents: 'auto' }}>
                <div data-testid="p2-left" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 6 }}>
                  <button type="button" aria-label={paused ? tt('playerPlay') : tt('playerPause')} onClick={onTogglePause} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name={paused ? 'play' : 'pause'} size={24} /></button>
                  {m.isReplay ? (
                    <span data-testid="p2-live" style={{ height: 44, padding: '0 16px', display: 'flex', alignItems: 'center', fontSize: 14, fontWeight: 600, color: P2.textSecondary, whiteSpace: 'nowrap' }}>{tt('replay')}</span>
                  ) : m.behind ? (
                    <button type="button" data-testid="p2-live" onClick={m.goLive} style={{ ...NO_BUTTON, height: 44, padding: '0 16px', borderRadius: 10, background: P2.behind, color: P2.onBehind, fontSize: 14, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 9, whiteSpace: 'nowrap' }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: P2.onBehind }} />{tt('playerGoLive', { lag: formatLag(m.input.lag) })}
                    </button>
                  ) : (
                    <span data-testid="p2-live" style={{ height: 44, padding: '0 16px', display: 'flex', alignItems: 'center', gap: 9, fontSize: 14, fontWeight: 600, color: P2.liveText, whiteSpace: 'nowrap' }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: P2.live }} />{tt('live')}
                    </span>
                  )}
                  {controls && phone ? (
                    <button type="button" aria-label={controls.muted ? tt('playerUnmute') : tt('playerMute')} aria-pressed={controls.muted} onClick={controls.onToggleMute} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: controls.muted ? P2.liveText : P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name={controls.muted ? 'volumeOff' : 'volume'} size={24} /></button>
                  ) : null}
                  {controls && !phone ? (
                    <>
                      <span aria-hidden="true" style={{ width: 1, height: 22, margin: '0 8px', background: 'rgba(255,255,255,.2)' }} />
                      <button type="button" aria-label={controls.muted ? tt('playerUnmute') : tt('playerMute')} aria-pressed={controls.muted} onClick={controls.onToggleMute} style={{ ...NO_BUTTON, width: 36, height: 44, background: 'transparent', color: controls.muted ? P2.liveText : P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name={controls.muted ? 'volumeOff' : 'volume'} size={24} /></button>
                      <div style={{ position: 'relative', width: 104, height: 44, marginLeft: 6 }}>
                        <div style={{ position: 'absolute', left: 0, right: 0, top: 20, height: 4, borderRadius: 2, background: 'rgba(255,255,255,.22)' }} />
                        <div style={{ position: 'absolute', left: 0, width: `${Math.round((controls.muted ? 0 : controls.volume) * 100)}%`, top: 20, height: 4, borderRadius: 2, background: P2.text }} />
                        <div style={{ position: 'absolute', left: `${Math.round((controls.muted ? 0 : controls.volume) * 100)}%`, top: 15, width: 14, height: 14, marginLeft: -7, borderRadius: '50%', background: '#fff' }} />
                        <input type="range" aria-label={tt('playerVolume')} min={0} max={100} value={Math.round(controls.volume * 100)} onChange={(event) => controls.onVolume(Number(event.target.value) / 100)} style={{ position: 'absolute', inset: 0, width: '100%', height: 44, margin: 0, opacity: 0, cursor: 'pointer' }} />
                      </div>
                    </>
                  ) : null}
                </div>
                {/* Raden rullar i sidled hellre än att knuffa ut sista knappen på en smal telefon. */}
                <div data-testid="p2-tools" style={{ display: 'flex', alignItems: 'center', gap: 4, minWidth: 0, overflowX: 'auto', scrollbarWidth: 'none' }}>
                  {av ? tool('av', 'audioSubtitles', tt('playerAudioSubs'), () => togglePanel('av'), { on: panel === 'av' }) : null}
                  {m.sourceLabel ? tool('source', 'source', tt('playerSource'), () => togglePanel('sources'), { on: panel === 'sources', text: m.sourceLabel }) : null}
                  {tool('channels', 'channels', tt('playerChannels'), () => togglePanel('channels'), { on: panel === 'channels', gap: true })}
                  {tv.sport ? tool('matches', 'matches', tt('playerMatches'), () => togglePanel('matches'), { on: panel === 'matches', text: m.liveMatches > 0 ? String(m.liveMatches) : null }) : null}
                  {tool('guide', 'guide', tt('playerGuide'), toggleGuide, { on: guideOpen })}
                  {m.rec.enabled ? tool('record', 'record', recOn ? tt('stopRecording') : m.rec.locked ? `${tt('playerRecord')} · ${tt('plusBadge')}` : tt('playerRecord'), () => { void m.rec.toggle() }, { on: recOn, gap: true, tone: recOn ? 'rec' : undefined, text: !recOn && m.rec.locked ? tt('plusBadge') : null }) : null}
                  {controls ? tool('picture', 'pictureFormat', `${tt('playerPicture')} · ${controls.aspectLabel}`, controls.onCycleAspect, { gap: !m.rec.enabled }) : null}
                  {controls?.sleep ? tool('sleep', 'sleep', tt('playerSleep'), controls.sleep.onCycle, { on: m.sleepLabel !== null, text: m.sleepLabel }) : null}
                  {tool('more', 'more', tt('moreActions'), () => togglePanel('more'), { on: panel === 'more' })}
                  {phone ? tool('lock', 'lock', tt('playerLock'), () => { closeLayers(); setLocked(true) }) : null}
                  {controls && !phone ? tool('fullscreen', controls.fullscreen ? 'exitFullscreen' : 'fullscreen', controls.fullscreen ? tt('playerExitFullscreen') : tt('playerFullscreen'), controls.onToggleFullscreen) : null}
                </div>
              </div>
            </div>
          ) : null}
        </>
      ) : null}
      {controls?.stats?.on && controls.stats.lines.length > 0 ? <PlayerStatsPanel lines={controls.stats.lines} ps={(n) => n} /> : null}
      {screenOff ? <ScreenOffLayer hint={tt('screenOffHint')} ps={(n) => n} onWake={() => { setScreenOff(false); reveal() }} /> : null}
    </div>
  )
}
