import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { AlbumView } from '../album-view'
import { SearchResults } from '../music-home'
import { TrackList } from '../track-list'
import { PHONE_ROW_GAP, PHONE_ROW_GLASS } from '../phone-row'
import { fakeClient, track } from './fake-client'

/*
  Jerry 2026-12-19 (telefonen, förhandsvisat i sökresultatet): varje låt är en
  egen glasplatta med lite mellanrum. Hela raden bär glaset; ikonknapparna i
  raden gör det inte (i första förhandsvisningen fick de varsin platta med luft,
  och texten knuffades). Samma rader i sök, Songs och på albumsidan.
*/
const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const glass = (el: HTMLElement) => ({ background: el.style.background, border: el.style.border, radius: el.style.borderRadius })
const GLASS = { background: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(255, 255, 255, 0.10)', radius: '14px' }
const bare = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-testid]')].every((b) => !b.style.border.includes('solid') && !b.style.background.includes('0.07'))

beforeEach(() => { __resetScopedStorage(); saveSource(SRC); _setClientFactoryForTest(() => fakeClient()) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe('song rows on the phone are glass plates', () => {
  it('names one plate and one gap for all of them', () => {
    expect(PHONE_ROW_GLASS).toEqual({ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 14 })
    expect(PHONE_ROW_GAP).toBe(8)
  })

  it('search results: the whole row is glass, 8 px apart, and the icon buttons carry none', () => {
    render(<SearchResults results={{ albums: [], tracks: [track('1'), track('2')] }} loading={false} phone coverSize={150} openAlbum={() => {}} />)
    const row = screen.getByTestId('music-search-track-1')
    expect(glass(row)).toEqual(GLASS)
    expect(row.parentElement!.style.gap).toBe('8px')
    expect(bare(row)).toBe(true)
  })

  it('Songs (the shared track list): the same plates', () => {
    render(<TrackList tracks={[track('1'), track('2')]} platform="phone" label="Songs" />)
    const row = screen.getByTestId('music-song-1')
    expect(glass(row)).toEqual(GLASS)
    expect(row.parentElement!.style.gap).toBe('8px')
    expect(bare(row)).toBe(true)
  })

  it('the album page: the same plates instead of ruled lines', async () => {
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={() => () => {}} />)
    await waitFor(() => expect(screen.getByTestId('music-track-0')).toBeTruthy())
    const row = screen.getByTestId('music-track-0')
    expect(glass(row)).toEqual(GLASS)
    expect(row.style.borderBottom).not.toContain('solid rgb(')
    expect(row.parentElement!.style.gap).toBe('8px')
  })

  it('the artist page\'s songs put the length under the album line, so title and album get the row\'s width (Jerry 2026-12-19: "tiden ska vara under albumet här")', () => {
    render(<TrackList tracks={[track('1')]} platform="phone" label="Artist" testPrefix="music-artist-song" durationBelow />)
    const row = screen.getByTestId('music-artist-song-1')
    const length = screen.getByTestId('music-artist-song-1-length')
    // Längden är textblockets tredje rad, inte en egen kolumn mellan texten och ikonerna.
    expect(length.parentElement).toBe(row.children[1])
    expect(row.children[1]!.lastElementChild).toBe(length)
    expect(length.textContent).toContain('3:18')
    expect([...row.children].filter((c) => c.tagName === 'SPAN')).toHaveLength(0)
  })

  it('without the flag the length keeps its own column (Songs), and never moves on desktop or TV', () => {
    render(<><TrackList tracks={[track('1')]} platform="phone" label="Songs" /><TrackList tracks={[track('2')]} platform="desktop" label="Songs" testPrefix="d" durationBelow /></>)
    for (const id of ['music-song-1', 'd-2']) {
      const row = screen.getByTestId(id)
      expect(screen.getByTestId(`${id}-length`).parentElement).toBe(row)
    }
  })

  it('desktop and TV rows are left as they were', () => {
    render(<TrackList tracks={[track('1')]} platform="desktop" label="Songs" />)
    expect(screen.getByTestId('music-song-1').style.background).toBe('rgba(255, 255, 255, 0.03)')
  })
})
