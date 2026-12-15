import { useEffect, useMemo, useState } from 'react'
import { TV } from '../../../../_shared/tv-kit/tv-ui'
import type { Album } from '../../model'
import { useMusicText, type MusicStringKey } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadAlbums } from '../../library/catalog'
import { tvSize } from '../cover'
import { NoSourcesCard, PillButton, SquareCard } from '../music-home'
import { ChipButton, checked, useChoiceMenu } from '../v2-parts'
import { CardGrid, MissingNote } from './playlists-page'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'
import { usePaged } from './use-paged'

const text = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })
const byTitle = (a: Album, b: Album) => text(a.title, b.title)

export type AlbumSort = 'title' | 'artist' | 'newest' | 'oldest' | 'longest'
export const ALBUM_SORTS: AlbumSort[] = ['title', 'artist', 'newest', 'oldest', 'longest']
const SORT_LABEL: Record<AlbumSort, MusicStringKey> = { title: 'sortTitle', artist: 'sortArtist', newest: 'sortNewest', oldest: 'sortOldest', longest: 'sortLongest' }

/** Album utan uppgiften (år, längd) hamnar sist, i titelordning. */
const missingLast = (a: number | undefined, b: number | undefined, dir: 1 | -1): number | null => {
  if (a === undefined && b === undefined) return null
  if (a === undefined) return 1
  if (b === undefined) return -1
  return a === b ? null : (a - b) * dir
}

export function sortAlbums(list: Album[], sort: AlbumSort): Album[] {
  if (sort === 'title') return list
  const cmp = (a: Album, b: Album): number => {
    if (sort === 'artist') return text(a.artist, b.artist) || (a.year ?? 0) - (b.year ?? 0) || byTitle(a, b)
    if (sort === 'newest') return missingLast(a.year, b.year, -1) ?? byTitle(a, b)
    if (sort === 'oldest') return missingLast(a.year, b.year, 1) ?? byTitle(a, b)
    return missingLast(a.durationSec, b.durationSec, -1) ?? byTitle(a, b)
  }
  return [...list].sort(cmp)
}

export function filterAlbums(list: Album[], query: string): Album[] {
  const q = query.trim().toLowerCase()
  if (!q) return list
  return list.filter((a) => a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q) || String(a.year ?? '').includes(q) || (a.genre ?? '').toLowerCase().includes(q))
}

/** Så många album hämtas som mest när hela biblioteket behövs (sortering, filter). */
const ALL_MAX = 3000

/**
 * Alla album, en sida i taget. Sorteringen (titel, artist, år, längd) och
 * filtret (Jerry 2026-12-15) gäller hela biblioteket: väljs något annat än
 * A–Ö, eller skrivs ett filter, hämtas resten av sidorna i bakgrunden.
 */
export function AlbumsSection({ platform, openAlbum, openSources, pushLayer }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadAlbums, byTitle)
  const [sort, setSort] = useState<AlbumSort>('title')
  const [query, setQuery] = useState('')
  const menu = useChoiceMenu(platform, pushLayer)
  const needAll = sort !== 'title' || query.trim() !== ''
  const { more, loading, loadMore } = list
  const count = list.items.length
  useEffect(() => {
    if (needAll && more && !loading && count < ALL_MAX) loadMore()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needAll, more, loading, count])
  const shown = useMemo(() => sortAlbums(filterAlbums(list.items, query), sort), [list.items, query, sort])
  if (sources.length === 0) return <SectionPage id="albums" title={mt('navAlbums')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const actions = (
    <>
      {tv ? null : (
        <input
          data-testid="music-albums-filter"
          data-f=""
          type="search"
          value={query}
          placeholder={mt('filterAlbums')}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: phone ? '1 1 100%' : '0 1 320px', minWidth: phone ? 0 : 220, height: phone ? 44 : 40, boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: phone ? '0 20px' : '0 18px', fontSize: phone ? 15 : 14, fontFamily: 'inherit', marginLeft: phone ? 0 : 'auto' }}
        />
      )}
      <ChipButton platform={platform} grow={false} testId="music-albums-sort" label={`${mt('sortBy')}: ${mt(SORT_LABEL[sort])}`}
        onPress={(el) => menu.open(mt('sortBy'), el, ALBUM_SORTS.map((s) => ({ key: s, label: checked(mt(SORT_LABEL[s]), s === sort), run: () => setSort(s) })))} />
    </>
  )
  return (
    <SectionPage id="albums" title={mt('navAlbums')} platform={platform} actions={actions}>
      {list.missing.length ? <MissingNote labels={list.missing} platform={platform} /> : null}
      {list.loading && list.items.length === 0 ? <EmptyNote testId="music-albums-loading" text={mt('loading')} platform={platform} /> : null}
      {!list.loading && list.items.length > 0 && shown.length === 0 ? <EmptyNote testId="music-albums-none" text={mt('noResults')} platform={platform} /> : null}
      <CardGrid platform={platform}>
        {shown.map((a, i) => (
          <SquareCard key={`${a.sourceId}:${a.id}`} testId={`music-album-${a.id}`} init={i === 0} sourceId={a.sourceId} coverId={a.coverId} title={a.title}
            sub={[a.artist, a.year].filter(Boolean).join(' · ')} size={tvSize(platform, 150, 200, 220)} onPress={() => openAlbum(a)} />
        ))}
      </CardGrid>
      {list.more ? <PillButton platform={platform} testId="music-albums-more" onPress={list.loadMore} style={{ alignSelf: 'center' }}>{list.loading ? mt('loading') : mt('loadMore')}</PillButton> : null}
      {menu.node}
    </SectionPage>
  )
}
