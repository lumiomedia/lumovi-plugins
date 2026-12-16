import type { Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadSongs } from '../../library/catalog'
import { musicPlayer, getPlayerSnapshot } from '../../player/engine'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { Cover, formatDuration, tvSize, type Platform } from '../cover'
import { NoSourcesCard, PillButton } from '../music-home'
import { MissingNote } from './playlists-page'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'
import { usePaged } from './use-paged'

const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/** Alla låtar, en sida i taget, med Blanda allt överst. */
export function SongsSection({ platform, openSources }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadSongs, byTitle, 'songs')
  if (sources.length === 0) return <SectionPage id="songs" title={mt('navSongs')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const shuffleAll = () => {
    if (list.items.length === 0) return
    musicPlayer.play(list.items, Math.floor(Math.random() * list.items.length), mt('navSongs'))
    if (!getPlayerSnapshot().queue.shuffle) musicPlayer.dispatch({ type: 'toggleShuffle' })
  }
  return (
    <SectionPage id="songs" title={mt('navSongs')} platform={platform}
      actions={list.items.length ? <PillButton platform={platform} accent testId="music-songs-shuffle" onPress={shuffleAll}>{mt('shuffleAll')}</PillButton> : undefined}>
      {list.missing.length ? <MissingNote labels={list.missing} platform={platform} /> : null}
      {list.loading && list.items.length === 0 ? <EmptyNote testId="music-songs-loading" text={mt('loading')} platform={platform} /> : null}
      <TrackList tracks={list.items} platform={platform} label={mt('navSongs')} />
      {list.more ? <PillButton platform={platform} testId="music-songs-more" onPress={list.loadMore} style={{ alignSelf: 'center' }}>{list.loading ? mt('loading') : mt('loadMore')}</PillButton> : null}
    </SectionPage>
  )
}

/** Spårrader: omslag, titel, artist — album, längd. Ett klick spelar listan från raden. */
export function TrackList({ tracks, platform, label, testPrefix = 'music-song' }: { tracks: Track[]; platform: Platform; label: string; testPrefix?: string }) {
  const tv = platform === 'tv'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {tracks.map((t, i) => (
        <div key={`${t.sourceId}:${t.id}:${i}`} {...station(() => musicPlayer.play(tracks, i, label), undefined, { 'data-testid': `${testPrefix}-${t.id}` })}
          style={{ display: 'flex', alignItems: 'center', gap: tvSize(platform, 12, 10, 16), padding: platform === 'desktop' ? '6px 12px' : '6px 10px', borderRadius: platform === 'desktop' ? 10 : 12, cursor: 'pointer', background: platform === 'phone' ? 'transparent' : 'rgba(255,255,255,0.03)' }}>
          <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tvSize(platform, 44, 40, 56)} radius={8} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
            <div style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim, overflowWrap: 'anywhere' }}>{[t.artist, t.album].filter(Boolean).join(' — ')}</div>
          </div>
          <span style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.dim, fontVariantNumeric: 'tabular-nums' }}>{formatDuration(t.durationSec)}</span>
        </div>
      ))}
    </div>
  )
}
