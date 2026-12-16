import { useEffect, useMemo, useState } from 'react'
import type { Album } from '../../model'
import { useMusicText, type MusicStringKey } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadAlbums } from '../../library/catalog'
import { tvSize } from '../cover'
import { NoSourcesCard, PillButton, SquareCard } from '../music-home'
import { checked, useChoiceMenu } from '../v2-parts'
import { ColumnsTab, FilterRow, FilterSearch, FilterTab } from './filter-row'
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

const decadeOf = (year: number | undefined): number | null => (year && year > 0 ? Math.floor(year / 10) * 10 : null)
const genreKey = (g: string | undefined) => (g ?? '').trim().toLowerCase()

export interface AlbumFilter { query?: string; genre?: string | null; decade?: number | null; artist?: string | null }

/** Fritext (titel, artist, år, genre) och de två valen Genre och År (årtionde). */
export function filterAlbums(list: Album[], filter: string | AlbumFilter): Album[] {
  const f: AlbumFilter = typeof filter === 'string' ? { query: filter } : filter
  const q = (f.query ?? '').trim().toLowerCase()
  const genre = f.genre ? genreKey(f.genre) : ''
  const artist = f.artist ? genreKey(f.artist) : ''
  if (!q && !genre && !artist && (f.decade === null || f.decade === undefined)) return list
  return list.filter((a) => {
    if (artist && genreKey(a.artist) !== artist) return false
    if (genre && genreKey(a.genre) !== genre) return false
    if (f.decade !== null && f.decade !== undefined && decadeOf(a.year) !== f.decade) return false
    return !q || a.title.toLowerCase().includes(q) || a.artist.toLowerCase().includes(q) || String(a.year ?? '').includes(q) || (a.genre ?? '').toLowerCase().includes(q)
  })
}

/** Genrerna i listan, vanligast först (högst 40 i menyn). */
export function genresOf(list: Album[]): string[] {
  const count = new Map<string, { name: string; n: number }>()
  for (const a of list) {
    const key = genreKey(a.genre)
    if (!key) continue
    const e = count.get(key)
    if (e) e.n += 1
    else count.set(key, { name: (a.genre ?? '').trim(), n: 1 })
  }
  return [...count.values()].sort((a, b) => b.n - a.n || text(a.name, b.name)).slice(0, 40).map((e) => e.name)
}

/** Artisterna i listan, A–Ö (samma namn med olika skiftläge är en artist). */
export function artistsOf(list: Album[]): string[] {
  const seen = new Map<string, string>()
  for (const a of list) { const key = genreKey(a.artist); if (key && !seen.has(key)) seen.set(key, a.artist.trim()) }
  return [...seen.values()].sort(text)
}

/** Årtiondena i listan, nyast först. */
export function decadesOf(list: Album[]): number[] {
  return [...new Set(list.map((a) => decadeOf(a.year)).filter((d): d is number => d !== null))].sort((a, b) => b - a)
}

/** Så många album hämtas som mest när hela biblioteket behövs (sortering, filter). */
const ALL_MAX = 3000

/**
 * Alla album, en sida i taget. Filterraden följer appens Bläddra (Jerry
 * 2026-12-15): spärrade versaler med en liten pil — Genre, År, Sortera, Per
 * rad — och Återställ till höger. Väljs något annat än A–Ö, eller ett filter,
 * hämtas resten av biblioteket i bakgrunden, så valet gäller alla album.
 */
export function AlbumsSection({ platform, openAlbum, openSources, pushLayer }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadAlbums, byTitle, 'albums')
  const [sort, setSort] = useState<AlbumSort>('title')
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState<string | null>(null)
  const [decade, setDecade] = useState<number | null>(null)
  const [artist, setArtist] = useState<string | null>(null)
  // En öppnad Genre- eller År-meny behöver hela biblioteket för att kunna lista valen.
  const [wantAll, setWantAll] = useState(false)
  const menu = useChoiceMenu(platform, pushLayer)
  const filtered = query.trim() !== '' || genre !== null || decade !== null || artist !== null
  const needAll = wantAll || sort !== 'title' || filtered
  const { more, loading, loadMore } = list
  const count = list.items.length
  useEffect(() => {
    if (needAll && more && !loading && count < ALL_MAX) loadMore()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needAll, more, loading, count])
  const shown = useMemo(() => sortAlbums(filterAlbums(list.items, { query, genre, decade, artist }), sort), [list.items, query, genre, decade, artist, sort])
  if (sources.length === 0) return <SectionPage id="albums" title={mt('navAlbums')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const phone = platform === 'phone'
  const decadeText = (d: number) => mt('decadeLabel', { decade: d })
  const active = filtered || sort !== 'title'
  const reset = () => { setQuery(''); setGenre(null); setDecade(null); setArtist(null); setSort('title') }
  // Underraden syns bara när något är valt: annars står rubriken ensam, tätt över filterraden.
  const sub = active ? [filtered ? mt('albumsShowing', { count: shown.length }) : mt('albumsShowingAll'), artist, genre, decade !== null ? decadeText(decade) : null, mt(SORT_LABEL[sort])].filter(Boolean).join(' · ') : undefined

  const openGenre = (el: HTMLElement | null) => {
    setWantAll(true)
    menu.open(mt('filterGenre'), el, [
      { key: 'all', label: checked(mt('filterAll'), genre === null), run: () => setGenre(null) },
      ...genresOf(list.items).map((g) => ({ key: `g:${g}`, label: checked(g, genreKey(g) === genreKey(genre ?? undefined)), run: () => setGenre(g) })),
    ])
  }
  const openArtist = (el: HTMLElement | null) => {
    setWantAll(true)
    menu.open(mt('filterArtist'), el, [
      { key: 'all', label: checked(mt('filterAll'), artist === null), run: () => setArtist(null) },
      ...artistsOf(list.items).map((a) => ({ key: `a:${a}`, label: checked(a, genreKey(a) === genreKey(artist ?? undefined)), run: () => setArtist(a) })),
    ])
  }
  const openDecade = (el: HTMLElement | null) => {
    setWantAll(true)
    menu.open(mt('filterYear'), el, [
      { key: 'all', label: checked(mt('filterAll'), decade === null), run: () => setDecade(null) },
      ...decadesOf(list.items).map((d) => ({ key: `d:${d}`, label: checked(decadeText(d), d === decade), run: () => setDecade(d) })),
    ])
  }
  const openSort = (el: HTMLElement | null) => menu.open(mt('sortBy'), el, ALBUM_SORTS.map((s) => ({ key: s, label: checked(mt(SORT_LABEL[s]), s === sort), run: () => setSort(s) })))

  const search = <FilterSearch platform={platform} testId="music-albums-filter" value={query} onChange={setQuery} placeholder={mt('filterAlbums')} />
  return (
    <SectionPage id="albums" title={mt('navAlbums')} sub={sub} platform={platform} actions={phone ? search : undefined}>
      <FilterRow platform={platform} testId="music-albums-filters" onReset={active ? reset : undefined} resetTestId="music-albums-reset" search={search}>
        <FilterTab platform={platform} testId="music-albums-artist" label={mt('filterArtist')} value={artist} onPress={openArtist} />
        <FilterTab platform={platform} testId="music-albums-genre" label={mt('filterGenre')} value={genre} onPress={openGenre} />
        <FilterTab platform={platform} testId="music-albums-year" label={mt('filterYear')} value={decade !== null ? decadeText(decade) : null} onPress={openDecade} />
        <FilterTab platform={platform} testId="music-albums-sort" label={mt('sortBy')} value={sort === 'title' ? null : mt(SORT_LABEL[sort])} onPress={openSort} />
        <ColumnsTab platform={platform} grid="albums" testId="music-albums-columns" menu={menu} />
      </FilterRow>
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
