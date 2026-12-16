import { useState } from 'react'
import { useMusicText } from '../../music-strings'
import { useChoiceMenu } from '../v2-parts'
import { ColumnsTab, FilterRow, FilterSearch } from './filter-row'
import { useSources } from '../../sources/source-store'
import { loadArtists, type ArtistEntry } from '../../library/catalog'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { Cover, tvSize } from '../cover'
import { NoSourcesCard } from '../music-home'
import { useAsync } from '../use-async'
import { CardGrid, MissingNote } from './playlists-page'
import { useCardFx } from '../card-fx'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Alla artister A–Ö (samma namn i flera källor är en artist). */
export function ArtistsSection({ platform, openSources, openArtist, pushLayer }: SectionProps & { openArtist(a: ArtistEntry): void }) {
  const { mt } = useMusicText()
  const [query, setQuery] = useState('')
  const menu = useChoiceMenu(platform, pushLayer)
  const sources = useSources()
  // Före varje tidig retur: en krok efter `if (…) return` ändrar krokarnas antal när källorna kommer, och React fäller appen (fel 310).
  const fx = useCardFx()
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const data = useAsync(() => (sources.length ? loadArtists(sources) : Promise.resolve({ items: [], missing: [] })), [key], { cache: sources.length ? `artists|${key}` : undefined, keep: (d) => d.items.length > 0 })
  if (sources.length === 0) return <SectionPage id="artists" title={mt('navArtists')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const q = query.trim().toLowerCase()
  const items = (data.data?.items ?? []).filter((a) => !q || a.name.toLowerCase().includes(q))
  const search = <FilterSearch platform={platform} testId="music-artists-filter" value={query} onChange={setQuery} placeholder={mt('filterArtists')} />
  const size = tvSize(platform, 44, 44, 64)
  const tv = platform === 'tv'
  return (
    <SectionPage id="artists" title={mt('navArtists')} platform={platform} actions={platform === 'phone' ? search : undefined}>
      {platform !== 'phone' ? (
        <FilterRow platform={platform} testId="music-artists-filters" onReset={q ? () => setQuery('') : undefined} resetTestId="music-artists-reset" search={search}>
          <ColumnsTab platform={platform} grid="artists" testId="music-artists-columns" menu={menu} />
        </FilterRow>
      ) : null}
      {data.data?.missing.length ? <MissingNote labels={data.data.missing} platform={platform} /> : null}
      {data.loading && items.length === 0 ? <EmptyNote testId="music-artists-loading" text={mt('loading')} platform={platform} /> : null}
      {platform !== 'phone' ? (
        // Skrivbord och TV: runda porträtt i samma täta rutnät som albumen (Jerry 2026-12-15), namnet centrerat under.
        <CardGrid platform={platform} grid="artists">
          {items.map((a, i) => (
            <div key={a.name} {...station(() => openArtist(a), undefined, { 'data-testid': `music-artist-${a.name}`, ...(i === 0 ? { 'data-init': '' } : {}) })} className="group" data-music-card="" data-fx={fx === 'expand' ? 'glare' : fx}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: 'pointer', borderRadius: tv ? 18 : 12, padding: tv ? '8px 8px 12px' : '4px 4px 8px' }}>
              <div className="poster-card-radius" data-music-card-art="" style={{ position: 'relative', overflow: 'hidden', borderRadius: '50%', width: '100%', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
                <Cover sourceId={a.coverSourceId ?? a.refs[0]!.sourceId} coverId={a.coverId} title={a.name} size={240} radius={0} style={{ width: '100%', height: 'auto', aspectRatio: '1' }} />
              </div>
              <div style={{ marginTop: tv ? 14 : 10, fontSize: tv ? 23 : 13.5, fontWeight: 600, lineHeight: 1.3, textAlign: 'center', overflowWrap: 'anywhere', color: '#fff' }}>{a.name}</div>
              {a.albumCount ? <div style={{ marginTop: tv ? 4 : 2, fontSize: tv ? 19 : 9, textTransform: 'uppercase', letterSpacing: tv ? '0.12em' : '0.22em', color: 'rgba(203,213,225,0.6)', textAlign: 'center' }}>{(a.albumCount === 1 ? mt('albumCountOne') : mt('albumCount', { count: a.albumCount }))}</div> : null}
            </div>
          ))}
        </CardGrid>
      ) : (
        <div style={{ display: 'grid', gridTemplateColumns: platform === 'phone' ? '1fr' : `repeat(auto-fill, minmax(${tvSize(platform, 0, 300, 360)}px, 1fr))`, gap: 4 }}>
          {items.map((a, i) => (
            <div key={a.name} {...station(() => openArtist(a), undefined, { 'data-testid': `music-artist-${a.name}`, ...(i === 0 ? { 'data-init': '' } : {}) })}
              style={{ display: 'flex', alignItems: 'center', gap: 14, padding: "8px 10px", borderRadius: 12, cursor: 'pointer' }}>
              <Cover sourceId={a.coverSourceId ?? a.refs[0]!.sourceId} coverId={a.coverId} title={a.name} size={size} radius={999} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{a.name}</div>
                {a.albumCount ? <div style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim }}>{(a.albumCount === 1 ? mt('albumCountOne') : mt('albumCount', { count: a.albumCount }))}</div> : null}
              </div>
            </div>
          ))}
        </div>
      )}
      {menu.node}
    </SectionPage>
  )
}
