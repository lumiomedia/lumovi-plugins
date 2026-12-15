import { useMusicText } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadArtists, type ArtistEntry } from '../../library/catalog'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { Cover, tvSize } from '../cover'
import { NoSourcesCard } from '../music-home'
import { useAsync } from '../use-async'
import { CardGrid, MissingNote } from './playlists-page'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Alla artister A–Ö (samma namn i flera källor är en artist). */
export function ArtistsSection({ platform, openSources, openArtist }: SectionProps & { openArtist(a: ArtistEntry): void }) {
  const { mt } = useMusicText()
  const sources = useSources()
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const data = useAsync(() => (sources.length ? loadArtists(sources) : Promise.resolve({ items: [], missing: [] })), [key])
  if (sources.length === 0) return <SectionPage id="artists" title={mt('navArtists')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const items = data.data?.items ?? []
  const size = tvSize(platform, 44, 44, 64)
  return (
    <SectionPage id="artists" title={mt('navArtists')} platform={platform}>
      {data.data?.missing.length ? <MissingNote labels={data.data.missing} platform={platform} /> : null}
      {data.loading && items.length === 0 ? <EmptyNote testId="music-artists-loading" text={mt('loading')} platform={platform} /> : null}
      {platform === 'desktop' ? (
        // Skrivbordet: runda porträtt i samma täta rutnät som albumen (Jerry 2026-12-15), namnet centrerat under.
        <CardGrid platform={platform}>
          {items.map((a, i) => (
            <div key={a.name} {...station(() => openArtist(a), undefined, { 'data-testid': `music-artist-${a.name}`, ...(i === 0 ? { 'data-init': '' } : {}) })} className="group" data-music-card=""
              style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', minWidth: 0, cursor: 'pointer', borderRadius: 12, padding: '4px 4px 8px' }}>
              <div className="poster-card-radius" data-music-card-art="" style={{ position: 'relative', overflow: 'hidden', borderRadius: '50%', width: '100%', boxShadow: '0 10px 26px rgba(0,0,0,0.35)' }}>
                <Cover sourceId={a.coverSourceId ?? a.refs[0]!.sourceId} coverId={a.coverId} title={a.name} size={240} radius={0} style={{ width: '100%', height: 'auto', aspectRatio: '1' }} />
              </div>
              <div style={{ marginTop: 10, fontSize: 13.5, fontWeight: 600, lineHeight: 1.3, textAlign: 'center', overflowWrap: 'anywhere', color: '#fff' }}>{a.name}</div>
              {a.albumCount ? <div style={{ marginTop: 2, fontSize: 9, textTransform: 'uppercase', letterSpacing: '0.22em', color: 'rgba(203,213,225,0.6)', textAlign: 'center' }}>{(a.albumCount === 1 ? mt('albumCountOne') : mt('albumCount', { count: a.albumCount }))}</div> : null}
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
    </SectionPage>
  )
}
