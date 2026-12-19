import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _resetPlayerForTest } from '../../player/engine'
import { isFavoriteTrack } from '../../library/favorites'
import { TrackList } from '../sections/songs-page'
import { SearchResults } from '../music-home'
import { AlbumView } from '../album-view'
import { ArtistView } from '../artist-view'
import { QueuePanel } from '../queue-panel'
import { getPlayerSnapshot } from '../../player/engine'
import { musicPlayer } from '../../player/engine'
import { act } from '@testing-library/react'
import { vi } from 'vitest'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const pushLayer = () => () => {}
const menuLabels = async () => [...within(await screen.findByTestId('tv-glass-menu')).getAllByRole('button')].map((b) => b.textContent)

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('song rows on TV: no icons in the row, everything in the hold menu (Jerry 2026-12-18)', () => {
  it('Songs and artist top songs: bigger rows, each its own block, no heart/playlist/dots', () => {
    const { container } = render(<TrackList tracks={[track('1'), track('2')]} platform="tv" label="Songs" />)
    expect(screen.queryByTestId('music-song-1-heart')).toBeNull()
    expect(screen.queryByTestId('music-song-1-playlist')).toBeNull()
    expect(screen.queryByTestId('music-song-1-more')).toBeNull()
    expect(screen.getByText('Song 1').style.fontSize).toBe('30px')
    const row = screen.getByTestId('music-song-1')
    expect(row.style.borderRadius).toBe('14px')
    expect((row.parentElement as HTMLElement).style.gap).toBe('16px')
    expect(container.querySelector('img, [data-cover]')).toBeTruthy()
  })

  it('the desktop keeps its icons', () => {
    render(<TrackList tracks={[track('1')]} platform="desktop" label="Songs" />)
    expect(screen.getByTestId('music-song-1-heart')).toBeTruthy()
  })

  it('holding a row opens a menu with Favourite next to the rest, and Favourite hearts the song', async () => {
    render(<TrackList tracks={[track('1')]} platform="tv" label="Songs" />)
    fireEvent.contextMenu(screen.getByTestId('music-song-1'))
    expect(await menuLabels()).toEqual(['Add to favourites', 'Play next', 'Add to queue', 'Start radio', 'Add to playlist'])
    fireEvent.click(within(screen.getByTestId('tv-glass-menu')).getByText('Add to favourites'))
    await waitFor(() => expect(isFavoriteTrack(track('1'))).toBe(true))
  })

  it('search results follow the same rule: the same big rows, no icons', () => {
    __setTvModeForTests(true)
    try {
      render(<SearchResults results={{ albums: [], tracks: [track('3')] }} loading={false} phone={false} coverSize={140} openAlbum={() => {}} />)
      expect(screen.getByTestId('music-search-track-3')).toBeTruthy()
      expect(screen.queryByTestId('music-search-track-3-heart')).toBeNull()
      expect(screen.getByText('Song 3').style.fontSize).toBe('30px')
    } finally { __setTvModeForTests(false) }
  })

  it('album rows too: no heart, playlist or dots in the row; the hold menu has Favourite', async () => {
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    expect(screen.queryByTestId('music-track-heart-0')).toBeNull()
    expect(screen.queryByTestId('music-track-playlist-0')).toBeNull()
    expect(screen.queryByTestId('music-track-dots-0')).toBeNull()
    fireEvent.contextMenu(screen.getByText('Song 1').closest('[data-f]') as HTMLElement)
    expect((await menuLabels())[0]).toBe('Add to favourites')
  })

  it('the artist page has a full screen button while something plays (Jerry 2026-12-18: "samma från artist")', async () => {
    const openFullscreen = vi.fn()
    render(<ArtistView entry={{ name: 'ABBA', refs: [{ id: 'r1', sourceId: 'src-1', name: 'ABBA' }] }} platform="tv" openAlbum={() => {}} openFullscreen={openFullscreen} />)
    expect(screen.queryByTestId('music-artist-fullscreen')).toBeNull()
    act(() => { musicPlayer.play([track('1')], 0) })
    fireEvent.click(await screen.findByTestId('music-artist-fullscreen'))
    expect(openFullscreen).toHaveBeenCalledTimes(1)
  })

  it('queue on TV: OK on a song plays it at once; holding it opens the menu with the rest (Jerry 2026-12-18: "den borde bara spela")', async () => {
    musicPlayer.play([track('1')], 0, 'Album'); for (const id of ['2', '3']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    render(<QueuePanel platform="tv" docked onClose={() => {}} pushLayer={pushLayer} />)
    fireEvent.contextMenu(screen.getByTestId('music-queue-row-1'))
    expect(await menuLabels()).toEqual(['Play now', 'Add to playlist', 'Up', 'Down', 'Remove from queue'])
    expect(screen.queryByTestId('music-queue-play')).toBeNull()
    fireEvent.click(within(screen.getByTestId('tv-glass-menu')).getByText('Remove from queue'))
    await waitFor(() => expect(getPlayerSnapshot().queue.upNext.map((t) => t.id)).toEqual(['2']))
    fireEvent.click(screen.getByTestId('music-queue-row-0'))
    await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('2'))
    expect(screen.queryByTestId('music-queue-play')).toBeNull()
  })

  it('queue on the desktop works the same way: a click plays the song, a right click opens the menu', async () => {
    musicPlayer.play([track('1')], 0, 'Album'); for (const id of ['2', '3']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    render(<QueuePanel platform="desktop" docked onClose={() => {}} pushLayer={pushLayer} />)
    fireEvent.contextMenu(screen.getByTestId('music-queue-row-1'))
    expect(await screen.findByTestId('music-glass-menu')).toBeTruthy()
    expect(screen.queryByTestId('music-queue-play')).toBeNull()
    fireEvent.click(screen.getByTestId('music-queue-row-0'))
    await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('2'))
  })
})
