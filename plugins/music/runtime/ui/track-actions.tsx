import { TV } from '../../../_shared/tv-kit/tv-ui'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { musicPlayer } from '../player/engine'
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
    { key: 'queue', label: mt('addToQueue'), run: () => musicPlayer.dispatch({ type: 'enqueue', track: t }) },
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
  const box = tvSize(platform, 40, 36, 48)
  const btn = { width: box, height: box, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' } as const
  const icon = tvSize(platform, 20, 18, 24)
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 2, flexShrink: 0 }}>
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
