import type { Album } from '../../model'
import { useMusicText } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadAlbums } from '../../library/catalog'
import { tvSize } from '../cover'
import { NoSourcesCard, PillButton, SquareCard } from '../music-home'
import { CardGrid, MissingNote } from './playlists-page'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'
import { usePaged } from './use-paged'

const byTitle = (a: Album, b: Album) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/** Alla album A–Ö, en sida i taget. */
export function AlbumsSection({ platform, openAlbum, openSources }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadAlbums, byTitle)
  if (sources.length === 0) return <SectionPage id="albums" title={mt('navAlbums')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  return (
    <SectionPage id="albums" title={mt('navAlbums')} platform={platform}>
      {list.missing.length ? <MissingNote labels={list.missing} platform={platform} /> : null}
      {list.loading && list.items.length === 0 ? <EmptyNote testId="music-albums-loading" text={mt('loading')} platform={platform} /> : null}
      <CardGrid platform={platform}>
        {list.items.map((a, i) => (
          <SquareCard key={`${a.sourceId}:${a.id}`} testId={`music-album-${a.id}`} init={i === 0} sourceId={a.sourceId} coverId={a.coverId} title={a.title}
            sub={[a.artist, a.year].filter(Boolean).join(' · ')} size={tvSize(platform, 150, 200, 220)} onPress={() => openAlbum(a)} />
        ))}
      </CardGrid>
      {list.more ? <PillButton testId="music-albums-more" onPress={list.loadMore} style={{ alignSelf: 'center' }}>{list.loading ? mt('loading') : mt('loadMore')}</PillButton> : null}
    </SectionPage>
  )
}
