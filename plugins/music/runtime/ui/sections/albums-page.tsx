import { useEffect, useMemo, useRef, useState } from 'react'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import type { Album } from '../../model'
import { useMusicText, type MusicStringKey } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadAlbums } from '../../library/catalog'
import { tvSize, type Platform } from '../cover'
import { GRID_COLUMN_CHOICES, setGridColumns, useGridColumns } from '../grid-prefs'
import { NoSourcesCard, PillButton, SquareCard } from '../music-home'
import { checked, useChoiceMenu } from '../v2-parts'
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

export interface AlbumFilter { query?: string; genre?: string | null; decade?: number | null }

/** Fritext (titel, artist, år, genre) och de två valen Genre och År (årtionde). */
export function filterAlbums(list: Album[], filter: string | AlbumFilter): Album[] {
  const f: AlbumFilter = typeof filter === 'string' ? { query: filter } : filter
  const q = (f.query ?? '').trim().toLowerCase()
  const genre = f.genre ? genreKey(f.genre) : ''
  if (!q && !genre && (f.decade === null || f.decade === undefined)) return list
  return list.filter((a) => {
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
  const list = usePaged(sources, loadAlbums, byTitle)
  const [sort, setSort] = useState<AlbumSort>('title')
  const [query, setQuery] = useState('')
  const [genre, setGenre] = useState<string | null>(null)
  const [decade, setDecade] = useState<number | null>(null)
  // En öppnad Genre- eller År-meny behöver hela biblioteket för att kunna lista valen.
  const [wantAll, setWantAll] = useState(false)
  const columns = useGridColumns()
  const menu = useChoiceMenu(platform, pushLayer)
  const filtered = query.trim() !== '' || genre !== null || decade !== null
  const needAll = wantAll || sort !== 'title' || filtered
  const { more, loading, loadMore } = list
  const count = list.items.length
  useEffect(() => {
    if (needAll && more && !loading && count < ALL_MAX) loadMore()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [needAll, more, loading, count])
  const shown = useMemo(() => sortAlbums(filterAlbums(list.items, { query, genre, decade }), sort), [list.items, query, genre, decade, sort])
  if (sources.length === 0) return <SectionPage id="albums" title={mt('navAlbums')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const decadeText = (d: number) => mt('decadeLabel', { decade: d })
  const active = filtered || sort !== 'title'
  const reset = () => { setQuery(''); setGenre(null); setDecade(null); setSort('title') }
  // Underraden syns bara när något är valt: annars står rubriken ensam, tätt över filterraden.
  const sub = active ? [filtered ? mt('albumsShowing', { count: shown.length }) : mt('albumsShowingAll'), genre, decade !== null ? decadeText(decade) : null, mt(SORT_LABEL[sort])].filter(Boolean).join(' · ') : undefined

  const openGenre = (el: HTMLElement | null) => {
    setWantAll(true)
    menu.open(mt('filterGenre'), el, [
      { key: 'all', label: checked(mt('filterAll'), genre === null), run: () => setGenre(null) },
      ...genresOf(list.items).map((g) => ({ key: `g:${g}`, label: checked(g, genreKey(g) === genreKey(genre ?? undefined)), run: () => setGenre(g) })),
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
  const openColumns = (el: HTMLElement | null) => menu.open(mt('filterPerRow'), el, GRID_COLUMN_CHOICES.map((n) => ({ key: `c:${n}`, label: checked(n === 0 ? mt('filterAuto') : String(n), n === columns), run: () => setGridColumns(n) })))

  const search = tv ? null : (
    <input
      data-testid="music-albums-filter"
      data-f=""
      type="search"
      value={query}
      placeholder={mt('filterAlbums')}
      onChange={(e) => setQuery(e.target.value)}
      style={{ flex: phone ? '1 1 100%' : '0 1 260px', minWidth: phone ? 0 : 180, height: phone ? 44 : 32, boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: phone ? '0 20px' : '0 14px', fontSize: phone ? 15 : 13, fontFamily: 'inherit' }}
    />
  )
  return (
    <SectionPage id="albums" title={mt('navAlbums')} sub={sub} platform={platform} actions={phone ? search : undefined}>
      <div data-testid="music-albums-filters" style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: phone ? 18 : tv ? 40 : 32, rowGap: 4, marginTop: phone ? -6 : tv ? -8 : -12, marginBottom: tv || phone ? 0 : -6 }}>
        <FilterTab platform={platform} testId="music-albums-genre" label={mt('filterGenre')} value={genre} onPress={openGenre} />
        <FilterTab platform={platform} testId="music-albums-year" label={mt('filterYear')} value={decade !== null ? decadeText(decade) : null} onPress={openDecade} />
        <FilterTab platform={platform} testId="music-albums-sort" label={mt('sortBy')} value={sort === 'title' ? null : mt(SORT_LABEL[sort])} onPress={openSort} />
        {platform === 'desktop' ? <FilterTab platform={platform} testId="music-albums-columns" label={mt('filterPerRow')} value={columns ? String(columns) : null} onPress={openColumns} /> : null}
        {/* Till höger på samma rad: Återställ och fritextfältet (Jerry 2026-12-15). */}
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
          {active ? (
            <div {...station(reset, undefined, { 'data-testid': 'music-albums-reset' })} style={{ ...tabStyle(platform), color: 'rgba(203,213,225,0.7)' }}>
              {mt('filterReset')}
              <svg width={tv ? 16 : 12} height={tv ? 16 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
            </div>
          ) : null}
          {phone ? null : search}
        </div>
      </div>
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

/** Måtten för en post i filterraden: spärrade versaler, som appens Bläddra. */
function tabStyle(platform: Platform) {
  const tv = platform === 'tv'
  return {
    minHeight: tv ? 56 : platform === 'phone' ? 44 : 36, padding: tv ? '0 10px' : '0 4px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: tv ? 10 : 8, cursor: 'pointer',
    fontSize: tv ? 19 : 11, fontWeight: tv ? 600 : 500, letterSpacing: tv ? '0.14em' : '0.2em', textTransform: 'uppercase' as const, whiteSpace: 'nowrap' as const, color: TV.text,
  }
}

function FilterTab({ platform, testId, label, value, onPress }: { platform: Platform; testId: string; label: string; value: string | null; onPress(el: HTMLElement | null): void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const tv = platform === 'tv'
  return (
    <div ref={ref} {...station(() => onPress(ref.current), undefined, { 'data-testid': testId, ...(value ? { 'data-active': '' } : {}) })} style={tabStyle(platform)}>
      <span>{label}{value ? <span style={{ color: TV.acc }}>{` · ${value}`}</span> : null}</span>
      <svg width={tv ? 16 : 11} height={tv ? 16 : 11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </div>
  )
}
