import { TV } from '../../../_shared/tv-kit/tv-ui'
import { PHONE_ROW_ICON } from './phone-row'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { getPlayerSnapshot, musicPlayer, usePlayerField } from '../player/engine'
import { startRadio } from '../player/radio'
import { isFavoriteTrack, toggleFavoriteTrack, useFavorites } from '../library/favorites'
import { tvSize, type Platform } from './cover'
import { HeartIcon, useChoiceMenu } from './v2-parts'
import { openPlaylistPicker, playlistPickerActions } from './playlist-menu'
import { useNewPlaylistDialog } from './new-playlist-dialog'

const NO_LAYER = () => () => {}

/**
 * En knapp inne i en klickbar rad: trycket stannar på knappen och spelar inte
 * raden (samma grepp som albumsidans hjärta och tre prickar).
 */
export function rowStop(run: (el: HTMLElement) => void) {
  return {
    'data-f': '',
    tabIndex: 0,
    role: 'button' as const,
    onClick: (e: { stopPropagation(): void; currentTarget: HTMLElement }) => { e.stopPropagation(); run(e.currentTarget) },
    onKeyDown: (e: { key: string; preventDefault(): void; stopPropagation(): void; currentTarget: HTMLElement }) => {
      if (e.key !== 'Enter' && e.key !== ' ') return
      e.preventDefault()
      e.stopPropagation()
      run(e.currentTarget)
    },
    onKeyUp: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onPointerDown: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onPointerUp: (e: { stopPropagation(): void }) => e.stopPropagation(),
    onContextMenu: (e: { stopPropagation(): void }) => e.stopPropagation(),
  }
}

/** Ikonen för "Lägg i spellista": en lista med ett plus. */
export function PlaylistAddIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" aria-hidden="true">
      <path d="M4 6h11M4 11h11M4 16h7M18 13v8M14 17h8" />
    </svg>
  )
}

const trackKey = (t: Track) => `${t.sourceId}:${t.id}`

/** Ikonen för en låt man själv lagt i kön: tre rader med en pil. */
export function QueuedIcon({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 6h12M4 11h12M4 16h7M15 15l3 3 3-3M18 11v7" />
    </svg>
  )
}

/** Står låten i den egna kön (Lägg i kö / Spela härnäst)? */
export function isTrackQueued(t: Track): boolean {
  const key = trackKey(t)
  return getPlayerSnapshot().queue.upNext.some((x) => x.queued && trackKey(x) === key)
}

/** Ta bort låtens första förekomst ur den egna kön. */
export function removeTrackFromQueue(t: Track): void {
  const key = trackKey(t)
  const at = getPlayerSnapshot().queue.upNext.findIndex((x) => x.queued && trackKey(x) === key)
  if (at >= 0) musicPlayer.dispatch({ type: 'remove', index: at })
}

/**
 * KÖMÄRKET (Jerry 2026-12-19: "en ikon bredvid tidsstämpeln, så ser man att den
 * redan är tillagd"). Alla enheter. Raden ritas om bara när den egna köns
 * innehåll ändras, inte vid tidsuppdateringar.
 */
export function QueuedMark({ t, platform }: { t: Track; platform: Platform }) {
  const { mt } = useMusicText()
  const key = trackKey(t)
  const on = usePlayerField((s) => s.queue.upNext.some((x) => x.queued && trackKey(x) === key))
  if (!on) return null
  return (
    <span data-testid="music-queued-mark" role="img" aria-label={mt('inQueue')} title={mt('inQueue')}
      style={{ display: 'inline-flex', alignItems: 'center', color: TV.acc, flexShrink: 0 }}>
      <QueuedIcon size={tvSize(platform, 17, 16, 24)} />
    </span>
  )
}

/** Lägg i kö, eller Ta bort från kön när låten redan står där. */
export function queueMenuItem(t: Track, mt: ReturnType<typeof useMusicText>['mt']) {
  return isTrackQueued(t)
    ? { key: 'unqueue', label: mt('removeFromQueue'), run: () => removeTrackFromQueue(t) }
    : { key: 'queue', label: mt('addToQueue'), run: () => musicPlayer.dispatch({ type: 'enqueue', track: t }) }
}

/**
 * LÅTENS MENY OCH "LÄGG I SPELLISTA" ÖVERALLT (Jerry 2026-12-17: "man ska inte
 * behöva leta efter lägg till i playlist"). Varje låtrad får hjärta, en synlig
 * spellisteknapp och tre prickar (spela härnäst, lägg i kö, starta radio,
 * lägg i spellista); ett långtryck på raden öppnar samma meny.
 */
export function useTrackMenu(platform: Platform, pushLayer: (close: () => void) => () => void = NO_LAYER) {
  const { mt } = useMusicText()
  const menu = useChoiceMenu(platform, pushLayer)
  const dialog = useNewPlaylistDialog(platform)
  const openPicker = (songs: Track[], name: string, el: HTMLElement | null) => menu.open(mt('addToPlaylist'), el, playlistPickerActions(songs, name, mt, undefined, (s, n) => openPlaylistPicker(() => dialog.ask(s, n))))
  // TV: raden har inga ikoner, så hjärtat bor i hållmenyn (Jerry 2026-12-18: "lägg in dom i long press-menyn istället").
  const favItem = (t: Track) => ({ key: 'fav', label: isFavoriteTrack(t) ? mt('favRemove') : mt('favAdd'), run: () => { void toggleFavoriteTrack(t) } })
  const openTrack = (t: Track, el: HTMLElement | null) => menu.open(t.title, el, [
    ...(platform === 'tv' ? [favItem(t)] : []),
    { key: 'next', label: mt('playNext'), run: () => musicPlayer.dispatch({ type: 'playNext', track: t }) },
    queueMenuItem(t, mt),
    { key: 'radio', label: mt('startRadio'), run: () => { void startRadio(t, mt('radioOf', { title: t.title })) } },
    { key: 'playlist', label: mt('addToPlaylist'), run: () => openPlaylistPicker(() => openPicker([t], t.title, el)) },
  ])
  return { node: <>{menu.node}{dialog.node}</>, openTrack, openPicker, favItem }
}

/** Hjärta, spellisteknapp och tre prickar längst till höger i en låtrad. */
export function TrackRowTools({ t, platform, testId, menu }: { t: Track; platform: Platform; testId: string; menu: ReturnType<typeof useTrackMenu> }) {
  const { mt } = useMusicText()
  useFavorites()
  // TV: inga ikoner i raden — allt ligger i hållmenyn, likadant överallt där låtrader finns (Jerry 2026-12-18).
  if (platform === 'tv') return null
  const fav = isFavoriteTrack(t)
  // Telefonen: tätt ihop bredvid titeln (phone-row.tsx).
  const box = tvSize(platform, PHONE_ROW_ICON, 36, 48)
  const btn = { width: box, height: box, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' } as const
  const icon = tvSize(platform, 20, 18, 24)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: platform === 'phone' ? 0 : 2, flexShrink: 0 }}>
      <div {...rowStop(() => { void toggleFavoriteTrack(t) })} data-testid={`${testId}-heart`} aria-label={mt('favorite')} aria-pressed={fav ? 'true' : 'false'} style={{ ...btn, color: fav ? TV.acc : 'rgba(255,255,255,0.35)' }}>
        <HeartIcon on={fav} size={icon} />
      </div>
      <div {...rowStop((el) => menu.openPicker([t], t.title, el))} data-testid={`${testId}-playlist`} aria-label={mt('addToPlaylist')} title={mt('addToPlaylist')} style={{ ...btn, color: 'rgba(255,255,255,0.55)' }}>
        <PlaylistAddIcon size={icon} />
      </div>
      <div {...rowStop((el) => menu.openTrack(t, el))} data-testid={`${testId}-more`} aria-label={mt('more')} style={{ ...btn, color: TV.muted, fontSize: icon, letterSpacing: 1 }}>
        <svg width={icon} height={icon} viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8" /><circle cx="12" cy="12" r="1.8" /><circle cx="19" cy="12" r="1.8" /></svg>
      </div>
    </div>
  )
}
