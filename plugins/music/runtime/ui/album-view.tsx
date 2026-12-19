import { MUSIC_ACC_TEXT } from './accent'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { withSourceDeadline } from '../sources/deadline'
import { findTwinAlbum } from '../library/twins'
import { PHONE_ROW_GAP, PHONE_ROW_GLASS, PhoneCoverColumn } from './phone-row'
import { getTvGlassMenu, type TvGlassMenuAction, type TvGlassMenuTarget } from '@/lib/plugin-sdk'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { MobileSheet } from '../../../_shared/tv-kit/mobile/mobile-sheet'
import { GlassMenu as MusicGlassMenu } from './glass-menu'
import type { Album, Playlist, Track } from '../model'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { clientFor, listSources } from '../sources/source-store'
import { Cover, CoverBackdrop, formatDuration, pagePad, tvSize, type Platform } from './cover'
import { errorKey } from './errors'
import { Equalizer } from './music-styles'
import { PillButton } from './music-home'
import { usePageFill } from './page-fill'
import { rememberPlayed } from './recent'
import { startRadio } from '../player/radio'
import { LOCAL_SOURCE_ID, addToLocalPlaylist, asPlaylist, createLocalPlaylist, getLocalPlaylist, listLocalPlaylists, removeLocalPlaylist, renameLocalPlaylist, takeFreshPlaylist, useLocalPlaylists } from '../playlists/local-playlists'
import { useAsync, useReloadOnRecover } from './use-async'
import { collectionState, downloadCollection, offlineTracksOf, removeCollection, useMusicOffline, type OfflineCollection } from '../offline/music-offline'
import { useMusicFeature } from '../plus'
import type { MusicStringKey } from '../music-strings'
import { isFavoriteAlbum, isFavoriteTrack, toggleFavoriteAlbum, toggleFavoriteTrack, useFavorites } from '../library/favorites'
import { HeartIcon, formatLabel, sizeLabel } from './v2-parts'
import { showMusicToast } from './toast'
import { LyricsCard } from './lyrics-card'
import { setAlbumBackdrop } from './backdrop-store'
import { useMusicFrameActive } from './music-nav'
import { playlistPickerActions } from './playlist-menu'
import { PlaylistAddIcon, QueuedMark, queueMenuItem } from './track-actions'
import { PlaylistAddSongs } from './playlist-add-songs'
import { useNewPlaylistDialog } from './new-playlist-dialog'
import { useTvTextGate } from '../../../_shared/tv-kit/tv-text-gate'
import { PLAYER_TOGGLE, byTestId, useChainedRow, usePlayerUpTo } from './player-bar-focus'

export interface AlbumViewProps {
  kind: 'album' | 'playlist'
  id: string
  sourceId: string
  /** Albumets titel och artist från kortet som öppnade sidan: svarar inte källan letas samma album upp på en annan. */
  hint?: { title: string; artist: string }
  platform: Platform
  pushLayer: (close: () => void) => () => void
  /** Stäng vyn (spellistan togs bort). */
  onClose?: () => void
  /** Textkortet: öppna Spelas nu i läget Delad. */
  openLyrics?: () => void
  /** Helskärmsknappen: öppna Spelas nu i det läge den öppnas i (Cover som standard). */
  openFullscreen?: () => void
}

type Loaded = { head: Album | Playlist; tracks: Track[] }

function shuffledCopy<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Egen station i en rad: raden under får varken klicket, OK-tangenten eller hållet. */
function rowStop(run: (el: HTMLElement) => void) {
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

export function AlbumView({ kind, id, sourceId, hint, platform, pushLayer, onClose, openLyrics, openFullscreen }: AlbumViewProps) {
  const fill = usePageFill()
  const framed = useMusicFrameActive()
  const { mt, lang } = useMusicText()
  useFavorites()
  const queue = usePlayerField((p) => p.queue)
  const isPlaying = usePlayerField((p) => p.playing)
  const [menu, setMenu] = useState<{ title: string; element: HTMLElement | null; actions: TvGlassMenuAction[] } | null>(null)
  const [find, setFind] = useState('')
  // Radion startar först när servern svarat; ett tomt svar sägs ut i stället för tystnad.
  const [radioEmpty, setRadioEmpty] = useState(false)
  const radioOn = (t: Track) => { setRadioEmpty(false); void startRadio(t, mt('radioOf', { title: t.title })).then((ok) => { if (!ok) setRadioEmpty(true) }) }
  const local = kind === 'playlist' && sourceId === LOCAL_SOURCE_ID
  const [removing, setRemoving] = useState(false)
  // Namnbyte på en egen spellista (Jerry 2026-12-17): fältet står där knapparna stod, som borttagningens fråga.
  const [renaming, setRenaming] = useState<string | null>(() => (local && takeFreshPlaylist(id) ? (getLocalPlaylist(id)?.title ?? '') : null))
  const nameGate = useTvTextGate(platform === 'tv')
  // Sökfältet: tangentbordet på OK, inte när fokus landar i fältet (samma spärr som namnfältet).
  const findGate = useTvTextGate(platform === 'tv', 'search')
  const newPlaylist = useNewPlaylistDialog(platform)
  const moreRef = useRef<HTMLDivElement | null>(null)
  const rowRef = useRef<HTMLDivElement | null>(null)
  // En egen lista läses om när den ändras (tillagda låtar, nytt namn).
  const localNow = useLocalPlaylists().find((p) => p.id === id)
  const load = useAsync<Loaded>(async () => {
    if (local) {
      // Lumovis egen spellista: läses ur enheten, låtarna pekar på sina källor.
      const p = getLocalPlaylist(id)
      if (!p) throw new Error('Playlist not found')
      return { head: asPlaylist(p), tracks: p.tracks }
    }
    try {
      const src = listSources().find((s) => s.id === sourceId)
      if (!src) throw new Error('Source not found')
      const c = clientFor(src)
      // Under källans gräns: en server som är nere faller direkt i stället för att sidan står på "Loading…".
      if (kind === 'album') { const r = await withSourceDeadline(c.album(id), sourceId); return { head: r.album, tracks: r.tracks } }
      const r = await withSourceDeadline(c.playlist(id), sourceId); return { head: r.playlist, tracks: r.tracks }
    } catch (e) {
      // Utan nät (eller utan källan): det nedladdade räcker för att lyssna.
      const offline = offlineTracksOf({ kind, id, sourceId, title: '' })
      if (offline.length === 0) {
        // Samma album på en server som svarar (Jerry 2026-12-19: jobbet onåbart hemifrån, hemmaservern har skivan).
        const twin = kind === 'album' && hint ? await findTwinAlbum(sourceId, hint.title, hint.artist).catch(() => null) : null
        const twinSrc = twin ? listSources().find((s) => s.id === twin.sourceId) : undefined
        if (!twin || !twinSrc) throw e
        const r = await withSourceDeadline(clientFor(twinSrc).album(twin.id), twin.sourceId).catch(() => null)
        if (!r) throw e
        return { head: r.album, tracks: r.tracks }
      }
      const first = offline[0]!
      const head = kind === 'album'
        ? { id, sourceId, title: first.album, artist: first.artist, coverId: first.coverId, songCount: offline.length }
        : { id, sourceId, title: first.album, songCount: offline.length }
      return { head, tracks: offline }
    }
  }, [kind, id, sourceId, local ? localNow : null])

  // Menyn ritar samma omslag bakom sig medan albumsidan står öppen.
  const loadedHead = load.data?.head
  const backdropSource = loadedHead ? (('coverSourceId' in loadedHead ? loadedHead.coverSourceId : undefined) ?? loadedHead.sourceId) : undefined
  const backdropCover = loadedHead?.coverId
  useEffect(() => {
    setAlbumBackdrop(backdropSource, backdropCover)
    return () => setAlbumBackdrop()
  }, [backdropSource, backdropCover])

  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const needle = find.trim().toLowerCase()
  const shown = (load.data?.tracks ?? []).map((t, i) => ({ t, i })).filter(({ t }) => !needle || t.title.toLowerCase().includes(needle) || t.artist.toLowerCase().includes(needle))
  /*
    TV (Jerry 2026-12-19): knappraden är en kedja från Spela till Sök och tillbaka,
    ▾ från vilken som helst av dem går till första låten som syns, ▾ från sista
    låten går till spelaren och ▴ från spelaren tillbaka till Spela.
  */
  useChainedRow(rowRef, tv, shown[0] ? byTestId(`music-track-${shown[0].i}`) : null)
  usePlayerUpTo(tv, byTestId('music-play-all'), '[data-testid="music-album-page"]')
  useReloadOnRecover(!!load.error, load.reload)
  if (load.error) {
    return (
      <div style={{ padding: phone ? 16 : 40, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
        <div style={{ fontSize: phone ? 19 : tv ? 26 : 14, fontWeight: 600 }}>{mt(errorKey(load.error))}</div>
        <PillButton platform={platform} init onPress={load.reload}>{mt('retry')}</PillButton>
      </div>
    )
  }
  if (!load.data) return <div style={{ padding: phone ? 16 : 40, color: TV.dim }}>{mt('loading')}</div>

  const { head, tracks } = load.data
  const isAlbum = kind === 'album'
  const artist = isAlbum ? (head as Album).artist : ''
  const year = isAlbum ? (head as Album).year : undefined
  const count = head.songCount ?? tracks.length
  const total = (isAlbum ? (head as Album).durationSec : undefined) ?? tracks.reduce((n, t) => n + (t.durationSec ?? 0), 0)
  const format = tracks[0] ? formatLabel(tracks[0], lang) : ''
  const meta = [year, mt('songs', { count }), total > 0 ? mt('minutes', { count: Math.round(total / 60) }) : '', format].filter((x) => x !== '' && x !== undefined).join(' · ')
  const current = queue.current
  const isCurrent = (t: Track) => current?.id === t.id && current.sourceId === t.sourceId
  const playingHere = current ? tracks.find(isCurrent) ?? null : null
  const albumHead: Album | null = isAlbum ? (head as Album) : null
  const albumOn = albumHead ? isFavoriteAlbum(albumHead) : false

  const remember = () => rememberPlayed({ kind, id, sourceId, title: head.title, subtitle: isAlbum ? artist : mt('songs', { count }), coverId: head.coverId })
  const playFrom = (index: number) => { if (tracks.length === 0) return; musicPlayer.play(tracks, index, head.title); remember() }
  const playShuffled = () => { if (tracks.length === 0) return; musicPlayer.play(shuffledCopy(tracks), 0, head.title); remember() }
  const enqueueAll = () => { for (const t of tracks) musicPlayer.dispatch({ type: 'enqueue', track: t }) }
  const heartAlbum = () => {
    if (!albumHead) return
    void toggleFavoriteAlbum(albumHead).then((on) => showMusicToast(mt(on ? 'savedToFavorites' : 'removedFromFavorites')))
  }
  /*
    LÄGG I SPELLISTA (Jerry 2026-12-17: "kan ej skapa playlists"). Egna listor
    och "Ny spellista", som får albumets eller låtens namn — inget tangentbord
    behövs, så det fungerar lika på TV.
  */
  // Öppnas efter att den första menyn stängts (menyn stänger sig själv efter valet, i samma tryck).
  const pickPlaylist = (songs: Track[], name: string, element: HTMLElement | null) => { setTimeout(() => showPlaylistMenu(songs, name, element), 0) }
  const showPlaylistMenu = (songs: Track[], name: string, element: HTMLElement | null) => setMenu({ title: mt('addToPlaylist'), element, actions: playlistPickerActions(songs, name, mt, local ? id : undefined, (s, n) => { setTimeout(() => newPlaylist.ask(s, n), 0) }) })
  const openMenu = (t: Track, element: HTMLElement | null) => setMenu({
    title: t.title,
    element,
    actions: [
      // TV: hjärtat bor i hållmenyn, raden har inga ikoner (Jerry 2026-12-18).
      ...(tv ? [{ key: 'fav', label: isFavoriteTrack(t) ? mt('favRemove') : mt('favAdd'), run: () => { void toggleFavoriteTrack(t) } }] : []),
      { key: 'next', label: mt('playNext'), run: () => musicPlayer.dispatch({ type: 'playNext', track: t }) },
      queueMenuItem(t, mt),
      { key: 'radio', label: mt('startRadio'), run: () => radioOn(t) },
      { key: 'playlist', label: mt('addToPlaylist'), run: () => pickPlaylist([t], t.title, element) },
    ],
  })
  const collection: OfflineCollection = { kind, id, sourceId, title: head.title, ...(artist ? { artist } : {}), ...(head.coverId ? { coverId: head.coverId } : {}) }
  const openMore = () => {
    const state = collectionState(collection, tracks.length)
    setMenu({
      title: head.title,
      element: moreRef.current,
      actions: [
        { key: 'queue', label: mt('addToQueue'), run: enqueueAll },
        ...(tracks.length > 0 ? [{ key: 'radio', label: mt('startRadio'), run: () => radioOn(tracks[0]!) }] : []),
        ...(tracks.length > 0 ? [{ key: 'playlist', label: mt('addToPlaylist'), run: () => pickPlaylist(tracks, head.title, moreRef.current) }] : []),
        ...(tracks.length > 0 && state.done >= tracks.length ? [{ key: 'rm-dl', label: mt('removeDownload'), run: () => { void removeCollection(collection) } }] : []),
        ...(local ? [{ key: 'rn-pl', label: mt('renamePlaylist'), run: () => setRenaming(head.title) }] : []),
        ...(local ? [{ key: 'rm-pl', label: mt('removePlaylist'), run: () => setRemoving(true) }] : []),
      ],
    })
  }


  const coverSize = phone ? 236 : tv ? 340 : 232
  const coverSource = ('coverSourceId' in head ? head.coverSourceId : undefined) ?? head.sourceId
  const GlassMenu = getTvGlassMenu()
  const roundSize = phone ? 44 : tv ? 64 : 40

  const round = (testId: string, label: string, onPress: () => void, child: ReactNode, active = false, ref?: (el: HTMLDivElement | null) => void, extra?: Record<string, string>) => (
    <div ref={ref} {...station(onPress, undefined, { 'data-testid': testId, 'aria-label': label, ...(active ? { 'aria-pressed': 'true' } : {}), ...extra })}
      style={{ width: roundSize, height: roundSize, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, background: active ? TV.accMix(25) : TV.s10, color: active ? TV.acc : TV.text, border: `1px solid ${TV.lineCard}` }}>
      {child}
    </div>
  )
  const iconSize = phone ? 20 : tv ? 26 : 18
  const shuffleIcon = <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 3.8C14.3 15 15.5 16 17.5 16H21M3 16h3.5c1.2 0 2.1-.4 2.9-1.1M14.6 8.1c.8-.7 1.7-1.1 2.9-1.1H21M18 4l3 3-3 3M18 13l3 3-3 3" /></svg>
  const dotsIcon = <Icons.Dots />

  const findField = (
    <div style={{ position: 'relative', flex: phone ? '1 1 100%' : '0 1 380px', minWidth: phone ? 0 : 240, marginLeft: phone ? 0 : 'auto' }}>
      <input
        data-testid="music-album-find"
        data-f=""
        {...findGate}
        type="search"
        value={find}
        placeholder={isAlbum ? mt('findInAlbum') : mt('findInPlaylist')}
        onChange={(e) => setFind(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', height: tvSize(platform, 40, 40, 56), borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: tv ? '0 56px 0 24px' : '0 44px 0 18px', fontSize: tvSize(platform, 15, 14, 21), fontFamily: 'inherit' }}
      />
      {find ? (
        <div {...station(() => setFind(''), undefined, { 'data-testid': 'music-album-find-clear', 'aria-label': mt('clear') })}
          style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', width: 34, height: 34, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: TV.muted, fontSize: 20 }}>×</div>
      ) : null}
    </div>
  )

  // Spela blir Pausa när albumet spelar, på alla enheter (Jerry 2026-12-19); pausat fortsätter samma låt.
  const pauseHere = !!playingHere && isPlaying
  const playPill = (
    <div {...station(() => (playingHere ? musicPlayer.toggle() : playFrom(0)), undefined, { 'data-testid': 'music-play-all', 'data-init': '', 'aria-label': pauseHere ? mt('pause') : mt('play') })}
      style={phone
        ? { flex: 1, minWidth: 0, height: 52, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 10, fontSize: 16, fontWeight: 700, cursor: 'pointer' }
        : { height: tv ? 64 : 40, padding: tv ? '0 34px' : '0 18px', borderRadius: 999, background: '#fff', color: '#000', display: 'inline-flex', alignItems: 'center', gap: tv ? 10 : 8, fontSize: tv ? 23 : 14, fontWeight: tv ? 700 : 600, cursor: 'pointer', boxShadow: `0 12px 32px ${TV.accMix(45)}`, flexShrink: 0 }}>
      {pauseHere ? <Icons.Pause size={phone ? 20 : tv ? 22 : 16} /> : <Icons.Play size={phone ? 20 : tv ? 22 : 16} />}{pauseHere ? mt('pause') : mt('play')}
    </div>
  )
  const heart = albumHead ? round('music-album-heart', mt('favorite'), heartAlbum, <HeartIcon on={albumOn} size={iconSize} />, albumOn) : null
  const download = tracks.length > 0 ? <DownloadButton tracks={tracks} collection={collection} platform={platform} /> : null
  // TV: ▸ från radens sista knapp går till sökfältet. Utan det valde fokusmotorn textkortet snett nedanför,
  // och sidan rullade ner för att visa det (Jerry 2026-12-18: "hoppar det ner").
  const fullscreenShown = !!(current && openFullscreen)
  const more = round('music-album-more', mt('more'), openMore, dotsIcon, false, (el) => { moreRef.current = el })
  // Helskärm som egen knapp i raden (Jerry 2026-12-16: "open in fullscreen måste vara mer tillgänglig").
  // Syns så fort något spelar, också från ett annat album, och öppnar Spelas nu som vanligt — inte i textläget
  // (Jerry 2026-12-18: "ingen helskärmsknapp som tar en till coverflow").
  const fullscreen = fullscreenShown && openFullscreen ? round('music-album-fullscreen', mt('openFullscreen'), openFullscreen,
    <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>) : null

  const trackList = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: tvSize(platform, PHONE_ROW_GAP, 8, 10), flex: 1, minWidth: 0 }}>
      {shown.length === 0 ? <div style={{ color: TV.dim, fontSize: tvSize(platform, 15, 14, 21), padding: 8 }}>{mt('noResults')}</div> : null}
      {shown.map(({ t, i }) => {
        const playing = isCurrent(t)
        const fav = isFavoriteTrack(t)
        const lastShown = tv && i === shown[shown.length - 1]?.i
        return (
          <div
            key={`${t.sourceId}:${t.id}:${i}`}
            {...station(() => playFrom(i), (el) => openMenu(t, el), { 'data-testid': `music-track-${i}`, ...(lastShown ? { 'data-f-down': PLAYER_TOGGLE } : {}) })}
            style={phone
              // Telefonen: en glasplatta per låt (phone-row.ts), inte linjerade rader.
              ? { display: 'flex', alignItems: 'center', gap: 10, minHeight: 52, boxSizing: 'border-box', padding: '4px 8px', cursor: 'pointer', ...PHONE_ROW_GLASS }
              // Utanför telefonen: en grå rad per låt med luft emellan (Jerry 2026-12-13).
              // TV: inga ikoner i raden, samma storlek som Songs (Jerry 2026-12-18: "konsekvent där dessa rader finns").
              : { display: 'grid', gridTemplateColumns: tv ? `56px ${isAlbum ? '' : '72px '}minmax(0, 1fr) 92px` : `36px ${isAlbum ? '' : '40px '}minmax(0, 1fr) 40px 40px 56px 40px`, alignItems: 'center', columnGap: tv ? 14 : 10, padding: tv ? '10px 14px' : '6px 12px', minHeight: tv ? 76 : 52, boxSizing: 'border-box', borderRadius: tv ? 16 : 10, cursor: 'pointer', background: playing ? TV.s12 : TV.s06, border: `1px solid ${TV.line}` }}
          >
            <div style={{ width: phone ? 26 : undefined, textAlign: 'center', color: TV.dim, fontSize: tvSize(platform, 14, 13, 24), flexShrink: 0 }}>
              {playing ? <Equalizer playing={isPlaying} /> : (t.track ?? i + 1)}
            </div>
            {isAlbum ? null : phone
              ? <PhoneCoverColumn testId={`music-track-${i}-length`} length={formatDuration(t.durationSec)} mark={<QueuedMark t={t} platform={platform} />} cover={<Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={40} radius={8} />} />
              : <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tv ? 72 : 40} radius={8} />}
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: tvSize(platform, 15, 14, 30), fontWeight: 600, color: playing ? TV.acc : TV.text, overflowWrap: 'anywhere', lineHeight: 1.25 }}>{t.title}</div>
              {phone && isAlbum ? null : <div style={{ fontSize: tvSize(platform, 13, 12, 24), color: TV.dim }}>{t.artist}</div>}
            </div>
            {/* Hjärtat finns på varje rad också på telefonen (Jerry 2026-12-16; ritningen hade det inte, och då gick en låt bara att hjärta från Spelas nu). */}
            {tv ? null : <div {...rowStop(() => { void toggleFavoriteTrack(t) })} data-testid={`music-track-heart-${i}`} aria-label={mt('favorite')} aria-pressed={fav ? 'true' : 'false'}
              style={{ width: tvSize(platform, 40, 40, 44), height: tvSize(platform, 44, 40, 44), borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: fav ? TV.acc : 'rgba(255,255,255,0.3)', flexShrink: 0, cursor: 'pointer', justifySelf: 'center' }}>
              <HeartIcon on={fav} size={tvSize(platform, 20, 18, 24)} />
            </div>}
            {/* Synlig "Lägg i spellista" på varje rad (Jerry 2026-12-17: "man ska inte behöva leta"). */}
            {tv ? null : <div {...rowStop((el) => pickPlaylist([t], t.title, el))} data-testid={`music-track-playlist-${i}`} aria-label={mt('addToPlaylist')} title={mt('addToPlaylist')}
              style={{ width: tvSize(platform, 40, 40, 44), height: tvSize(platform, 44, 40, 44), borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: 'rgba(255,255,255,0.45)', flexShrink: 0, cursor: 'pointer', justifySelf: 'center' }}>
              <PlaylistAddIcon size={tvSize(platform, 20, 18, 24)} />
            </div>}
            {/* Telefonens spellistrader har längden under omslaget (phone-row.tsx). */}
            {phone && !isAlbum ? null : <div style={{ display: 'inline-flex', alignItems: 'center', justifyContent: 'flex-end', gap: tvSize(platform, 6, 6, 10), fontSize: tvSize(platform, 13, 13, 24), color: TV.dim, fontVariantNumeric: 'tabular-nums', flexShrink: 0, textAlign: 'right' }}><QueuedMark t={t} platform={platform} />{formatDuration(t.durationSec)}</div>}
            {tv ? null : <div {...rowStop((el) => openMenu(t, el))} data-testid={`music-track-dots-${i}`} aria-label={mt('more')}
              style={{ width: tvSize(platform, 44, 40, 44), height: tvSize(platform, 44, 40, 44), borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: TV.muted, flexShrink: 0, cursor: 'pointer', justifySelf: 'center' }}>
              <Icons.Dots />
            </div>}
          </div>
        )
      })}
    </div>
  )

  return (
    // Skrivbordet: sidan börjar under den svävande Tillbaka-knappen (24 + 44 px), så den aldrig ligger på omslaget.
    <div data-testid="music-album-page" style={{ padding: phone ? '12px 16px 24px' : pagePad(platform, fill), ...(platform === 'desktop' && !framed ? { paddingTop: 84 } : null), display: 'flex', flexDirection: 'column', gap: phone ? 16 : tv ? 28 : 20, position: 'relative' }}>
      <CoverBackdrop sourceId={coverSource} coverId={head.coverId} platform={platform} />
      {phone ? (
        // Telefonen (ritningen "Album – mobil"): omslaget i fullbredd upptill som tonar ner i sidan, titeln centrerad, en rad med Blanda, stor Spela/Pausa och Ladda ner.
        <>
          <div data-testid="music-album-hero" style={{ position: 'relative', margin: '-12px -16px 0', height: 330, flexShrink: 0 }}>
            <div style={{ position: 'absolute', inset: 0, WebkitMaskImage: 'linear-gradient(180deg, #000 55%, transparent 100%)', maskImage: 'linear-gradient(180deg, #000 55%, transparent 100%)' }}>
              <Cover sourceId={coverSource} coverId={head.coverId} title={head.title} size={430} radius={0} style={{ width: '100%', height: '100%' }} />
            </div>
            <div style={{ position: 'absolute', top: 12, right: 12, display: 'flex', gap: 8 }}>{heart}{more}{fullscreen}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 4, textAlign: 'center', marginTop: -52, position: 'relative' }}>
            <h1 style={{ margin: 0, fontSize: 30, fontWeight: 800, letterSpacing: '-0.02em', lineHeight: 1.08, overflowWrap: 'anywhere', textWrap: 'balance' as never }}>{head.title}</h1>
            {artist ? <div style={{ fontSize: 15, color: TV.muted }}>{artist}</div> : null}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            {round('music-shuffle', mt('shuffle'), playShuffled, shuffleIcon)}
            {playPill}
            {download}
          </div>
          <div data-testid="music-album-meta" style={{ fontSize: 13, color: TV.muted }}>{meta}</div>
        </>
      ) : (
        <>
          <div style={{ display: 'flex', flexDirection: phone ? 'column' : 'row', alignItems: phone ? 'center' : 'flex-end', gap: phone ? 14 : tv ? 40 : 28, textAlign: phone ? 'center' : 'left' }}>
            <Cover sourceId={coverSource} coverId={head.coverId} title={head.title} size={coverSize} radius={phone ? 14 : 18} style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' }} />
            <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? 6 : 12, minWidth: 0, alignItems: phone ? 'center' : 'flex-start' }}>
              <div style={{ fontSize: tvSize(platform, 11, 11, 19), fontWeight: 700, letterSpacing: '0.14em', color: TV.dim }}>{(isAlbum ? mt('album') : mt('playlist')).toUpperCase()}</div>
              <h1 style={{ margin: 0, fontSize: phone ? 30 : tv ? 72 : 40, fontWeight: 800, letterSpacing: platform === 'desktop' ? '-0.02em' : '-0.03em', lineHeight: 1.02, overflowWrap: 'anywhere', textWrap: 'balance' as never }}>{head.title}</h1>
              <div data-testid="music-album-meta" style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', justifyContent: phone ? 'center' : 'flex-start', fontSize: tvSize(platform, 14, 13, 23), color: TV.muted }}>
                {artist ? (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8, color: TV.text, fontWeight: 600 }}>
                    <Cover sourceId={coverSource} coverId={head.coverId} title={artist} size={phone ? 22 : tv ? 32 : 22} radius={999} />
                    {artist}
                  </span>
                ) : null}
                <span>{meta}</span>
              </div>
            </div>
          </div>
        <div ref={rowRef} style={{ display: 'flex', alignItems: 'center', gap: tv ? 14 : 12, flexWrap: 'wrap' }}>
          {playPill}
          {round('music-shuffle', mt('shuffle'), playShuffled, shuffleIcon)}
          {heart}
          {download}
          {more}{fullscreen}
          {findField}
          </div>
        </>
      )}
      {phone ? findField : null}
      {removing ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: phone ? 'center' : 'flex-start' }}>
          <div style={{ fontSize: tvSize(platform, 16, 14, 23), fontWeight: 600 }}>{mt('removePlaylistConfirm', { name: head.title })}</div>
          <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted }}>{mt('removePlaylistBody')}</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PillButton platform={platform} testId="music-playlist-remove-confirm" accent onPress={() => { removeLocalPlaylist(id); onClose?.() }}>{mt('remove')}</PillButton>
            <PillButton platform={platform} testId="music-playlist-remove-cancel" onPress={() => setRemoving(false)}>{mt('cancel')}</PillButton>
          </div>
        </div>
      ) : renaming !== null ? (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center', justifyContent: phone ? 'center' : 'flex-start' }}>
          <input data-testid="music-playlist-rename-field" data-f="" data-init="" autoFocus={!tv} {...nameGate} aria-label={mt('playlistName')} value={renaming}
            onChange={(e) => setRenaming(e.target.value)}
            onKeyDown={(e) => { nameGate.onKeyDown?.(e); if (!tv && e.key === 'Enter') { if (renameLocalPlaylist(id, renaming)) setRenaming(null) } else if (!tv && e.key === 'Escape') setRenaming(null) }}
            style={{ width: tv ? 520 : 320, maxWidth: '100%', height: tvSize(platform, 44, 40, 64), boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: '0 18px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit', outline: 'none' }} />
          <PillButton platform={platform} testId="music-playlist-rename-save" accent onPress={() => { if (renameLocalPlaylist(id, renaming)) setRenaming(null) }}>{mt('save')}</PillButton>
          <PillButton platform={platform} testId="music-playlist-rename-cancel" onPress={() => setRenaming(null)}>{mt('cancel')}</PillButton>
        </div>
      ) : null /* Byt namn och Ta bort ligger i ⋯-menyn (Jerry 2026-12-18: "så blir det renare"). */}
      {local ? <PlaylistAddSongs playlistId={id} platform={platform} /> : null}
      {radioEmpty ? <div role="status" style={{ fontSize: tvSize(platform, 14, 14, 21), color: TV.muted }}>{mt('radioEmpty')}</div> : null}

      {!phone && playingHere && openLyrics ? (
        <div style={{ display: 'flex', alignItems: tv ? 'flex-start' : 'stretch', gap: tv ? 32 : 28 }}>
          {trackList}
          {tv ? (
            // TV: som skrivbordet — kolumnen är lika hög som låtlistan och kortet fyller den (Jerry 2026-12-16: "lyrics expanderar inte neråt").
            <div style={{ width: 480, flexShrink: 0, alignSelf: 'stretch' }}>
              <div style={{ position: 'sticky', top: 24, height: 'min(100%, 820px)', minHeight: 320 }}>
                <LyricsCard track={playingHere} platform={platform} onOpen={openLyrics} fill />
              </div>
            </div>
          ) : (
            // Skrivbordet: kolumnen är lika hög som låtlistan; kortet följer med
            // när man rullar och blir aldrig högre än fönstret (minus minispelaren).
            <div style={{ width: 360, flexShrink: 0 }}>
              <div style={{ position: 'sticky', top: 24, height: 'min(100%, calc(100vh - 168px))', minHeight: 260 }}>
                <LyricsCard track={playingHere} platform={platform} onOpen={openLyrics} fill />
              </div>
            </div>
          )}
        </div>
      ) : trackList}

      {newPlaylist.node}
      {menu && !tv && menu.element ? (
        // Skrivbord och telefon: musikens glasmeny vid knappen (se glass-menu.tsx).
        <MusicGlassMenu title={menu.title} element={menu.element} actions={menu.actions} onClose={() => setMenu(null)} pushLayer={pushLayer} />
      ) : menu && phone ? (
        <MobileSheet title={menu.title} items={menu.actions} onClose={() => setMenu(null)} pushLayer={pushLayer} cancelLabel={mt('cancel')} testId="music-track-sheet" />
      ) : menu && GlassMenu && menu.element ? (
        <GlassMenu target={{ title: menu.title, element: menu.element, actions: menu.actions } satisfies TvGlassMenuTarget} onClose={() => setMenu(null)} />
      ) : null}
    </div>
  )
}

/** Ladda ner samlingen (Plus): storleken, förlopp medan den laddas, sedan "Nedladdat". */
function DownloadButton({ tracks, collection, platform }: { tracks: Track[]; collection: OfflineCollection; platform: Platform }) {
  const { mt, lang } = useMusicText()
  useMusicOffline()
  const unlocked = useMusicFeature('musicOffline')
  const [note, setNote] = useState<MusicStringKey | null>(null)
  const state = collectionState(collection, tracks.length)
  // Musik som redan ligger på enheten har inget att ladda ner.
  const kinds = new Map(listSources().map((s) => [s.id, s.kind]))
  if (kinds.get(collection.sourceId) === 'local' || tracks.every((t) => kinds.get(t.sourceId) === 'local')) return null
  const tv = platform === 'tv'
  const bytes = tracks.reduce((n, t) => n + (t.sizeBytes ?? 0), 0)
  const size = sizeLabel(bytes, lang)
  const arrow = <svg width={tv ? 22 : 18} height={tv ? 22 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M12 4v11M7 10.5l5 5 5-5M5 19.5h14" /></svg>
  const tick = <svg width={tv ? 22 : 18} height={tv ? 22 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5" /></svg>
  const pill = (testId: string, onPress: () => void, children: ReactNode, done = false) => (
    <div {...station(onPress, undefined, { 'data-testid': testId, 'aria-label': mt('download') })}
      style={{ minHeight: platform === 'phone' ? 44 : tv ? 64 : 40, padding: tv ? '0 24px' : '0 18px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: tvSize(platform, 14, 14, 21), fontWeight: 600,
        background: done ? TV.accMix(25) : TV.s10, color: done ? MUSIC_ACC_TEXT : TV.text, border: `1px solid ${TV.lineCard}`, flexShrink: 0 }}>
      {children}
    </div>
  )
  const noteEl = note ? <div role="status" style={{ flexBasis: '100%', fontSize: tvSize(platform, 14, 14, 21), color: TV.muted }}>{mt(note)}</div> : null
  if (!unlocked) {
    return <>{pill('music-download', () => setNote('offlinePlus'), <>{arrow}{size || mt('download')} · Plus</>)}{noteEl}</>
  }
  if (state.done >= tracks.length) {
    return pill('music-download-done', () => {}, <>{tick}{mt('downloadedDone')}</>, true)
  }
  const start = () => {
    setNote(null)
    void downloadCollection(tracks, collection).then((r) => { if (r.error) setNote(r.error === 'disk_full' ? 'offlineDiskFull' : 'offlineError') })
  }
  const label = state.active > 0 ? mt('downloadingOf', { done: state.done, total: tracks.length }) : (size || mt('download'))
  return <>{pill('music-download', start, <>{arrow}{label}</>)}{noteEl}</>
}
