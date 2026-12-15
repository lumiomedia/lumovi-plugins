import type { Album } from '../model'
import { useMusicText } from '../music-strings'
import { loadArtist, type ArtistEntry } from '../library/catalog'
import { musicPlayer } from '../player/engine'
import { Icons } from '../../../_shared/tv-kit/tv-ui'
import { tvSize, type Platform } from './cover'
import { PillButton, Section, SquareCard } from './music-home'
import { useAsync } from './use-async'
import { CardGrid } from './sections/playlists-page'
import { EmptyNote, SectionPage } from './sections/section-shell'
import { TrackList } from './sections/songs-page'

/** Artistsidan: namn, Spela (topplåtarna), topplåtar och album. */
export function ArtistView({ entry, platform, openAlbum }: { entry: ArtistEntry; platform: Platform; openAlbum(a: Album): void }) {
  const { mt } = useMusicText()
  const key = entry.refs.map((r) => `${r.sourceId}:${r.id}`).join('|')
  const data = useAsync(() => loadArtist(entry), [key])
  const top = data.data?.top ?? []
  const albums = data.data?.albums ?? []
  const phone = platform === 'phone'
  return (
    <div data-testid="music-artist-view" style={{ display: 'contents' }}>
      <SectionPage id="artist" underBack title={entry.name} platform={platform} sub={entry.albumCount ? (entry.albumCount === 1 ? mt('albumCountOne') : mt('albumCount', { count: entry.albumCount })) : undefined}
        actions={top.length ? <PillButton platform={platform} accent init testId="music-artist-play" onPress={() => musicPlayer.play(top, 0, entry.name)}><Icons.Play size={tvSize(platform, 20, 16, 20)} />{mt('play')}</PillButton> : undefined}>
        {data.loading && !data.data ? <EmptyNote testId="music-artist-loading" text={mt('loading')} platform={platform} /> : null}
        {top.length ? <Section title={mt('topSongs')} phone={phone} tv={platform === 'tv'}><TrackList tracks={top} platform={platform} label={entry.name} testPrefix="music-artist-song" /></Section> : null}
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
