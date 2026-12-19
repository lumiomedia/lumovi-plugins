import type { Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { useSources } from '../../sources/source-store'
import { loadSongs } from '../../library/catalog'
import { musicPlayer, getPlayerSnapshot } from '../../player/engine'
import { NoSourcesCard, PillButton } from '../music-home'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'
import { usePaged } from './use-paged'
import { LoadMore } from './load-more'
import { TrackList } from '../track-list'
import { PLAYER_TOGGLE, usePlayerUpTo } from '../player-bar-focus'

const SHUFFLE = '[data-testid="music-songs-shuffle"]'
// TV: Blanda allt först; ▾ till första låten, ▸ till spelaren, ▴ från spelaren tillbaka hit (Jerry 2026-12-19).
const SHUFFLE_TV_ATTRS = { 'data-f-down': '[data-testid^="music-song-"]', 'data-f-right': PLAYER_TOGGLE }

const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/** Alla låtar, en sida i taget, med Blanda allt överst. */
export function SongsSection({ platform, openSources, pushLayer }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadSongs, byTitle, 'songs')
  usePlayerUpTo(platform === 'tv', SHUFFLE, SHUFFLE)
  if (sources.length === 0) return <SectionPage id="songs" title={mt('navSongs')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const shuffleAll = () => {
    if (list.items.length === 0) return
    musicPlayer.play(list.items, Math.floor(Math.random() * list.items.length), mt('navSongs'))
    if (!getPlayerSnapshot().queue.shuffle) musicPlayer.dispatch({ type: 'toggleShuffle' })
  }
  return (
    <SectionPage id="songs" title={mt('navSongs')} platform={platform}
      actions={list.items.length ? <PillButton platform={platform} accent init testId="music-songs-shuffle" attrs={platform === 'tv' ? SHUFFLE_TV_ATTRS : undefined} onPress={shuffleAll}>{mt('shuffleAll')}</PillButton> : undefined}>
      {list.loading && list.items.length === 0 ? <EmptyNote testId="music-songs-loading" text={mt('loading')} platform={platform} /> : null}
      <TrackList tracks={list.items} platform={platform} label={mt('navSongs')} pushLayer={pushLayer} />
      <LoadMore platform={platform} testId="music-songs-more" more={list.more} loading={list.loading} onMore={list.loadMore} />
    </SectionPage>
  )
}

// Låtlistan bor i track-list.tsx (sökresultaten använder den också; härifrån hade det blivit en importcykel via music-home).
export { TrackList }
