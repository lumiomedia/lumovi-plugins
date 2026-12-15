import { useMusicText } from '../../music-strings'
import { listOfflineCollections, removeCollection, useMusicOffline } from '../../offline/music-offline'
import { useMusicFeature } from '../../plus'
import { TV, cardStyle, station } from '../../../../_shared/tv-kit/tv-ui'
import { Cover, tvSize } from '../cover'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Det som är sparat offline, med öppna och ta bort. */
export function DownloadsSection({ platform, openAlbum, openPlaylist }: SectionProps) {
  const { mt } = useMusicText()
  useMusicOffline()
  const unlocked = useMusicFeature('musicOffline')
  const shelf = listOfflineCollections()
  const phone = platform === 'phone'
  return (
    <SectionPage id="downloads" title={mt('navDownloads')} platform={platform}>
      {!unlocked ? <EmptyNote testId="music-downloads-plus" text={mt('offlinePlus')} platform={platform} /> : null}
      {shelf.length === 0 ? <EmptyNote testId="music-downloads-empty" text={mt('downloadsEmpty')} platform={platform} /> : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8, maxWidth: 900 }}>
          {shelf.map(({ collection: c, count }, i) => (
            <div key={`${c.kind}:${c.sourceId}:${c.id}`} style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: 14, padding: 10 }}>
              <div {...station(() => (c.kind === 'album' ? openAlbum({ id: c.id, sourceId: c.sourceId, title: c.title, artist: c.artist ?? '', coverId: c.coverId }) : openPlaylist({ id: c.id, sourceId: c.sourceId, title: c.title, coverId: c.coverId })), undefined, { 'data-testid': `music-download-${c.id}`, ...(i === 0 ? { 'data-init': '' } : {}) })}
                style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, cursor: 'pointer', borderRadius: 10 }}>
                <Cover sourceId={c.sourceId} coverId={c.coverId} title={c.title} size={tvSize(platform, 48, 48, 64)} radius={8} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{c.title}</div>
                  <div style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim }}>{[c.artist, mt('songs', { count })].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
              <div {...station(() => { void removeCollection(c) }, undefined, { 'data-testid': `music-download-remove-${c.id}` })}
                style={{ minHeight: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', padding: platform === 'desktop' ? '0 18px' : '0 16px', borderRadius: 999, background: TV.s10, display: 'inline-flex', alignItems: 'center', cursor: 'pointer', fontSize: tvSize(platform, 14, 14, 21), fontWeight: 600 }}>
                {mt('removeDownload')}
              </div>
            </div>
          ))}
        </div>
      )}
    </SectionPage>
  )
}
