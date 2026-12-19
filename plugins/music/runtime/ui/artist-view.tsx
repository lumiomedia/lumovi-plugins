import type { Album } from '../model'
import { useMusicText } from '../music-strings'
import { loadArtist, type ArtistEntry } from '../library/catalog'
import { musicPlayer, usePlayerField } from '../player/engine'
import { Icons } from '../../../_shared/tv-kit/tv-ui'
import { tvSize, type Platform } from './cover'
import { PillButton, Section, SquareCard } from './music-home'
import { useAsync } from './use-async'
import { CardGrid } from './sections/playlists-page'
import { EmptyNote, SectionPage } from './sections/section-shell'
import { TrackList } from './sections/songs-page'

/** Artistsidan: namn, Spela (topplåtarna), topplåtar och album. */
export function ArtistView({ entry, platform, openAlbum, openFullscreen }: { entry: ArtistEntry; platform: Platform; openAlbum(a: Album): void; openFullscreen?: () => void }) {
  const { mt } = useMusicText()
  const key = entry.refs.map((r) => `${r.sourceId}:${r.id}`).join('|')
  const data = useAsync(() => loadArtist(entry), [key])
  const top = data.data?.top ?? []
  const albums = data.data?.albums ?? []
  const phone = platform === 'phone'
  const playing = usePlayerField((p) => p.queue.current !== null)
  // Spela blir Pausa medan topplåtarna spelar (Jerry 2026-12-19); pausat fortsätter samma låt.
  const currentKey = usePlayerField((p) => (p.queue.current ? `${p.queue.current.sourceId}:${p.queue.current.id}` : ''))
  const isPlaying = usePlayerField((p) => p.playing)
  const fromTop = currentKey !== '' && top.some((t) => `${t.sourceId}:${t.id}` === currentKey)
  const pauseHere = fromTop && isPlaying
  return (
    <div data-testid="music-artist-view" style={{ display: 'contents' }}>
      <SectionPage id="artist" underBack title={entry.name} platform={platform} sub={entry.albumCount ? (entry.albumCount === 1 ? mt('albumCountOne') : mt('albumCount', { count: entry.albumCount })) : undefined}
        actions={top.length || (playing && openFullscreen) ? (
          <>
            {top.length ? <PillButton platform={platform} accent init testId="music-artist-play" attrs={{ 'aria-label': pauseHere ? mt('pause') : mt('play') }} onPress={() => (fromTop ? musicPlayer.toggle() : musicPlayer.play(top, 0, entry.name))}>{pauseHere ? <Icons.Pause size={tvSize(platform, 20, 16, 20)} /> : <Icons.Play size={tvSize(platform, 20, 16, 20)} />}{pauseHere ? mt('pause') : mt('play')}</PillButton> : null}
            {/* Till spelaren härifrån också (Jerry 2026-12-18: "samma från artist"). */}
            {playing && openFullscreen ? (
              <PillButton platform={platform} testId="music-artist-fullscreen" onPress={openFullscreen}>
                <svg width={tvSize(platform, 18, 16, 20)} height={tvSize(platform, 18, 16, 20)} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" /></svg>
                {mt('openFullscreen')}
              </PillButton>
            ) : null}
          </>
        ) : undefined}>
        {data.loading && !data.data ? <EmptyNote testId="music-artist-loading" text={mt('loading')} platform={platform} /> : null}
        {top.length ? <Section title={mt('topSongs')} phone={phone} tv={platform === 'tv'}><TrackList tracks={top} platform={platform} label={entry.name} testPrefix="music-artist-song" ownArtist={entry.name} /></Section> : null}
        {albums.length ? (
          <Section title={mt('navAlbums')} phone={phone} tv={platform === 'tv'}>
            <CardGrid platform={platform}>
              {albums.map((a) => <SquareCard key={`${a.sourceId}:${a.id}`} testId={`music-album-${a.id}`} sourceId={a.sourceId} coverId={a.coverId} title={a.title} sub={a.year ? String(a.year) : ''} size={tvSize(platform, 150, 200, 220)} onPress={() => openAlbum(a)} />)}
            </CardGrid>
          </Section>
        ) : null}
      </SectionPage>
    </div>
  )
}
