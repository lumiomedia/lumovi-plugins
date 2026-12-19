import { useEffect } from 'react'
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

const SHUFFLE = '[data-testid="music-songs-shuffle"]'
const PLAYER_BAR = '[data-music-mini-tv-push]'
// TV: Blanda allt först; ▾ till första låten, ▸ till spelaren (Jerry 2026-12-19).
const SHUFFLE_TV_ATTRS = { 'data-f-down': '[data-testid^="music-song-"]', 'data-f-right': `${PLAYER_BAR} [data-testid="music-mini-toggle"]` }

/** TV: ▴ från spelaren tillbaka till Blanda allt om man kom därifrån; annars vanlig geometri. */
function useUpFromPlayerToShuffle(on: boolean) {
  useEffect(() => {
    if (!on) return
    let last: Element | null = null
    const stations = () => [...document.querySelectorAll<HTMLElement>(`${PLAYER_BAR} [data-f]`)]
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      const prev = last
      last = el
      if (!el?.closest(PLAYER_BAR) || prev?.closest(PLAYER_BAR)) return
      const fromShuffle = !!prev?.matches(SHUFFLE)
      for (const c of stations()) { if (fromShuffle) c.setAttribute('data-f-up', SHUFFLE); else c.removeAttribute('data-f-up') }
    }
    document.addEventListener('focusin', onFocusIn)
    return () => { document.removeEventListener('focusin', onFocusIn); for (const c of stations()) if (c.getAttribute('data-f-up') === SHUFFLE) c.removeAttribute('data-f-up') }
  }, [on])
}

const byTitle = (a: Track, b: Track) => a.title.localeCompare(b.title, undefined, { sensitivity: 'base' })

/** Alla låtar, en sida i taget, med Blanda allt överst. */
export function SongsSection({ platform, openSources, pushLayer }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const list = usePaged(sources, loadSongs, byTitle, 'songs')
  useUpFromPlayerToShuffle(platform === 'tv')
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
