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
  const phone = platform === 'phone'
  return (
    <SectionPage id="artists" title={mt('navArtists')} platform={platform} actions={platform === 'phone' ? search : undefined}>
      {platform !== 'phone' ? (
        <FilterRow platform={platform} testId="music-artists-filters" onReset={q ? () => setQuery('') : undefined} resetTestId="music-artists-reset" search={search}>
          <ColumnsTab platform={platform} grid="artists" testId="music-artists-columns" menu={menu} />
        </FilterRow>
      ) : null}
      {data.data?.missing.length ? <MissingNote labels={data.data.missing} platform={platform} /> : null}
      {data.loading && items.length === 0 ? <EmptyNote testId="music-artists-loading" text={mt('loading')} platform={platform} /> : null}
      {/* Runda porträtt i rutnät på alla plattformar (Jerry 2026-12-15 skrivbord och TV; telefonen 2026-12-16, två per rad). Namnet centrerat under. */}
        <CardGrid platform={platform} grid="artists">
          {items.map((a, i) => (
            <div key={a.name} {...station(() => openArtist(a), undefined, { 'data-testid': `music-artist-${a.name}`, ...(i === 0 ? { 'data-init': '' } : {}) })} className="group" data-music-card="" data-fx={fx === 'expand' ? 'glare' : fx}
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: 'pointer', borderRadius: tv ? 18 : 12, padding: tv ? '8px 8px 12px' : phone ? '0 10px 6px' : '4px 4px 8px' }}>
              <div className="poster-card-radius" data-music-card-art="" style={{ position: 'relative', overflow: 'hidden', borderRadius: '50%', width: '100%', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
                <Cover sourceId={a.coverSourceId ?? a.refs[0]!.sourceId} coverId={a.coverId} title={a.name} size={240} radius={0} style={{ width: '100%', height: 'auto', aspectRatio: '1' }} />
              </div>
              <div style={{ marginTop: tv ? 14 : 10, fontSize: tv ? 23 : phone ? 15 : 13.5, fontWeight: 600, lineHeight: 1.3, textAlign: 'center', overflowWrap: 'anywhere', color: '#fff' }}>{a.name}</div>
              {a.albumCount ? <div style={{ marginTop: tv ? 4 : 2, fontSize: tv ? 19 : phone ? 11 : 9, textTransform: 'uppercase', letterSpacing: tv ? '0.12em' : phone ? '0.14em' : '0.22em', color: 'rgba(203,213,225,0.6)', textAlign: 'center' }}>{(a.albumCount === 1 ? mt('albumCountOne') : mt('albumCount', { count: a.albumCount }))}</div> : null}
            </div>
          ))}
        </CardGrid>
      {menu.node}
    </SectionPage>
  )
}
