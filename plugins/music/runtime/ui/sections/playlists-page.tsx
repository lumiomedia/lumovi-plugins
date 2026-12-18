import { useMemo, useState } from 'react'
import { GridFluid, useGridColumns, type GridKey } from '../grid-prefs'
import { checked, useChoiceMenu } from '../v2-parts'
import { ColumnsTab, FilterRow, FilterSearch, FilterTab } from './filter-row'
import type { Playlist } from '../../model'
import { useMusicText } from '../../music-strings'
import { clientFor, useSources } from '../../sources/source-store'
import { settleSources } from '../../sources/deadline'
import { LOCAL_SOURCE_ID, asPlaylist, createLocalPlaylist, getLocalPlaylist, markFreshPlaylist, useLocalPlaylists } from '../../playlists/local-playlists'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { Cover, tvSize, type Platform } from '../cover'
import { NoSourcesCard, PillButton } from '../music-home'
import { useCardFx } from '../card-fx'
import { useAsync } from '../use-async'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Alla spellistor: dina egna (importerade) först, sedan varje källas. */
export type PlaylistSort = 'default' | 'title' | 'songs'
const PL_SORTS: PlaylistSort[] = ['default', 'title', 'songs']

/** Förval: dina egna först, sedan källornas i deras ordning. Annars A–Ö eller flest låtar först. */
export function sortPlaylists(list: Playlist[], sort: PlaylistSort): Playlist[] {
  if (sort === 'default') return list
  const byTitle = (a: Playlist, b: Playlist) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })
  return [...list].sort(sort === 'title' ? byTitle : (a, b) => (b.songCount ?? -1) - (a.songCount ?? -1) || byTitle(a, b))
}

export function PlaylistsSection({ platform, openPlaylist, openSources, pushLayer }: SectionProps) {
  const { mt } = useMusicText()
  const [sort, setSort] = useState<PlaylistSort>('default')
  const [query, setQuery] = useState('')
  const menu = useChoiceMenu(platform, pushLayer)
  const sources = useSources()
  const local = useLocalPlaylists()
  const fx = useCardFx()
  const tv = platform === 'tv'
  const phone = platform === 'phone'
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const remote = useAsync(async () => {
    const per = await settleSources(sources, (s) => clientFor(s).playlists())
    return {
      lists: per.flatMap((p) => (p.ok ? p.value : [])),
      missing: per.flatMap((p, i) => (p.ok ? [] : [sources[i]!.label])),
    }
  }, [key], { cache: sources.length ? `playlists|${key}` : undefined, keep: (d) => d.lists.length > 0 })
  if (sources.length === 0 && local.length === 0) return <SectionPage id="playlists" title={mt('navPlaylists')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const all: Playlist[] = [...local.map(asPlaylist), ...(remote.data?.lists ?? [])]
  // Märket SPOTIFY bara på importerade listor; egna listor står utan.
  const spotifyIds = new Set(local.filter((p) => p.origin === 'spotify').map((p) => p.id))
  const q = query.trim().toLowerCase()
  const shown = sortPlaylists(q ? all.filter((p) => p.title.toLowerCase().includes(q)) : all, sort)
  const sortLabel = (s: PlaylistSort) => mt(s === 'default' ? 'sortDefault' : s === 'title' ? 'sortTitle' : 'sortMostSongs')
  const active = q !== '' || sort !== 'default'
  const search = <FilterSearch platform={platform} testId="music-playlists-filter" value={query} onChange={setQuery} placeholder={mt('filterPlaylists')} />
  return (
    <SectionPage id="playlists" title={mt('navPlaylists')} platform={platform} actions={platform === 'phone' ? search : undefined}>
      <FilterRow platform={platform} testId="music-playlists-filters" onReset={active ? () => { setQuery(''); setSort('default') } : undefined} resetTestId="music-playlists-reset" search={search}>
        <FilterTab platform={platform} testId="music-playlists-sort" label={mt('sortBy')} value={sort === 'default' ? null : sortLabel(sort)}
          onPress={(el) => menu.open(mt('sortBy'), el, PL_SORTS.map((s) => ({ key: s, label: checked(sortLabel(s), s === sort), run: () => setSort(s) })))} />
        <ColumnsTab platform={platform} grid="playlists" testId="music-playlists-columns" menu={menu} />
        {/* NY SPELLISTA (Jerry 2026-12-17: "hur skapar jag en playlist? ser ingen knapp här"). En tom egen lista som öppnas med namnfältet öppet. */}
        <PillButton platform={platform} testId="music-playlist-new" onPress={() => {
          const id = createLocalPlaylist(mt('newPlaylistFrom'), [])
          const made = getLocalPlaylist(id)
          if (!made) return
          markFreshPlaylist(id)
          openPlaylist(asPlaylist(made))
        }}>{`+ ${mt('newPlaylistFrom')}`}</PillButton>
      </FilterRow>
      {remote.loading && all.length === 0 ? <EmptyNote testId="music-playlists-loading" text={mt('loading')} platform={platform} /> : null}
      {!remote.loading && all.length > 0 && shown.length === 0 ? <EmptyNote testId="music-playlists-none" text={mt('noResults')} platform={platform} /> : null}
      <CardGrid platform={platform} grid="playlists">
        {/* Samma kort som Artists (Jerry 2026-12-18): rund bild, namnet under och antalet låtar där artisten har antalet album. */}
        {shown.map((p, i) => {
          const sub = [p.sourceId === LOCAL_SOURCE_ID && spotifyIds.has(p.id) ? 'Spotify' : '', p.songCount !== undefined ? (p.songCount === 1 ? mt('songsOne') : mt('songs', { count: p.songCount })) : ''].filter(Boolean).join(' · ')
          return (
            <div key={`${p.sourceId}:${p.id}`} {...station(() => openPlaylist(p), undefined, { 'data-testid': `music-playlist-${p.id}`, 'data-music-round': '', ...(i === 0 ? { 'data-init': '' } : {}) })} className="group" data-music-card="" data-fx={fx === 'expand' ? 'glare' : fx}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: 'pointer', borderRadius: tv ? 18 : 12, padding: tv ? '8px 8px 12px' : phone ? '0 10px 6px' : '4px 4px 8px' }}>
              <div className="poster-card-radius" data-music-card-art="" data-music-round-art="" style={{ position: 'relative', overflow: 'hidden', borderRadius: '50%', width: '100%', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
                <Cover sourceId={p.coverSourceId ?? p.sourceId} coverId={p.coverId} title={p.title} size={240} radius={0} style={{ width: '100%', height: 'auto', aspectRatio: '1' }} />
              </div>
              <div style={{ marginTop: tv ? 14 : 10, fontSize: tv ? 23 : phone ? 15 : 13.5, fontWeight: 600, lineHeight: 1.3, textAlign: 'center', overflowWrap: 'anywhere', color: '#fff' }}>{p.title}</div>
              {sub ? <div style={{ marginTop: tv ? 4 : 2, fontSize: tv ? 19 : phone ? 11 : 9, textTransform: 'uppercase', letterSpacing: tv ? '0.12em' : phone ? '0.14em' : '0.22em', color: 'rgba(203,213,225,0.6)', textAlign: 'center' }}>{sub}</div> : null}
            </div>
          )
        })}
      </CardGrid>
      {menu.node}
    </SectionPage>
  )
}

/** Rutnät som fyller bredden; kortens bredd följer kolumnen. */
/**
 * Kortens rutnät. Skrivbordet: täta kolumner (12 px, som appens rader) där
 * kortet fyller sin kolumn; antalet per rad är användarens val (grid-prefs.ts),
 * annars så många som ryms.
 */
export function CardGrid({ platform, children, grid = 'albums' }: { platform: Platform; children: React.ReactNode; /** Vilket rutnäts "Per rad" som gäller. */ grid?: GridKey }) {
  const columns = useGridColumns(grid)
  if (platform === 'desktop') {
    return (
      <GridFluid.Provider value={true}>
        <div data-music-grid="" data-music-grid-cols={columns || 'auto'} style={{ display: 'grid', gridTemplateColumns: columns ? `repeat(${columns}, minmax(0, 1fr))` : 'repeat(auto-fill, minmax(168px, 1fr))', columnGap: 12, rowGap: 22, alignItems: 'start' }}>{children}</div>
      </GridFluid.Provider>
    )
  }
  if (platform === 'tv') {
    // TV: samma täta rutnät där kortet fyller kolumnen; luften (20/32) ger fokusramen plats.
    return (
      <GridFluid.Provider value={true}>
        <div data-music-grid="" style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))', columnGap: 20, rowGap: 32, alignItems: 'start' }}>{children}</div>
      </GridFluid.Provider>
    )
  }
  // Telefon: två kolumner som tar hela bredden; kortet fyller sin kolumn.
  return (
    <GridFluid.Provider value={true}>
      <div data-music-grid="" style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', columnGap: 14, rowGap: 20, alignItems: 'start' }}>{children}</div>
    </GridFluid.Provider>
  )
}

// Ingen "Couldn't reach"-rad (Jerry 2026-12-17: "vill ej visa can't reach-texterna"): en källa som inte svarar hoppas över tyst och sidan visar resten.
