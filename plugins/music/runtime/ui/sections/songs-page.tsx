import { useEffect, useState } from 'react'
import type { Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { clientFor, useSources } from '../../sources/source-store'
import { settleSources } from '../../sources/deadline'
import { loadSongs } from '../../library/catalog'
import { musicPlayer, getPlayerSnapshot } from '../../player/engine'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { tvSize } from '../cover'
import { NoSourcesCard, PillButton, interleave } from '../music-home'
import { useAsync } from '../use-async'
import { useTvTextGate } from '../tv-text-gate'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'
import { usePaged } from './use-paged'
import { LoadMore } from './load-more'
import { TrackList } from '../track-list'
import { PLAYER_TOGGLE, usePlayerUpTo } from '../player-bar-focus'

const SHUFFLE = '[data-testid="music-songs-shuffle"]'
const FIND = '[data-testid="music-songs-find"]'
const FIRST_SONG = '[data-testid^="music-song-"]'
// TV: Blanda allt först; ▾ till första låten, ▸ till sökfältet och vidare till spelaren, ▴ från spelaren tillbaka hit (Jerry 2026-12-19).
const SHUFFLE_TV_ATTRS = { 'data-f-down': FIRST_SONG, 'data-f-right': FIND }
const FIND_TV_ATTRS = { 'data-f-down': FIRST_SONG, 'data-f-left': SHUFFLE, 'data-f-right': PLAYER_TOGGLE }
/** Så många träffar per källa när man söker bland låtarna. */
const FIND_LIMIT = 60

const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/**
 * Alla låtar, en sida i taget, med Blanda allt och ett sökfält överst
 * (Jerry 2026-12-19: "vill ha en sök i Songs bredvid shuffle"). Sökningen
 * frågar källorna, så den hittar också låtar som inte hunnit laddas i listan.
 */
export function SongsSection({ platform, openSources, pushLayer }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadSongs, byTitle, 'songs')
  const tv = platform === 'tv'
  const phone = platform === 'phone'
  usePlayerUpTo(tv, SHUFFLE, SHUFFLE)
  const gate = useTvTextGate(tv, 'search')
  const [find, setFind] = useState('')
  const [needle, setNeedle] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setNeedle(find.trim()), 300)
    return () => clearTimeout(t)
  }, [find])
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const found = useAsync(async () => {
    if (!needle) return null
    const per = await settleSources<{ tracks: Track[] }>(sources, (s) => clientFor(s).search(needle, FIND_LIMIT))
    return interleave(per.flatMap((p) => (p.ok ? [p.value.tracks] : [])))
  }, [needle, key])
  if (sources.length === 0) return <SectionPage id="songs" title={mt('navSongs')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const shuffleAll = () => {
    if (list.items.length === 0) return
    musicPlayer.play(list.items, Math.floor(Math.random() * list.items.length), mt('navSongs'))
    if (!getPlayerSnapshot().queue.shuffle) musicPlayer.dispatch({ type: 'toggleShuffle' })
  }
  const findField = (
    <div style={{ position: 'relative', flex: phone ? '1 1 100%' : '0 1 380px', minWidth: phone ? 0 : 240 }}>
      <input
        data-testid="music-songs-find"
        data-f=""
        {...gate}
        {...(tv ? FIND_TV_ATTRS : null)}
        type="search"
        value={find}
        placeholder={mt('findSong')}
        aria-label={mt('findSong')}
        onChange={(e) => setFind(e.target.value)}
        style={{ width: '100%', boxSizing: 'border-box', height: tvSize(platform, 40, 40, 56), borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: tv ? '0 56px 0 24px' : '0 44px 0 18px', fontSize: tvSize(platform, 15, 14, 21), fontFamily: 'inherit' }}
      />
      {find ? (
        <div {...station(() => setFind(''), undefined, { 'data-testid': 'music-songs-find-clear', 'aria-label': mt('clear') })}
          style={{ position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)', width: 34, height: 34, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', color: TV.muted, fontSize: 20 }}>×</div>
      ) : null}
    </div>
  )
  const searching = !!needle
  return (
    <SectionPage id="songs" title={mt('navSongs')} platform={platform}
      actions={<>
        {list.items.length ? <PillButton platform={platform} accent init testId="music-songs-shuffle" attrs={tv ? SHUFFLE_TV_ATTRS : undefined} onPress={shuffleAll}>{mt('shuffleAll')}</PillButton> : null}
        {findField}
      </>}>
      {searching ? (
        <>
          {found.loading && !found.data ? <EmptyNote testId="music-songs-loading" text={mt('loading')} platform={platform} /> : null}
          {found.data && found.data.length === 0 ? <EmptyNote testId="music-songs-none" text={mt('noResults')} platform={platform} /> : null}
          <TrackList tracks={found.data ?? []} platform={platform} label={mt('navSongs')} pushLayer={pushLayer} />
        </>
      ) : (
        <>
          {list.loading && list.items.length === 0 ? <EmptyNote testId="music-songs-loading" text={mt('loading')} platform={platform} /> : null}
          <TrackList tracks={list.items} platform={platform} label={mt('navSongs')} pushLayer={pushLayer} />
          <LoadMore platform={platform} testId="music-songs-more" more={list.more} loading={list.loading} onMore={list.loadMore} />
        </>
      )}
    </SectionPage>
  )
}

// Låtlistan bor i track-list.tsx (sökresultaten använder den också; härifrån hade det blivit en importcykel via music-home).
export { TrackList }
