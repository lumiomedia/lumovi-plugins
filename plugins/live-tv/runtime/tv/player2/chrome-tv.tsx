'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { channelKey } from '../../live-tv-data'
import { formatClock } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { useChannelRecording } from '../../use-channel-recording'
import { liveSleepLabel } from '../../use-live-sleep'
import { RecordingErrorNote } from '../recording-error-note'
import { PlayerStatsPanel, ScreenOffLayer } from '../player-overlays'
import { filterPlayerMenu } from '../player-menu-items'
import { REMOTE_ACTION_EVENT } from '../use-remote-keys'
import type { RemoteAction } from '../remote-keys'
import { useTvText } from '../tv-strings'
import { TV } from '../tv-ui'
import type { TvPlayerChromeProps } from '../tv-player-chrome'
import { P2, P2_SCRIM, glassSurface } from './tokens'
import { getTimeline, nextBufferAnchor, seekBy, timelineInput, type BufferAnchor } from './timeline-model'
import { cleanChannelName, cleanEventChannel, cleanProgrammeTitle } from './title-clean'
import { NAV_INITIAL, openGuide, type NavCtx, type NavEffect, type NavState, type PanelTab } from './player-nav'
import { usePlayerKeys } from './use-player-keys'
import { useZap } from './use-zap'
import { ZapCard } from './zap-card'
import { SidePanel, multiviewKeyFor, panelModel, playerSources, sourceButtonLabel } from './side-panel'
import { matchesForPlayer, replayOnChannel } from '../../sport/tv/player-sport'
import { PlayerReplayBadge, PlayerReplayInfo } from '../../sport/tv/player-replay-badge'
import { getTvSettings, useTvSettings } from '../tv-settings-store'
import { isAndroidApp } from '../guide-surface'
import { DPAD_REMOTE_KEYS } from '../remote-keys'
import { isReminded, onRemindersChanged, toggleReminder } from '../../reminders'
import { GRID_VISIBLE, GuideGrid, gridProgrammes, guideCategories, guideGridChannels, useGridSchedules } from './guide-grid-sheet'
import { programmeAt, scrollFirst } from './guide-grid'
import { AvPanelTv, avRows } from './av-panel-tv'
import { AUDIO_DELAY_MAX_MS } from '../../av-prefs'
import { PlayerTimeline } from './timeline'
import { TitleBlock } from './title-block'
import { NextBlock } from './next-block'
import { ControlRow, controlIds } from './control-row'
import { MenuBox, MenuRow } from './menu'
import type { P2IconName } from './icons'

/** Ikonen för varje val i More. Val utan ikon här ritas med bara text. */
const MORE_ICON: Record<string, P2IconName | undefined> = { multi: 'multiview', 'multi-add': 'add', fav: 'favourite', info: 'details', stats: 'statistics', 'screen-off': 'screenOff' }

/** Kromens egen sekundklocka: modellens klocka tickar en gång i minuten, tidslinjen behöver sekunder. */
function useSecondClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

/** De gamla överläggen (inspelningsfel) är ritade i 1,4× på TV. */
const legacyPs = (n: number) => Math.round(n * 1.4)

/**
 * Live-spelarens krom på TV (handoffen 2026-12-27). Nerifrån och upp:
 * knapprad, tidslinje, titelblock med Next till höger. Inga rader ligger
 * permanent över bilden: kanaler, matcher och källor delar en panel.
 *
 * Allt som ritas här styrs av `nav` (player-nav.ts). Roten tar inte pekaren
 * och inga element tar DOM-fokus: fjärren äger spelaren.
 */
export function TvPlayerChromeTv({ channel, tv, controls, paused, onTogglePause, onClose, initialNav }: TvPlayerChromeProps & { initialNav?: NavState }) {
  const { tt } = useTvText()
  const rootRef = useRef<HTMLDivElement | null>(null)
  /** En riktig TV (Android TV-boxen), inte TV-läget på en dator: listor och guide ritas större. */
  const tvBox = isAndroidApp()
  /** Skärm av (musikkanaler): svart lager över videon, ljudet spelar vidare. */
  const [screenOff, setScreenOff] = useState(false)
  // PIN-rutan måste synas: väck skärmen.
  useEffect(() => { if (tv.gateOpen) setScreenOff(false) }, [tv.gateOpen])
  /** Matcher markerade för multiview (match-id). */
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [noSeek, setNoSeek] = useState(false)
  useEffect(() => {
    if (!noSeek) return
    const timer = window.setTimeout(() => setNoSeek(false), 2000)
    return () => window.clearTimeout(timer)
  }, [noSeek])
  /** Dit vi just bad motorn spola: gäller tills motorn hunnit dit, så att snabba tryck räknar vidare från rätt ställe. */
  const [seekTarget, setSeekTarget] = useState<{ lag: number; until: number } | null>(null)
  /** Kanalen visas en stund när spelaren öppnas eller kanalen byts, utan att fjärren byter läge. */
  const [peek, setPeek] = useState(true)

  const navNow = useRef<NavState>(initialNav ?? NAV_INITIAL)
  const moreCount = useRef(0)
  const moreRun = useRef<(row: number) => void>(() => {})
  const ctxRef = useRef<NavCtx>({ controls: ['pause'], tabs: ['channels'], rowCount: 0, playingRow: 0, multiRows: 0, behind: false, seekable: false, guideCategories: 1, guidePlayingRow: 0, guideProgs: [], nowMs: 0, avSyncRow: null })
  const effectRef = useRef<(effect: NavEffect) => void>(() => {})
  const holdRef = useRef<() => void>(() => {})
  const screenOffRef = useRef(screenOff)
  screenOffRef.current = screenOff
  const { nav, setNav, dispatch, poke } = usePlayerKeys({
    enabled: !tv.gateOpen,
    ctxRef,
    onEffect: (effect) => effectRef.current(effect),
    onHoldOk: () => holdRef.current(),
    hideMs: tv.bannerHideMs,
    // Skärm av: första knappen (även Back) väcker bara skärmen.
    intercept: () => { if (!screenOffRef.current) return false; setScreenOff(false); return true },
    // Pilar med eget hållkommando (inställningen Remote) avgör sitt korta tryck vid släpp.
    holdKeys: () => getTvSettings().remoteKeys.filter((b) => b.long !== 'none' && DPAD_REMOTE_KEYS.includes(b.key)).map((b) => b.key),
    initial: initialNav ?? NAV_INITIAL,
  })
  navNow.current = nav
  const zap = useZap({ channel, list: tv.neighbours, blocked: tv.gateOpen, onSwitch: tv.onSwitchChannel })
  // Kortet stängde sig självt (3,5 s) eller PIN-rutan kom upp: läget följer med.
  useEffect(() => { if (nav.mode === 'zap' && !zap.open) setNav({ ...nav, mode: 'off' }) }, [nav, zap.open, setNav])
  const info = tv.nowFor(channel)
  // Låst inspelning (Plus): förklaringens knapp stänger spelaren innan Inställningar öppnas.
  const rec = useChannelRecording(channel, info.now, tv.nowMs, { beforeOpenSettings: onClose })
  // Menyerna (ljud och text, More) ligger ovanför knappraden: raden står kvar under dem.
  const menuOpen = nav.mode === 'av' || nav.mode === 'more'
  const barOpen = nav.mode === 'controls' || nav.mode === 'timeline' || menuOpen
  const peeking = peek && nav.mode === 'off' && !zap.open && !screenOff
  const nowMs = useSecondClock(barOpen || peeking)

  // Cachens start som klockslag, förankrad per kanal (se nextBufferAnchor).
  const key = channelKey(channel)
  const anchor = useRef<{ key: string; at: BufferAnchor | null }>({ key, at: null })
  if (anchor.current.key !== key) anchor.current = { key, at: null }
  const ts = controls?.timeshift
  anchor.current.at = ts ? nextBufferAnchor(anchor.current.at, { now: nowMs / 1000, length: ts.range.end - ts.range.start }) : null

  const engine = timelineInput({ nowMs, timeshift: ts, anchor: anchor.current.at, programme: info.now, scrubbing: nav.mode === 'timeline' })
  const target = seekTarget && Date.now() < seekTarget.until ? seekTarget : null
  // Målet släpps när motorn hunnit dit; tills dess (högst 12 s — första spolningen på Android
  // byter från relä till spellista) räknar nya tryck vidare från målet och linjen visar väntläge.
  const reached = target !== null && Math.abs(engine.lag - target.lag) <= 5
  useEffect(() => { if (reached) setSeekTarget(null) }, [reached])
  const input = target ? { ...engine, lag: target.lag } : engine
  // Motorn har inte hunnit dit än (första spolningen på Android byter från relä till spellista).
  const pending = target !== null && Math.abs(engine.lag - target.lag) > 5
  const tl = getTimeline(input)
  const behind = tl.seekable && !tl.isLive

  const names = cleanChannelName(channel.name)
  const event = cleanEventChannel(channel.name)
  const channelName = event?.title ?? names.name
  const rawTitle = displayTitle(info.now?.title)
  const cleaned = rawTitle ? cleanProgrammeTitle(rawTitle) : null
  const number = tv.channelNumber != null ? String(tv.channelNumber) : null
  // Utan program är kanalnamnet rubriken; kanalraden bär då bara numret.
  const channelLine = cleaned ? [number, channelName].filter(Boolean).join(' · ') : number
  const minutesLeft = info.now ? Math.max(0, Math.ceil((info.now.stop - nowMs) / 60_000)) : null
  const meta = [cleaned?.kind ?? null, minutesLeft !== null ? tt('playerMinLeft', { n: minutesLeft }) : null].filter(Boolean).join(' · ') || null
  const nextTitle = displayTitle(info.next?.title)

  // Listarbetet (namnjämförelser över hela kanallistan) görs per kanal och minut, inte per omritning:
  // kromen ritas om varje sekund och vid varje tangentupprepning.
  const minute = Math.floor(tv.nowMs / 60_000)
  const { neighbours, pinnedKeys, sport: sportProps, onSwitchChannel } = tv
  /* eslint-disable react-hooks/exhaustive-deps */
  const sources = useMemo(() => playerSources(channel, { sport: sportProps, neighbours, onSwitchChannel }, minute * 60_000), [key, neighbours, sportProps, onSwitchChannel, minute])
  const liveMatches = useMemo(() => { if (!sportProps) return 0; const m = matchesForPlayer(sportProps.matches, key, minute * 60_000); return m.onChannel.length + m.live.length }, [key, sportProps, minute])
  const replayMatch = useMemo(() => (sportProps ? replayOnChannel(sportProps.replays ?? [], key, minute * 60_000) : null), [key, sportProps, minute])
  const tabs: PanelTab[] = ['channels', ...(tv.sport ? ['matches' as const] : []), ...(sources.length > 1 ? ['sources' as const] : [])]
  const ids = controlIds({ behind, hasMatches: !!tv.sport, hasSources: sources.length > 1, hasAv: !!controls?.av, canRecord: rec.enabled, hasMute: !!controls, hasNext: !!info.next })
  const panelTab = tabs.includes(nav.tab) ? nav.tab : 'channels'
  // Kanallistans kategorifilter: samma kategorier som guiden (alla, favoriter, grupperna).
  const pCats = useMemo(() => guideCategories({ neighbours, pinnedKeys }, tt, Infinity), [neighbours, pinnedKeys, tt])
  const pCat = Math.min(nav.panelCat, pCats.length - 1)
  const pChannels = useMemo(() => guideGridChannels(channel, { neighbours, pinnedKeys }, pCats[pCat]?.id ?? 'all'), [key, neighbours, pinnedKeys, pCats, pCat])
  const panel = useMemo(() => panelModel({ tab: panelTab, channel, tv, sources, nowMs: minute * 60_000, picked, channels: pChannels }), [panelTab, key, neighbours, pinnedKeys, sportProps, sources, picked, minute, pChannels])

  // Guiden: rutnät med kategorins kanaler. Fokus där är ett eget val och byter inte det som spelas.
  const guideOpen = nav.mode === 'guide'
  // Inställningen: kategorierna som chiprad (standard) eller dropdown, som då rymmer alla grupper.
  const gDropdown = useTvSettings().playerGuideCategories === 'dropdown'
  const gCats = useMemo(() => guideCategories({ neighbours, pinnedKeys }, tt, gDropdown ? Infinity : undefined), [neighbours, pinnedKeys, tt, gDropdown])
  const gCat = Math.min(nav.category, gCats.length - 1)
  const gChannels = useMemo(() => guideGridChannels(channel, { neighbours, pinnedKeys }, gCats[gCat]?.id ?? 'all'), [key, neighbours, pinnedKeys, gCats, gCat])
  // Öppnar alltid i All, på kanalen som spelas.
  const gPlayingRow = useMemo(() => Math.max(0, guideGridChannels(channel, { neighbours, pinnedKeys }, 'all').findIndex((c) => channelKey(c) === key)), [key, neighbours, pinnedKeys])
  const gFirst = useRef(-1)
  const gCatSeen = useRef(gCat)
  if (!guideOpen || gCatSeen.current !== gCat) gFirst.current = -1
  gCatSeen.current = gCat
  if (guideOpen) gFirst.current = scrollFirst(gFirst.current, nav.row, gChannels.length, GRID_VISIBLE)
  const gSchedules = useGridSchedules(guideOpen, gChannels, Math.max(0, gFirst.current), tv.nowMs)
  const gChannel = guideOpen && nav.row >= 0 ? gChannels[nav.row] ?? null : null
  const gProgs = gChannel ? gridProgrammes(gSchedules[channelKey(gChannel)]) : []
  const [, bumpReminders] = useState(0)
  useEffect(() => onRemindersChanged(() => bumpReminders((n) => n + 1)), [])
  // Medan tablån hämtas (eller är tom) står raden kvar; annars hade fokus hoppat upp till kanalraden
  // i samma stund som tablån öppnas eller en annan kanal väljs.
  const avList = controls?.av ? avRows(controls.av, tv.locale, tt) : []
  const avSync = avList.findIndex((r) => r.kind === 'sync')
  // En repris (catch-up-adress eller en match som sänds i repris) är inte live.
  const isReplay = tv.replay === true || replayMatch !== null
  const sleepOn = controls?.sleep && controls.sleep.mode !== 'off' && controls.sleep.remainingMin != null

  // Fliken Channels öppnas alltid på kanalen som spelas, oavsett vilken flik som ritas nu.
  const channelsRow = useMemo(() => Math.max(0, pChannels.findIndex((c) => channelKey(c) === key)), [key, pChannels])
  /* eslint-enable react-hooks/exhaustive-deps */
  ctxRef.current = { controls: ids, tabs, rowCount: nav.mode === 'panel' ? panel.count : nav.mode === 'guide' ? gChannels.length : nav.mode === 'av' ? avList.length : nav.mode === 'more' ? moreCount.current : 0, playingRow: channelsRow, multiRows: panel.multiRows, behind, seekable: tl.seekable, guideCategories: gCats.length, panelCats: pCats.length, guideDropdown: gDropdown, guidePlayingRow: gPlayingRow, guideProgs: gProgs, nowMs: tv.nowMs, avSyncRow: avSync >= 0 ? avSync : null }

  const seekTo = (lag: number) => {
    if (!ts) return
    setSeekTarget({ lag, until: Date.now() + 12_000 })
    if (lag <= 0) ts.onGoLive()
    else ts.onSeek(ts.range.end - lag)
  }
  effectRef.current = (effect) => {
    switch (effect.t) {
      case 'zap': zap.step(effect.dir); return
      case 'zapCommit': zap.commit(); return
      case 'zapCancel': zap.cancel(); return
      case 'seek': {
        const next = seekBy(input, effect.delta)
        if (next === null) setNoSeek(true)
        else seekTo(next)
        return
      }
      case 'noSeek': setNoSeek(true); return
      case 'playHere': if (paused) onTogglePause(); return
      case 'close': onClose(); return
      case 'pickRow': {
        const picked_ = panelModel({ tab: effect.tab, channel, tv, sources, nowMs: tv.nowMs, picked, channels: pChannels }).rows[effect.row]
        if (!picked_) return
        if (picked_.kind === 'channel') { if (!picked_.playing) tv.onSwitchChannel(picked_.channel) }
        else if (picked_.kind === 'match') tv.sport?.onSwitchMatch(picked_.match)
        else if (picked_.kind === 'source') { if (!picked_.source.current) picked_.source.pick() }
        else if (picked_.kind === 'together' && tv.sport) {
          const sport = tv.sport
          const keys = sport.matches.filter((m) => picked.has(m.id)).map((m) => multiviewKeyFor(m, sport)).filter((k): k is string => k !== null).slice(0, 4)
          if (keys.length >= 2) sport.onOpenMultiview(keys)
        }
        return
      }
      case 'avPick': avList[effect.row]?.run(); return
      case 'morePick': moreRun.current(effect.row); return
      case 'avSync': {
        const av = controls?.av
        if (av) av.setDelay(Math.max(-AUDIO_DELAY_MAX_MS, Math.min(AUDIO_DELAY_MAX_MS, av.delayMs + effect.delta)))
        return
      }
      case 'avSyncReset': controls?.av?.setDelay(0); return
      case 'guideOk': {
        const target = gChannels[effect.row]
        if (!target) return
        const list = gridProgrammes(gSchedules[channelKey(target)])
        const programme = list[programmeAt(list, nav.focusTime)] ?? null
        // Sänds nu, eller kanal utan tablå: byt till kanalen (om den inte redan spelas) och stäng.
        // Kommande: påminnelse av/på. Har sänts: inget.
        if (!programme || (programme.start <= tv.nowMs && programme.stop > tv.nowMs)) {
          if (channelKey(target) !== key) tv.onSwitchChannel(target)
          setNav({ ...nav, mode: 'off' })
        } else if (programme.start > tv.nowMs) {
          toggleReminder(target, programme)
        }
        return
      }
      case 'markRow': {
        const marked = panel.rows[effect.row]
        if (!marked || marked.kind !== 'match' || !tv.sport || multiviewKeyFor(marked.match, tv.sport) === null) return
        const id = marked.match.id
        setPicked((prev) => {
          const next = new Set(prev)
          if (next.has(id)) next.delete(id)
          else if (next.size < 4) next.add(id)
          return next
        })
        return
      }
      case 'act':
        switch (effect.id) {
          case 'pause': onTogglePause(); return
          // Go live startar också uppspelningen om den var pausad (handoffen).
          case 'live': seekTo(0); if (paused) onTogglePause(); return
          case 'record': void rec.toggle(); return
          case 'picture': controls?.onCycleAspect(); return
          case 'sleep': controls?.sleep?.onCycle(); return
          case 'mute': controls?.onToggleMute(); return
          case 'remind': if (info.next) toggleReminder(channel, info.next); return
          default: return
        }
      default: return
    }
  }

  /*
    Mer: det som saknar egen knapp i raden. Ritas INNE i kromet (more-läget), inte med appens
    glasmeny: medan video spelas gömmer appen allt på sidan utom spelaren, och glasmenyn är ett
    eget lager på sidan — den öppnades osynlig och tog fjärrens knappar (Mi Box 2026-12-27).
  */
  const moreList = filterPlayerMenu([
    { key: 'multi', label: tt('menuMultiview'), run: tv.onOpenMultiview },
    { key: 'multi-add', label: tt('menuAddMultiview'), run: () => tv.onAddToMultiview(channel) },
    { key: 'fav', label: tv.favourite ? tt('menuRemoveFavourite') : tt('menuAddFavourite'), run: tv.onToggleFavourite },
    { key: 'info', label: tt('menuChannelDetails'), run: tv.onOpenChannelDetails },
    ...(controls?.stats ? [{ key: 'stats', label: controls.stats.on ? tt('menuStatsHide') : tt('menuStatsShow'), run: controls.stats.toggle }] : []),
    { key: 'screen-off', label: tt('menuScreenOff'), run: () => setScreenOff(true) },
  ], tv.playerMenuHidden ?? [])
  moreCount.current = moreList.length
  moreRun.current = (row) => moreList[row]?.run()
  const openMenu = () => setNav({ ...navNow.current, mode: 'more', row: 0 })
  holdRef.current = openMenu

  // Fjärrens mappade knappar (use-remote-keys.ts): spelarens egna tas här, resten går vidare till skalet.
  const remoteRef = useRef<(action: RemoteAction) => boolean>(() => false)
  remoteRef.current = (action) => {
    if (tv.gateOpen) return true
    if (screenOff) { setScreenOff(false); return true }
    switch (action) {
      case 'miniGuide': setNav(nav.mode === 'guide' ? { ...nav, mode: 'off' } : openGuide(nav, ctxRef.current)); return true
      case 'menu': openMenu(); return true
      case 'info': tv.onOpenChannelDetails(); return true
      case 'favourite': tv.onToggleFavourite(); return true
      case 'playPause': onTogglePause(); return true
      case 'channelUp': dispatch('chUp'); return true
      case 'channelDown': dispatch('chDown'); return true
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

  // Ny kanal (öppnad, zappad, sifferzapp, automatiskt källbyte): visa vad som spelas en stund.
  useEffect(() => {
    setPeek(true)
    const timer = window.setTimeout(() => setPeek(false), tv.bannerHideMs > 0 ? tv.bannerHideMs : 4000)
    return () => window.clearTimeout(timer)
  }, [key, tv.bannerHideMs])

  // Pekare (luftmus på boxen, mus i TV-läget på datorn): en rörelse visar kontrollerna, klick kör.
  const navRef = useRef(nav)
  navRef.current = nav
  const blockedRef = useRef(false)
  blockedRef.current = tv.gateOpen
  useEffect(() => {
    const onPointer = () => {
      if (blockedRef.current) return
      if (screenOffRef.current) { setScreenOff(false); return }
      if (navRef.current.mode === 'off') setNav({ ...navRef.current, mode: 'controls' })
      poke()
    }
    window.addEventListener('pointermove', onPointer)
    window.addEventListener('pointerdown', onPointer)
    return () => {
      window.removeEventListener('pointermove', onPointer)
      window.removeEventListener('pointerdown', onPointer)
    }
  }, [setNav, poke])
  /** Klick på en knapp eller rad: ställ fokus där och gör som OK. */
  const clickAt = (next: Partial<NavState>) => { setNav({ ...nav, ...next }); dispatch('ok') }

  return (
    <div ref={rootRef} data-p2="tv" tabIndex={-1} style={{ position: 'absolute', inset: 0, zIndex: 30, pointerEvents: 'none', outline: 'none', color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>
      {barOpen || peeking ? (
        <div data-testid="p2-bar" style={{ position: 'absolute', inset: 0, background: P2_SCRIM.tv }}>
          {replayMatch ? <PlayerReplayBadge match={replayMatch} ps={legacyPs} top={56} /> : null}
          <div style={{ position: 'absolute', left: 96, right: 96, bottom: 50, display: 'flex', flexDirection: 'column', gap: 22, pointerEvents: 'auto' }}>
            {replayMatch ? <PlayerReplayInfo match={replayMatch} ps={legacyPs} nowMs={tv.nowMs} locale={tv.locale} /> : null}
            {rec.error ? <RecordingErrorNote error={rec.error} ps={legacyPs} tt={tt} onOpenSupporter={rec.openSupporter} /> : null}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 60 }}>
              <TitleBlock
                channel={channel}
                channelLine={channelLine}
                title={cleaned?.title ?? channelName}
                quality={tv.quality ?? names.quality}
                meta={meta}
                recSeconds={rec.active ? (nowMs - (rec.active.startedAt ?? rec.active.startAt)) / 1000 : null}
                surface="tv"
              />
              {info.next && nextTitle ? <NextBlock label={`${tt('playerNext')} ${formatClock(info.next.start, tv.locale)}`} title={cleanProgrammeTitle(nextTitle).title} hidden={nav.mode === 'timeline'} tv /> : null}
            </div>
            <PlayerTimeline tl={tl} surface="tv" focused={nav.mode === 'timeline'} pending={pending} lag={input.lag} locale={tv.locale} />
            {/* 52 px mellan tidslinje och knapprad: etiketten ovanför knappen får inte täcka starttiden. */}
            {barOpen ? <div style={{ marginTop: 30 }}><ControlRow
              onPress={(id) => clickAt({ mode: 'controls', focus: id })}
              ids={ids}
              focus={nav.mode === 'controls' ? nav.focus : null}
              held={nav.mode === 'av' ? 'av' : nav.mode === 'more' ? 'more' : null}
              paused={paused}
              live={!behind && !isReplay}
              behindLag={input.lag}
              state={{
                recording: !!rec.active,
                recordLocked: rec.locked,
                sleepLabel: sleepOn && controls?.sleep ? liveSleepLabel(controls.sleep, tt) : null,
                pictureLabel: controls?.aspectLabel ?? '',
                sourceLabel: sources.length > 1 ? sourceButtonLabel(sources, tv.quality ?? names.quality) : null,
                matchCount: liveMatches > 0 ? liveMatches : null,
                muted: controls?.muted ?? false,
                reminded: info.next ? isReminded(channel, info.next) : false,
                nextTitle: nextTitle ? cleanProgrammeTitle(nextTitle).title : null,
              }}
              surface="tv"
            /></div> : null}
          </div>
        </div>
      ) : null}
      {nav.mode === 'panel' ? <SidePanel box={tvBox} tab={panelTab} tabs={tabs} row={nav.row} col={nav.col} channel={channel} tv={tv} model={panel} picked={picked} nowMs={tv.nowMs} onRow={(row, col) => clickAt({ row, col })} onTab={(tab) => setNav({ ...nav, tab, row: -1, col: 0 })} filter={panelTab === 'channels' ? { items: pCats.map((c) => c.label), selected: pCat, menuRow: nav.panelMenu, onToggle: () => setNav({ ...nav, panelMenu: nav.panelMenu >= 0 ? -1 : pCat }), onPick: (panelCat) => setNav({ ...nav, panelCat, panelMenu: -1, row: 0, col: 0 }) } : undefined} /> : null}
      {guideOpen ? <GuideGrid surface="tv" box={tvBox} channels={gChannels} row={nav.row} focusTime={nav.focusTime} first={Math.max(0, gFirst.current)} categories={gCats} category={gCat} playingKey={key} schedules={gSchedules} reminded={isReminded} numberOf={tv.numberOf} nowMs={tv.nowMs} locale={tv.locale} onCell={(row, focusTime) => clickAt({ row, focusTime })} onCategory={(category) => setNav({ ...nav, category, row: -1 })} onAction={() => dispatch('ok')} dropdown={gDropdown} menuRow={nav.catMenu} onMenu={() => setNav({ ...nav, row: -1, catMenu: nav.catMenu >= 0 ? -1 : gCat })} onMenuPick={(category) => setNav({ ...nav, category, row: -1, catMenu: -1 })} /> : null}
      {nav.mode === 'av' && controls?.av ? <AvPanelTv box={tvBox} av={controls.av} row={nav.row} locale={tv.locale} onRow={(row) => clickAt({ row })} /> : null}
      {zap.open ? <ZapCard list={tv.neighbours} index={zap.index} playingKey={key} nowFor={tv.nowFor} nowMs={tv.nowMs} locale={tv.locale} /> : null}
      {noSeek ? (
        <div data-testid="p2-noseek" role="status" style={{ position: 'absolute', left: '50%', bottom: 56, transform: 'translateX(-50%)', padding: '16px 30px', borderRadius: 18, fontSize: 21, fontWeight: 600, whiteSpace: 'nowrap', ...glassSurface('tv') }}>{tt('playerNoSeek')}</div>
      ) : null}
      {nav.mode === 'more' ? (
        <MenuBox surface={tvBox ? 'tvBox' : 'tv'} testId="p2-more" title={tt('moreActions')}>
          {moreList.map((a, i) => <MenuRow key={a.key} surface={tvBox ? 'tvBox' : 'tv'} testId="p2-more-row" focused={nav.row === i} icon={MORE_ICON[a.key]} label={a.label} onClick={() => clickAt({ row: i })} />)}
        </MenuBox>
      ) : null}
      {controls?.stats?.on && controls.stats.lines.length > 0 ? <PlayerStatsPanel lines={controls.stats.lines} ps={legacyPs} /> : null}
      {screenOff ? <ScreenOffLayer hint={tt('screenOffHint')} ps={legacyPs} onWake={() => setScreenOff(false)} /> : null}
    </div>
  )
}
