import { MUSIC_ACC_TEXT } from './accent'
import { useEffect, useRef, useState, type ReactNode, useLayoutEffect } from 'react'
import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import type { Track } from '../model'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { musicPlayer, usePlayerField, type SleepMode, type Transition } from '../player/engine'
import { startRadio } from '../player/radio'
import { isFavoriteTrack, toggleFavoriteTrack, useFavorites } from '../library/favorites'
import { playCountOf, usePlayStats } from '../library/play-stats'
import { Cover, coverUrl, formatDuration, tvSize, type Platform } from './cover'
import { useCoverTone } from './cover-tone'
import { PHONE_BOTTOM_INSET, SkipIcon } from './mini-player'
import { usePageFill } from './page-fill'
import { LyricsView } from './lyrics-view'
import { useLyricWindow, useTrackLyrics } from './lyrics-card'
import { ChipButton, HeartIcon, RoundButton, VolumeControl, checked, formatLabel, useChoiceMenu } from './v2-parts'
import { showMusicToast } from './toast'
import { CoverFlow, playFlowAlbum, useCoverFlow } from './cover-flow'
import { useTvFlow } from './cover-flow-model'
import { setBrowseBackdrop } from './backdrop-store'
import { getNpStartMode } from './np-start-mode'
import { openPlaylistPicker, playlistPickerActions } from './playlist-menu'
import { PlaylistAddIcon } from './track-actions'
import { useNewPlaylistDialog } from './new-playlist-dialog'
import type { FlowAlbum } from './cover-flow-model'
import type { QueueState } from '../player/queue'

/** Läget i Spelas nu följer med mellan låtar och omstarter. */
const MODE_KEY = 'music_np_mode_v1'
/** Det äldre textläget (på/av) läses en gång: på = Delad. */
const OLD_LYRICS_KEY = 'music_np_lyrics_v1'

export type NpMode = 'cover' | 'split' | 'lyrics'
const MODES: NpMode[] = ['cover', 'split', 'lyrics']

function lastMode(): NpMode {
  try {
    const v = getScopedStorageItem(MODE_KEY) as NpMode | null
    if (v && MODES.includes(v)) return v
    return getScopedStorageItem(OLD_LYRICS_KEY) === '1' ? 'split' : 'cover'
  } catch { return 'cover' }
}

/** Läget som begärts för nästa öppning (textkortet på albumsidan); gäller en gång. */
let requested: NpMode | null = null

/** Startläget: en begäran först, annars inställningen (np-start-mode.ts), där `last` är det senast valda. */
function storedMode(): NpMode {
  if (requested) return requested
  const start = getNpStartMode()
  return start === 'last' ? lastMode() : start
}

/** Öppna Spelas nu i ett visst läge (textkortet på albumsidan). */
export function setNowPlayingMode(mode: NpMode): void {
  requested = mode
  try { setScopedStorageItem(MODE_KEY, mode) } catch { /* fullt */ }
}

const SLEEP_LABEL: Record<Exclude<SleepMode, 'off'>, MusicStringKey> = { '15': 'sleep15', '30': 'sleep30', '60': 'sleep60', track: 'sleepTrack' }
const TRANSITION_LABEL: Record<Transition, MusicStringKey> = { none: 'transNone', crossfade: 'transCrossfade', smart: 'transSmart', gapless: 'transGapless' }

export interface NowPlayingProps {
  platform: Platform
  onClose(): void
  onOpenQueue(): void
  /** Skrivbord: fliken till höger (Kö/Text), ägd av sidan så minispelarens knappar kan välja den. */
  side?: 'queue' | 'lyrics' | 'closed'
  onSide?(tab: 'queue' | 'lyrics' | 'closed'): void
  children?: ReactNode
  /** Skrivbord: kön (children) står som en kolumn bredvid i stället för över vyn. */
  queueOpen?: boolean
  /** Stänger kön (TV: ett läge valt med kön öppen ska synas, Jerry 2026-12-18). */
  onCloseQueue?: () => void
  /** Lager för valmenyer och ark (sömntimer, övergång, "…"). */
  pushLayer?: (close: () => void) => () => void
  onGoToAlbum?: (t: Track) => void
  /** Coverflow: öppna ett album man bläddrat fram. */
  onOpenAlbum?: (a: { id: string; sourceId: string; title: string; artist: string }) => void
  onStartParty?: () => void
  /** Skrivbordets coverflow: krysset stänger vyn och går till albumet som spelas. */
  onCloseToAlbum?: (t: Track) => void
}

const NO_LAYER = () => () => {}

/** Spelas nu (skärm 10 v2): Omslag, Delad och Bara text, vågform, sömntimer och övergång. */
/** Det valda läget i Spelas nu-raden (Omslag/Delad/Text): coverflows väg uppåt på TV. */
const NP_PLAYER_CONTROLS = ['timeline', 'sleep', 'transition', 'shuffle', 'prev', 'toggle', 'next', 'repeat', 'lyrics', 'queue'].map((id) => `[data-testid="music-np-${id}"]`).join(', ')
const NP_MODE_SELECTED = '[data-testid^="music-np-mode-"][aria-checked="true"]'

export function NowPlaying({ platform, onClose, onOpenQueue, children, queueOpen = false, onCloseQueue, side, onSide, pushLayer = NO_LAYER, onGoToAlbum, onOpenAlbum, onStartParty, onCloseToAlbum }: NowPlayingProps) {
  const { mt, lang } = useMusicText()
  const fill = usePageFill()
  useFavorites()
  usePlayStats()
  // Bara det som byts sällan: tiden lever i vågformen och textrutan, så vyn
  // (omslaget, färgfälten) ritas inte om fyra gånger i sekunden.
  const queue = usePlayerField((s) => s.queue)
  const playing = usePlayerField((s) => s.playing)
  const error = usePlayerField((s) => s.error)
  const transition = usePlayerField((s) => s.transition)
  const sleep = usePlayerField((s) => s.sleep)
  const t = queue.current
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [mode, setModeState] = useState<NpMode>(storedMode)
  const setMode = (m: NpMode) => { try { setScopedStorageItem(MODE_KEY, m) } catch { /* fullt */ } setModeState(m) }
  // Begäran är förbrukad när vyn öppnats (i en effekt, så att Reacts dubbla initiering i dev inte äter den).
  useEffect(() => { requested = null }, [])
  const menu = useChoiceMenu(platform, pushLayer)
  const playlistRef = useRef<HTMLSpanElement | null>(null)
  const newPlaylist = useNewPlaylistDialog(platform)
  const askName = (s: Track[], n: string) => openPlaylistPicker(() => newPlaylist.ask(s, n))
  const [ownTab, setOwnTab] = useState<'queue' | 'lyrics'>('queue')
  const tvFlow = useTvFlow()
  // Coverflow: bakgrunden följer albumet man bläddrat till (Jerry 2026-12-15); null = det som spelas.
  const [browsed, setBrowsed] = useState<{ sourceId: string; coverId?: string } | null>(null)
  // Menyn och sidan under följer med (backdrop-store), så glaset i menyn får samma ton.
  // Utan sidopanel (TV, telefon) räknas den som stängd: där skickades det bläddrade albumet aldrig vidare,
  // så menyn behöll första albumets färg medan bakgrunden bytte (Jerry 2026-12-17, TV).
  const noSidePanel = side === undefined || side === 'closed'
  const browsedSource = browsed && noSidePanel ? browsed.sourceId : undefined
  const browsedCover = browsed && noSidePanel ? browsed.coverId : undefined
  // Färgtonen följer albumet man ser: det bläddrade, annars det som spelas.
  const tone = useCoverTone(browsedSource ? coverUrl(browsedSource, browsedCover, 64) : t ? coverUrl(t.sourceId, t.coverId, 64) : null)
  useEffect(() => { setBrowseBackdrop(browsedSource, browsedCover); return () => setBrowseBackdrop() }, [browsedSource, browsedCover])
  // Stängd panel minns sin flik, så den öppnas där den stod.
  const sideClosed = side === 'closed'
  const sideTab = side && side !== 'closed' ? side : ownTab
  useEffect(() => { if (side && side !== 'closed') setOwnTab(side) }, [side])
  const setSideTab = (tab: 'queue' | 'lyrics') => { setOwnTab(tab); onSide?.(tab) }
  const hasTrack = t !== null
  // TV: fokus till Spela/Paus när lagret öppnas, tillbaka dit det var när det stängs.
  useEffect(() => {
    if (platform !== 'tv' || !hasTrack) return
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    // Öppnas lagret med kön synlig står fokus på köns första låt i stället (Jerry 2026-12-18).
    const timer = setTimeout(() => (rootRef.current?.querySelector<HTMLElement>('[data-testid="music-queue-row-0"]') ?? rootRef.current?.querySelector<HTMLElement>('[data-init]'))?.focus(), 0)
    return () => {
      clearTimeout(timer)
      if (before?.isConnected) setTimeout(() => { if (before.isConnected) before.focus() }, 0)
    }
  }, [platform, hasTrack])
  // TV med kön: ▴ från spelaren går tillbaka till Rensa/Klar om man kom därifrån, inte in i listan (Jerry 2026-12-18:
  // "upp hamnar på låtlistan från playern, fast man inte kom därifrån"). Kommer man från listan gäller geometrin.
  const tvQueueOpen = platform === 'tv' && queueOpen
  useEffect(() => {
    if (!tvQueueOpen) return
    const root = rootRef.current
    if (!root) return
    const controls = () => [...root.querySelectorAll<HTMLElement>(NP_PLAYER_CONTROLS)]
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      if (!el) return
      if (el.matches(NP_PLAYER_CONTROLS)) {
        // ◂/▸ längs spelarraden stannar i raden: kölistan sträcker sig ner bakom den, och geometrin tog
        // en låt i stället för Shuffle (Jerry 2026-12-18: "höger från transition hoppar upp, inte till playern").
        const row = controls().filter((c) => c.getAttribute('data-testid') !== 'music-np-timeline')
        row.forEach((c, i) => {
          const link = (attr: string, n: HTMLElement | undefined) => { if (n) c.setAttribute(attr, `[data-testid="${n.getAttribute('data-testid')}"]`); else c.removeAttribute(attr) }
          link('data-f-left', row[i - 1]); link('data-f-right', row[i + 1])
        })
        return
      }
      // Från listan: vanlig geometri. Annars tillbaka till posten man kom ifrån (Rensa, Cover/Split …).
      const id = el.getAttribute('data-testid')
      const inList = !!el.closest('[data-testid="music-queue"]') && !el.closest('[data-testid="music-queue-clear"], [data-testid="music-queue-done"]')
      for (const c of controls()) { if (inList || !id) c.removeAttribute('data-f-up'); else c.setAttribute('data-f-up', `[data-testid="${id}"]`) }
      // Från listan: ▴ från tidslinjen går till det valda läget uppe till höger, inte till närmaste låt
      // (Jerry 2026-12-19: "ska hoppa till menyn uppe i högra hörnet").
      if (inList) {
        const on = root.querySelector('[data-testid^="music-np-mode-"][aria-checked="true"]')?.getAttribute('data-testid') ?? 'music-np-mode-cover'
        root.querySelector('[data-testid="music-np-timeline"]')?.setAttribute('data-f-up', `[data-testid="${on}"]`)
      }
    }
    root.addEventListener('focusin', onFocusIn)
    return () => { root.removeEventListener('focusin', onFocusIn); for (const c of controls()) { c.removeAttribute('data-f-up'); c.removeAttribute('data-f-left'); c.removeAttribute('data-f-right') } }
  }, [tvQueueOpen])
  // Ett läge valt från kön: Bakåt på fjärren går tillbaka till kön (Jerry 2026-12-18: "måste kunna gå tillbaka till que").
  const backToQueue = useRef<(() => void) | null>(null)
  // Vald från kön: tillbakapil före Cover i stället för stängpilen (Jerry 2026-12-19: "kan inte komma tillbaka till que").
  const [fromQueue, setFromQueue] = useState(false)
  useEffect(() => { if (queueOpen) setFromQueue(false); if (queueOpen && backToQueue.current) { backToQueue.current(); backToQueue.current = null } }, [queueOpen])
  useEffect(() => () => { backToQueue.current?.(); backToQueue.current = null }, [])
  const leaveQueueFor = (m: NpMode) => {
    setMode(m)
    onCloseQueue?.()
    backToQueue.current?.()
    setFromQueue(true)
    backToQueue.current = pushLayer(() => { backToQueue.current = null; setFromQueue(false); onOpenQueue() })
  }
  // Lägesknapparnas bredd till köns rad, så Rensa hamnar bredvid dem i stället för under (--np-head-w).
  const headRef = useRef<HTMLDivElement | null>(null)
  useLayoutEffect(() => {
    const head = headRef.current
    const split = head?.parentElement
    if (!tvQueueOpen || !head || !split) return
    const sync = () => split.style.setProperty('--np-head-w', `${head.offsetWidth + 16}px`)
    sync()
    const ro = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(sync)
    ro?.observe(head)
    return () => { ro?.disconnect(); split.style.removeProperty('--np-head-w') }
  }, [tvQueueOpen])
  if (!t) return null
  const phone = platform === 'phone'
  // TV: Live TV:s mått och inga helskärmsfilter (Mi Box).
  const tv = platform === 'tv'
  const fav = isFavoriteTrack(t)
  const format = formatLabel(t, lang)
  const plays = playCountOf(t)
  const repeatLabel = queue.repeat === 'all' ? mt('repeatAll') : queue.repeat === 'one' ? mt('repeatOne') : mt('repeatOff')
  const heart = () => { void toggleFavoriteTrack(t).then((on) => showMusicToast(mt(on ? 'savedToFavorites' : 'removedFromFavorites'))) }
  const effectiveMode: NpMode = phone && mode === 'split' ? 'lyrics' : mode

  const openSleep = (el: HTMLElement | null) => menu.open(mt('sleepTimer'), el, (['off', '15', '30', '60', 'track'] as SleepMode[]).map((m) => ({
    key: m, label: checked(m === 'off' ? mt('off') : mt(SLEEP_LABEL[m]), sleep.mode === m), run: () => musicPlayer.setSleep(m),
  })))
  const openTransition = (el: HTMLElement | null) => menu.open(mt('transition'), el, (['none', 'crossfade', 'smart', 'gapless'] as Transition[]).map((m) => ({
    key: m, label: checked(mt(TRANSITION_LABEL[m]), transition === m), run: () => musicPlayer.setTransition(m),
  })))
  const openMore = (el: HTMLElement | null) => menu.open(t.title, el, [
    { key: 'radio', label: mt('startRadio'), run: () => { void startRadio(t, mt('radioOf', { title: t.title })) } },
    ...(onGoToAlbum && t.albumId ? [{ key: 'album', label: mt('goToAlbum'), run: () => onGoToAlbum(t) }] : []),
    { key: 'playlist', label: mt('addToPlaylist'), run: () => openPlaylistPicker(() => menu.open(mt('addToPlaylist'), el, playlistPickerActions([t], t.title, mt, undefined, askName))) },
    ...(onStartParty ? [{ key: 'party', label: mt('startParty'), run: onStartParty }] : []),
  ])

  const iconSize = tv ? 26 : phone ? 22 : 18
  const shuffleIcon = <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 3.8C14.3 15 15.5 16 17.5 16H21M3 16h3.5c1.2 0 2.1-.4 2.9-1.1M14.6 8.1c.8-.7 1.7-1.1 2.9-1.1H21M18 4l3 3-3 3M18 13l3 3-3 3" /></svg>
  const repeatIcon = <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3" /></svg>
  const moonIcon = <svg width={tv ? 22 : 18} height={tv ? 22 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round"><path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z" /></svg>
  const fadeIcon = <svg width={tv ? 22 : 18} height={tv ? 22 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M4 18L20 6M4 6l16 12" /></svg>
  const lyricsIcon = <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 5h14v10H9l-4 4z" /><path d="M9 9h6M9 12h4" /></svg>
  const queueIcon = <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M4 6h12M4 11h12M4 16h7M17 14v6M14 17h6" /></svg>

  const center = (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: phone ? 12 : tv ? 22 : 18 }}>
      <RoundButton testId="music-np-shuffle" label={mt('shuffle')} size={phone ? 44 : tv ? 60 : 40} active={queue.shuffle} onPress={() => musicPlayer.dispatch({ type: 'toggleShuffle' })} style={queue.shuffle ? undefined : { background: 'transparent' }}>{shuffleIcon}</RoundButton>
      <RoundButton testId="music-np-prev" label={mt('previous')} size={phone ? 52 : tv ? 72 : 48} onPress={() => musicPlayer.prev()} style={{ background: 'transparent' }}><SkipIcon dir="prev" size={phone ? 26 : tv ? 30 : 24} /></RoundButton>
      <RoundButton testId="music-np-toggle" label={playing ? mt('pause') : mt('play')} size={phone ? 72 : tv ? 96 : 64} solid init onPress={() => musicPlayer.toggle()}>{playing ? <Icons.Pause size={phone ? 30 : tv ? 36 : 26} /> : <Icons.Play size={phone ? 30 : tv ? 36 : 26} />}</RoundButton>
      <RoundButton testId="music-np-next" label={mt('next')} size={phone ? 52 : tv ? 72 : 48} onPress={() => musicPlayer.next()} style={{ background: 'transparent' }}><SkipIcon dir="next" size={phone ? 26 : tv ? 30 : 24} /></RoundButton>
      <RoundButton testId="music-np-repeat" label={repeatLabel} size={phone ? 44 : tv ? 60 : 40} active={queue.repeat !== 'off'} onPress={() => musicPlayer.dispatch({ type: 'cycleRepeat' })} style={queue.repeat !== 'off' ? undefined : { background: 'transparent' }}>
        {repeatIcon}
        {queue.repeat === 'one' ? <span style={{ position: 'absolute', top: 6, right: 6, minWidth: 16, height: 16, borderRadius: 999, background: TV.acc, color: TV.onAcc, fontSize: 11, fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>1</span> : null}
      </RoundButton>
    </div>
  )
  const sleepChip = <SleepChip platform={platform} onPress={openSleep} icon={moonIcon} />
  const transitionChip = <ChipButton platform={platform} testId="music-np-transition" icon={fadeIcon} label={transition === 'none' ? mt('transition') : mt(TRANSITION_LABEL[transition])} active={transition !== 'none'} onPress={openTransition} />
  const lyricsBtn = <RoundButton testId="music-np-lyrics" label={mt('lyrics')} size={phone ? 44 : tv ? 56 : 48} active={effectiveMode !== 'cover'} onPress={() => setMode(effectiveMode === 'cover' ? (phone ? 'lyrics' : 'split') : 'cover')}>{lyricsIcon}</RoundButton>
  const queueBtn = <RoundButton testId="music-np-queue" label={mt('queue')} size={phone ? 44 : tv ? 56 : 48} onPress={onOpenQueue}>{queueIcon}</RoundButton>
  const moreBtn = <RoundButton testId="music-np-more" label={mt('more')} size={tv ? 56 : 48} onPress={openMore} style={{ background: phone ? 'rgba(20,20,24,0.55)' : TV.s10, backdropFilter: phone ? 'blur(20px)' : undefined }}><Icons.Dots /></RoundButton>
  const closeBtn = <RoundButton testId="music-np-close" label={mt('close')} size={tv ? 56 : 48} onPress={onClose} style={{ background: phone ? 'rgba(20,20,24,0.55)' : TV.s10, backdropFilter: phone ? 'blur(20px)' : undefined }}><Icons.ChevronDown /></RoundButton>
  const contextBlock = (
    <div style={{ textAlign: 'center', minWidth: 0 }}>
      <div style={{ fontSize: tvSize(platform, 10, 12, 17), fontWeight: 700, letterSpacing: '0.16em', color: TV.dim }}>{mt('playingFrom').toUpperCase()}</div>
      <div style={{ fontSize: tvSize(platform, 13, 15, 21), fontWeight: 600, color: TV.text, overflowWrap: 'anywhere' }}>{queue.contextLabel ?? t.album}</div>
    </div>
  )
  const errorNote = error ? <div role="alert" style={{ fontSize: tvSize(platform, 14, 14, 21), color: '#e5a03a', marginTop: 6 }}>{mt('playbackError')}</div> : null
  const heartBtn = (size: number) => (
    <RoundButton testId="music-np-heart" label={mt('favorite')} size={size} active={fav} onPress={heart} style={{ color: fav ? TV.acc : TV.text, background: fav ? TV.accMix(22) : TV.s10 }}><HeartIcon on={fav} size={Math.round(size * 0.46)} /></RoundButton>
  )
  // Synlig "Lägg i spellista" bredvid hjärtat (Jerry 2026-12-17: "man ska inte behöva leta").
  const playlistBtn = (size: number) => (
    <span ref={playlistRef} style={{ display: 'inline-flex' }}><RoundButton testId="music-np-playlist" label={mt('addToPlaylist')} size={size} onPress={() => menu.open(mt('addToPlaylist'), playlistRef.current, playlistPickerActions([t], t.title, mt, undefined, askName))} style={{ color: TV.text, background: TV.s10 }}><PlaylistAddIcon size={Math.round(size * 0.46)} /></RoundButton></span>
  )

  const backdrop = <NpBackdrop track={browsed && sideClosed ? { ...t, sourceId: browsed.sourceId, coverId: browsed.coverId } : t} platform={platform} tone={tone} />

  if (phone) {
    return (
      <div ref={rootRef} data-testid="music-now-playing" data-panel-root="" style={{ position: 'fixed', inset: 0, zIndex: 60, background: '#000', color: TV.text, fontFamily: TV.font, overflow: 'hidden', animation: 'lumio-music-sheet 200ms ease-out' }}>
        {backdrop}
        <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', boxSizing: 'border-box', paddingBottom: `calc(16px + ${PHONE_BOTTOM_INSET})`, overflowY: 'auto' }}>
          <div style={{ position: 'relative', height: 'min(540px, 58vh)', flexShrink: 0 }}>
            {effectiveMode === 'cover' ? (
              <div style={{ position: 'absolute', inset: 0, WebkitMaskImage: 'linear-gradient(180deg, #000 60%, transparent 100%)', maskImage: 'linear-gradient(180deg, #000 60%, transparent 100%)' }}>
                <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={540} radius={0} style={{ width: '100%', height: '100%' }} />
              </div>
            ) : (
              // Ingen toning här: textraderna tonar själva i LyricsView. En toning över hela rutan lade också tidsknapparna (Tidigare/Senare) i skugga (Jerry 2026-12-16); de står nu 10 px upp, fria från den.
              <div data-testid="music-np-lyrics-box" style={{ position: 'absolute', inset: '72px 16px 10px', display: 'flex' }}>
                <LyricsView track={t} platform={platform} />
              </div>
            )}
            <div data-music-np-top="" style={{ position: 'absolute', top: 12, left: 16, right: 16, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
              {closeBtn}
              {contextBlock}
              {moreBtn}
            </div>
          </div>
          <div style={{ padding: '0 20px', display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: 30, fontWeight: 800, lineHeight: 1.1, overflowWrap: 'anywhere' }}>{t.title}</div>
                <div style={{ fontSize: 15, color: TV.muted, marginTop: 2 }}>{t.artist}</div>
                <div style={{ fontSize: 13, color: TV.dim, marginTop: 2 }}>{[t.album, format].filter(Boolean).join(' · ')}</div>
                {errorNote}
              </div>
              {heartBtn(44)}{playlistBtn(44)}
            </div>
            <TimelineWithTimes track={t} platform={platform} />
            {center}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
              {lyricsBtn}{sleepChip}{transitionChip}{queueBtn}
            </div>
          </div>
        </div>
        {menu.node}{newPlaylist.node}
        {children}
      </div>
    )
  }

  /*
    KÖN DOCKAD (skrivbord, Jerry 2026-12-14 med en förebild): vänster en smal
    kolumn — omslag, titel, tidslinje, knappar — och till höger kön eller
    texten under flikar. Kön lägger sig inte längre över vyn.
  */
  // Skrivbordet har EN vy (Jerry 2026-12-14, "typ 1:1" med förebilden): den
  // dockade. Lägesknapparna Omslag/Delad/Text finns bara på TV och telefon.
  if (platform === 'desktop' && children) {
    const tab = (key: 'queue' | 'lyrics', text: string, icon: ReactNode) => (
      <div {...station(() => (!sideClosed && sideTab === key ? onSide?.('closed') : setSideTab(key)), undefined, { 'data-testid': `music-np-tab-${key}`, role: 'tab', 'aria-selected': !sideClosed && sideTab === key ? 'true' : 'false' })}
        style={{ minHeight: 40, padding: '4px 10px', borderRadius: 10, display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 14, fontWeight: 600,
          color: !sideClosed && sideTab === key ? TV.acc : TV.muted }}>{icon}{text}</div>
    )
    const tabs = (
      <div role="tablist" style={{ display: 'flex', gap: 8 }}>
            {tab('lyrics', mt('lyrics'), <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 5h14v10H9l-4 4z" /><path d="M9 9h6M9 12h4" /></svg>)}
            {tab('queue', mt('queue'), <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M4 6h12M4 11h12M4 16h7M17 14v6M14 17h6" /></svg>)}
      </div>
    )
    const backBtn = <RoundButton testId="music-np-close" label={mt('close')} size={40} onPress={onClose} style={{ background: TV.s10 }}><Icons.ChevronLeft size={18} /></RoundButton>
    const tools = (
      <div data-testid="music-np-tools" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, marginTop: 4 }}>
        {heartBtn(40)}{playlistBtn(40)}
        <SleepTool onPress={openSleep} icon={moonIcon} />
        <ToolButton testId="music-np-transition" label={transition === 'none' ? mt('transition') : mt(TRANSITION_LABEL[transition])} active={transition !== 'none'} onPress={openTransition}
          text={transition === 'none' ? undefined : mt(TRANSITION_LABEL[transition])}>{fadeIcon}</ToolButton>
        <ToolButton testId="music-np-more" label={mt('more')} onPress={openMore}><Icons.Dots size={18} /></ToolButton>
        <div style={{ marginLeft: 6 }}><VolumeControl testId="music-np-volume" /></div>
      </div>
    )
    /*
      PANELEN STÄNGD = COVERFLOW (Jerry 2026-12-15). Öppnar man Texter eller
      Kö går vyn tillbaka till den dockade, som den var.
    */
    if (sideClosed) {
      return (
        <div ref={rootRef} data-testid="music-now-playing" data-np-view="flow" data-beside-rail={fill ? '1' : undefined} data-panel-root=""
          style={{ position: 'fixed', inset: 0, zIndex: 60, background: '#000', color: TV.text, fontFamily: TV.font, overflow: 'hidden', display: 'flex', flexDirection: 'column', padding: '28px 44px 32px', boxSizing: 'border-box' }}>
          {backdrop}
          <div style={{ position: 'relative', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
            <RoundButton testId="music-np-close" label={mt('close')} size={40} onPress={() => (onCloseToAlbum ? onCloseToAlbum(t) : onClose())} style={{ background: TV.s10 }}>
              <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </RoundButton>
            {tabs}
          </div>
          <FlowStage track={t} queue={queue} format={format} errorNote={errorNote} timeline={<TimelineWithTimes track={t} platform={platform} />} center={center} tools={tools} onOpenAlbum={onOpenAlbum} onBrowse={setBrowsed} />
          {menu.node}{newPlaylist.node}
        </div>
      )
    }
    return (
      <div ref={rootRef} data-testid="music-now-playing" data-beside-rail={fill ? '1' : undefined} data-panel-root=""
        style={{ position: 'fixed', inset: 0, zIndex: 60, background: '#000', color: TV.text, fontFamily: TV.font, overflow: 'hidden', display: 'flex' }}>
        {backdrop}
        <div data-testid="music-np-docked-left" style={{ position: 'relative', flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', padding: '28px 44px 32px', boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center' }}>{backBtn}</div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            {/* Kolumnen är lika bred som omslaget, så titel, tidslinje och knappar
                står kant i kant med det. Bredden följer fönstrets höjd. */}
            <div data-testid="music-np-column" style={{ width: 'max(220px, min(440px, calc(100vh - 360px)))', maxWidth: '100%', display: 'flex', flexDirection: 'column', gap: 12 }}>
              <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={520} radius={14} style={{ boxShadow: '0 30px 80px rgba(0,0,0,0.6)', width: '100%', height: 'auto', aspectRatio: '1' }} />
              <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12, marginTop: 8 }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: 22, fontWeight: 800, lineHeight: 1.1, overflowWrap: 'anywhere' }}>{t.title}</div>
                  <div style={{ fontSize: 14, color: TV.muted, marginTop: 4, overflowWrap: 'anywhere' }}>{[t.artist, t.album].filter(Boolean).join(' — ')}</div>
                  {errorNote}
                </div>
                {format ? <span data-testid="music-np-format" style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.04em', padding: '4px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.28)', flexShrink: 0, marginBottom: 4 }}>{format}</span> : null}
              </div>
              <TimelineWithTimes track={t} platform={platform} />
              {center}
              {tools}
            </div>
          </div>
        </div>
        <div data-testid="music-np-side" style={{ position: 'relative', width: 'min(440px, 40%)', flexShrink: 0, display: 'flex', flexDirection: 'column', background: 'rgba(10,10,12,0.55)', borderLeft: `1px solid ${TV.line}`, boxSizing: 'border-box' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 4, padding: '28px 18px 0 10px' }}>
            <RoundButton testId="music-np-side-close" label={mt('npHideSide')} size={36} onPress={() => onSide?.('closed')} style={{ background: 'transparent' }}><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 6l6 6-6 6" /></svg></RoundButton>
            {tabs}
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {sideTab === 'queue' ? children : <div style={{ flex: 1, minHeight: 0, display: 'flex', padding: '16px 24px 24px' }}><LyricsView track={t} platform={platform} /></div>}
          </div>
        </div>
        {menu.node}{newPlaylist.node}
      </div>
    )
  }

  const coverSize = tv ? 520 : 480
  // TV: läget Omslag visar coverflow (inställningen under Ljud); Delad och Text är som förut.
  // TV med kön uppe: delad vy med kön i högerkolumnen, ingen coverflow (som skrivbordets dockade vy).
  const tvQueue = tv && queueOpen
  const tvFlowOn = tv && tvFlow !== 'off' && mode === 'cover' && !tvQueue
  return (
    <div
      ref={rootRef}
      data-testid="music-now-playing"
      data-beside-rail={fill ? '1' : undefined}
      data-panel-root=""
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: '#000', color: TV.text, fontFamily: TV.font, overflow: 'hidden', animation: 'lumio-music-fade 160ms ease-out' }}
    >
      {backdrop}
      {/*
        TV MED KÖN ÖPPEN (Jerry 2026-12-16: "kö på tv borde öppnas som lyrics gör … fast kön där
        undertexter är"): samma delade vy som Delad — omslaget och titeln till vänster — med kön i
        högerkolumnen. Förut en panel som låg över halva omslaget, titeln och knapparna.
      */}
      <div data-np-queue-split={tvQueue ? '1' : undefined} style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', padding: tv ? '32px 56px 40px' : '28px 44px 32px', gap: tv ? 24 : 20, boxSizing: 'border-box' }}>
        {/* Kön på TV: ingen stängpil och inget Spelas från — lägesknapparna står uppe till höger på köns rad (Jerry 2026-12-18). */}
        <div ref={headRef} data-np-head="" style={tvQueue ? { position: 'absolute', top: 32, right: 56, zIndex: 3, display: 'flex' } : { display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 16 }}>
          {tvQueue ? null : <div>{fromQueue ? null : closeBtn}</div>}
          {tvQueue ? null : contextBlock}
          <div style={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center', gap: 10 }}>
            {fromQueue && !tvQueue ? (
              <RoundButton testId="music-np-back-to-queue" label={mt('back')} size={tv ? 56 : 48} onPress={() => { setFromQueue(false); onOpenQueue() }} style={{ background: TV.s10 }}><Icons.ChevronLeft /></RoundButton>
            ) : null}
            <div role="radiogroup" style={{ display: 'flex', padding: 4, borderRadius: 999, background: 'rgba(255,255,255,0.08)', border: `1px solid ${TV.line}` }}>
              {MODES.map((m) => (
                <div key={m} {...station(() => { if (tvQueue) leaveQueueFor(m); else setMode(m) }, undefined, { 'data-testid': `music-np-mode-${m}`, 'data-f-down': tvQueue ? '[data-testid="music-np-toggle"]' : '[data-testid="music-flow"], [data-testid="music-np-lyricbox"], [data-testid="music-np-timeline"]', 'aria-checked': mode === m ? 'true' : 'false', role: 'radio' })}
                  style={{ minHeight: tv ? 48 : 36, padding: tv ? '6px 20px' : '4px 14px', borderRadius: 999, display: 'flex', alignItems: 'center', cursor: 'pointer', fontSize: tv ? 19 : 14, fontWeight: 600,
                    background: mode === m ? 'rgba(255,255,255,0.18)' : 'transparent', color: mode === m ? TV.text : TV.muted }}>
                  {mt(m === 'cover' ? 'modeCover' : m === 'split' ? 'modeSplit' : 'modeLyrics')}
                </div>
              ))}
            </div>
            {moreBtn}
          </div>
        </div>

        {tvFlowOn ? (
          <FlowStage track={t} queue={queue} format={format} errorNote={errorNote} tv={{ tilt: tvFlow === 'tilt' }} onOpenAlbum={onOpenAlbum} onBrowse={setBrowsed}
            timeline={<TimelineWithTimes track={t} platform={platform} />} center={center}
            tools={<div data-testid="music-np-tools" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 12, flexWrap: 'wrap' }}>{heartBtn(56)}{playlistBtn(56)}{sleepChip}{transitionChip}{lyricsBtn}{queueBtn}</div>} />
        ) : (
          <>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', alignItems: tvQueue ? 'flex-start' : 'center', gap: tv ? 64 : 56 }}>
            {mode === 'lyrics' && !tvQueue ? (
              <div style={{ flex: 1, minWidth: 0, height: '100%', display: 'flex' }}>
                <LyricsView track={t} platform={platform} />
              </div>
            ) : mode === 'split' || tvQueue ? (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18, flexShrink: 0, width: tv ? 420 : 360, maxWidth: '36%' }}>
                  {/* Kön på TV: omslaget lika stort som hemmets (320, Jerry 2026-12-18). */}
                  <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tvQueue ? 320 : tv ? 420 : 360} radius={18} style={{ boxShadow: '0 30px 80px rgba(0,0,0,0.6)', maxWidth: '100%', height: 'auto', aspectRatio: '1' }} />
                  <div>
                    <div style={{ fontSize: tv ? 40 : 34, fontWeight: 800, lineHeight: 1.08, overflowWrap: 'anywhere' }}>{t.title}</div>
                    <div style={{ fontSize: tv ? 26 : 20, color: TV.muted, marginTop: 4 }}>{t.artist}</div>
                    {errorNote}
                  </div>
                </div>
                <div data-testid={tvQueue ? 'music-np-queue-column' : undefined} style={{ flex: 1, minWidth: 0, height: '100%', display: 'flex' }}>
                  {tvQueue ? children : <LyricsView track={t} platform={platform} />}
                </div>
              </>
            ) : (
              <>
                <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={coverSize} radius={20} style={{ boxShadow: '0 40px 100px rgba(0,0,0,0.65)', maxWidth: '42%', maxHeight: '100%', height: 'auto', aspectRatio: '1' }} />
                <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: tv ? 14 : 12 }}>
                  <div style={{ fontSize: tv ? 72 : 80, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.02, overflowWrap: 'anywhere', textWrap: 'balance' as never }}>{t.title}</div>
                  <div style={{ fontSize: tv ? 30 : 30, fontWeight: 600, color: TV.muted }}>{t.artist}</div>
                  <div style={{ fontSize: tv ? 21 : 17, color: TV.dim }}>{[t.album, t.year].filter(Boolean).join(' · ')}</div>
                  {errorNote}
                  <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
                    {heartBtn(tv ? 52 : 44)}{playlistBtn(tv ? 52 : 44)}
                    {format ? <span data-testid="music-np-format" style={{ fontSize: tv ? 17 : 13, fontWeight: 700, letterSpacing: '0.04em', padding: tv ? '6px 12px' : '4px 10px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.28)' }}>{format}</span> : null}
                    {plays > 0 ? <span data-testid="music-np-plays" style={{ fontSize: tv ? 19 : 15, color: TV.dim }}>{mt('playedTimes', { count: plays })}</span> : null}
                  </div>
                  <LyricBox track={t} platform={platform} onOpen={() => setMode('split')} />
                </div>
              </>
            )}
          </div>
          <TimelineWithTimes track={t} platform={platform} />

          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto 1fr', alignItems: 'center', gap: 16 }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>{sleepChip}{transitionChip}</div>
            {center}
            <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>{lyricsBtn}{queueBtn}</div>
          </div>
          </>
        )}
      </div>
      {menu.node}{newPlaylist.node}
      {tvQueue ? null : children}
    </div>
  )
}

/**
 * Coverflow-läget: omslagen, sedan titel, tidslinje och knappar i en smal
 * kolumn under. Har man bläddrat bort från det som spelas visas det albumets
 * namn, och verktygsraden byts mot Spela album / Visa album / Tillbaka.
 */
function FlowStage({ track, queue, format, errorNote, timeline, center, tools, onOpenAlbum, onBrowse, tv }: {
  /** TV: fast storlek, platt eller lutad rad, TV-skalans text och knappar. */
  tv?: { tilt: boolean }
  /** Albumet i mitten när man bläddrat bort från det som spelas (null när man är tillbaka). */
  onBrowse?: (a: { sourceId: string; coverId?: string } | null) => void
  track: Track; queue: QueueState; format: string; errorNote: ReactNode; timeline: ReactNode; center: ReactNode; tools: ReactNode
  onOpenAlbum?: (a: { id: string; sourceId: string; title: string; artist: string }) => void
}) {
  const { mt } = useMusicText()
  const flow = useCoverFlow(track, queue)
  const a: FlowAlbum = flow.album
  const away = flow.away
  useEffect(() => { onBrowse?.(away ? { sourceId: a.sourceId, coverId: a.coverId } : null) }, [away, a.sourceId, a.coverId]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => () => onBrowse?.(null), []) // eslint-disable-line react-hooks/exhaustive-deps
  const pill = (testId: string, text: string, run: () => void, solid = false) => (
    <div {...station(run, undefined, { 'data-testid': testId })}
      style={{ minHeight: tv ? 56 : 40, boxSizing: 'border-box', padding: tv ? '0 26px' : '0 18px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: tv ? 21 : 14, fontWeight: 600, whiteSpace: 'nowrap',
        background: solid ? '#fff' : TV.s10, color: solid ? '#000' : TV.text }}>{text}</div>
  )
  const playBrowsed = () => { void playFlowAlbum(a).then((ok) => { if (ok) flow.backToPlaying(); else showMusicToast(mt('playbackError')) }) }
  return (
    // Skrivbordet: scenen är radens måttstock (`100cqw` i CF_SIZE), se cover-flow.tsx.
    <div data-music-flow-stage="" style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: tv ? 20 : 18, ...(tv ? null : { containerType: 'inline-size' as const, width: '100%' }) }}>
      <CoverFlow list={flow.list} index={flow.index} onIndex={flow.go} tv={tv ? { size: 400, tilt: tv.tilt, onActivate: away && a.id ? playBrowsed : undefined, up: NP_MODE_SELECTED } : undefined} />
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, textAlign: 'center', maxWidth: '100%', marginTop: 8 }}>
        <div data-testid="music-flow-title" style={{ fontSize: tv ? 44 : 28, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '100%' }}>{flow.away ? a.title : track.title}</div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', justifyContent: 'center' }}>
          <span data-testid="music-flow-sub" style={{ fontSize: tv ? 23 : 14, lineHeight: tv ? '30px' : '20px', color: TV.muted }}>{flow.away ? a.artist : [track.artist, track.album].filter(Boolean).join(' — ')}</span>
          {!flow.away && format ? <span data-testid="music-np-format" style={{ fontSize: tv ? 17 : 10, fontWeight: 700, letterSpacing: '0.04em', padding: tv ? '5px 11px' : '3px 7px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.28)', whiteSpace: 'nowrap' }}>{format}</span> : null}
        </div>
        {errorNote}
      </div>
      <div style={{ width: tv ? 1000 : 480, maxWidth: '100%' }}>{timeline}</div>
      {center}
      {flow.away ? (
        <div data-testid="music-flow-actions" style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: tv ? 12 : 10, marginTop: 4, flexWrap: 'wrap' }}>
          {a.id ? pill('music-flow-play', mt('playAlbum'), playBrowsed, true) : null}
          {a.id && onOpenAlbum ? pill('music-flow-open', mt('viewAlbum'), () => onOpenAlbum({ id: a.id!, sourceId: a.sourceId, title: a.title, artist: a.artist })) : null}
          {pill('music-flow-back', mt('npBackToPlaying'), flow.backToPlaying)}
        </div>
      ) : tools}
    </div>
  )
}

/** Omslagets färger suddade över hela ytan, med en toning mot svart nedåt. TV: ingen oskärpa (Mi Box). */
function NpBackdrop({ track, platform, tone }: { track: Track; platform: Platform; tone: string | null }) {
  const tv = platform === 'tv'
  const img = coverUrl(track.sourceId, track.coverId, tv ? 24 : 96)
  const color = tone ?? 'rgb(var(--accent-500))'
  return (
    <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden' }}>
      {/* TV: ingen oskärpa (för tungt för Mi Box/Shield) — då blir omslaget
          en skarp jättebild bakom texten, så TV får färgtonen i stället. */}
      {img && !tv
        ? <div data-music-np-glow="" style={{ position: 'absolute', inset: tv ? 0 : '-15%', backgroundImage: `url("${img}")`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.9, ...(tv ? null : { filter: 'blur(110px) saturate(1.2)' }) }} />
        : <div data-music-np-glow="" style={{ position: 'absolute', inset: '-10%', background: `radial-gradient(circle at 20% 30%, ${color}, transparent 55%), radial-gradient(circle at 80% 70%, ${color}, transparent 50%)`, opacity: 0.8, ...(tv ? null : { filter: 'blur(90px)' }) }} />}
      <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.78) 100%)' }} />
    </div>
  )
}

/**
 * Tidslinjen och tiderna: det enda i Spelas nu (utom texten) som följer
 * positionen. En tunn linje med en prick (Jerry 2026-12-14: "bort med
 * vågform"); hela raden är träffytan, så den är lätt att klicka.
 */
function TimelineWithTimes({ track, platform }: { track: Track; platform: Platform }) {
  const { mt } = useMusicText()
  const positionSec = usePlayerField((s) => s.positionSec)
  const durationSec = usePlayerField((s) => s.durationSec)
  const total = durationSec || track.durationSec || 0
  const progress = total > 0 ? Math.min(1, positionSec / total) : 0
  const tv = platform === 'tv'
  const thick = tv ? 6 : 4
  const dot = tv ? 16 : 12
  return (
    <div>
      <div
        data-testid="music-np-timeline"
        data-timeline="line"
        data-f=""
        tabIndex={0}
        role="slider"
        aria-label={mt('seek')}
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(positionSec)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
          e.preventDefault(); e.stopPropagation()
          musicPlayer.seek(Math.max(0, positionSec + (e.key === 'ArrowRight' ? 10 : -10)))
        }}
        onClick={(e) => {
          const r = e.currentTarget.getBoundingClientRect()
          if (r.width > 0 && total > 0) musicPlayer.seek(((e.clientX - r.left) / r.width) * total)
        }}
        style={{ position: 'relative', height: tvSize(platform, 24, 20, 40), display: 'flex', alignItems: 'center', cursor: 'pointer', borderRadius: 8, width: '100%' }}
      >
        <div style={{ position: 'relative', width: '100%', height: thick, borderRadius: thick, background: 'rgba(255,255,255,0.22)' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${progress * 100}%`, borderRadius: thick, background: '#fff' }} />
          <div aria-hidden="true" style={{ position: 'absolute', top: '50%', left: `${progress * 100}%`, width: dot, height: dot, marginLeft: -dot / 2, marginTop: -dot / 2, borderRadius: 999, background: TV.acc, boxShadow: '0 0 0 3px rgba(0,0,0,0.25)' }} />
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: tvSize(platform, 12, 12, 19), color: TV.dim, fontVariantNumeric: 'tabular-nums', marginTop: 2 }}>
        <span>{formatDuration(positionSec)}</span><span>{formatDuration(total || undefined)}</span>
      </div>
    </div>
  )
}

/** Textrutan i omslagsläget: raden som sjungs och nästa. Klick öppnar Delad. */
function LyricBox({ track, platform, onOpen }: { track: Track; platform: Platform; onOpen(): void }) {
  const { mt } = useMusicText()
  const lyrics = useTrackLyrics(track)
  const win = useLyricWindow(track, lyrics, 0, 1)
  if (!win || lyrics?.kind !== 'synced') return null
  const tv = platform === 'tv'
  return (
    <div data-testid="music-np-lyricbox" {...station(onOpen, undefined, { 'aria-label': mt('lyrics') })}
      style={{ marginTop: tv ? 16 : 14, maxWidth: 640, padding: tv ? '20px 24px' : '16px 20px', borderRadius: 16, background: 'rgba(255,255,255,0.08)', border: `1px solid ${TV.lineCard}`, cursor: 'pointer' }}>
      <div style={{ fontSize: tv ? 15 : 11, fontWeight: 700, letterSpacing: '0.14em', color: TV.dim, marginBottom: 6 }}>{mt('lyrics').toUpperCase()}</div>
      <div style={{ fontSize: tv ? 30 : 26, fontWeight: 700, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{win.lines[0] ?? ''}</div>
      {win.lines[1] ? <div style={{ fontSize: tv ? 24 : 20, fontWeight: 700, lineHeight: 1.25, color: 'rgba(255,255,255,0.42)', marginTop: 4, overflowWrap: 'anywhere' }}>{win.lines[1]}</div> : null}
    </div>
  )
}

/** Sömntimerns text: "Sömntimer", eller tiden kvar / "När låten är slut" när den går. */
function useSleepLabel(): { label: string; on: boolean; short: string | null } {
  const { mt } = useMusicText()
  const sleep = usePlayerField((s) => s.sleep)
  const [, tick] = useState(0)
  useEffect(() => {
    if (!sleep.endsAt) return
    const id = setInterval(() => tick((n) => n + 1), 15_000)
    return () => clearInterval(id)
  }, [sleep.endsAt])
  if (sleep.mode === 'track') return { label: mt('sleepTrack'), on: true, short: mt('sleepTrack') }
  if (sleep.endsAt) {
    const time = `${Math.max(1, Math.ceil((sleep.endsAt - Date.now()) / 60_000))} min`
    return { label: mt('sleepLeft', { time }), on: true, short: time }
  }
  return { label: mt('sleepTimer'), on: sleep.mode !== 'off', short: null }
}

/** Ikonknapp i verktygsraden (dockad Spelas nu). Med `text` blir den ett litet piller. */
function ToolButton({ testId, label, active = false, text, onPress, children }: { testId: string; label: string; active?: boolean; text?: string; onPress(el: HTMLElement | null): void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <div ref={ref} {...station(() => onPress(ref.current), undefined, { 'data-testid': testId, 'aria-label': label, title: label })}
      style={{ minWidth: 40, height: 40, boxSizing: 'border-box', padding: text ? '0 14px' : 0, borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 8, cursor: 'pointer',
        fontSize: 13, fontWeight: 600, color: active ? MUSIC_ACC_TEXT : TV.text, background: active ? TV.accMix(32) : TV.s10 }}>
      {children}{text ? <span style={{ whiteSpace: 'nowrap' }}>{text}</span> : null}
    </div>
  )
}

function SleepTool({ onPress, icon }: { onPress(el: HTMLElement | null): void; icon: ReactNode }) {
  const s = useSleepLabel()
  return <ToolButton testId="music-np-sleep" label={s.label} active={s.on} text={s.short ?? undefined} onPress={onPress}>{icon}</ToolButton>
}

/** Sömntimern: "Sömntimer", eller tiden kvar / "När låten är slut" när den går. */
function SleepChip({ platform, onPress, icon }: { platform: Platform; onPress(el: HTMLElement | null): void; icon: ReactNode }) {
  const s = useSleepLabel()
  return <ChipButton platform={platform} testId="music-np-sleep" icon={icon} label={s.label} active={s.on} onPress={onPress} />
}
