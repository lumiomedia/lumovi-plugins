import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer } from '../../player/engine'
import { isFavoriteAlbum, isFavoriteTrack } from '../../library/favorites'
import { AlbumView } from '../album-view'
import { MusicToast } from '../toast'
import { fakeClient, track } from './fake-client'

const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const pushLayer = () => () => {}
const songs = [
  track('1', { title: 'Första snön', suffix: 'flac', bitDepth: 24, sampleRate: 96000, sizeBytes: 100_000_000 }),
  track('2', { title: 'Kvällsljus', sizeBytes: 112_000_000 }),
  track('3', { title: 'Gator i november', sizeBytes: 100_000_000 }),
]

beforeEach(() => { __resetScopedStorage(); saveSource(SRC); _setClientFactoryForTest(() => fakeClient({ album: vi.fn(async (id: string) => ({ album: { id, sourceId: 'src-1', title: 'Kvällsljus', artist: 'Lina Holm', year: 2024 }, tracks: songs })) })) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); vi.restoreAllMocks() })

const view = (platform: 'desktop' | 'phone' | 'tv' = 'desktop') => render(<><AlbumView kind="album" id="a1" sourceId="src-1" platform={platform} pushLayer={pushLayer} /><MusicToast /></>)

describe('album v2', () => {
  it('on the desktop the cover fills the top of the page; without a cover the old header stays', async () => {
    view()
    await waitFor(() => expect(screen.getByText('Gator i november')).toBeTruthy())
    expect(screen.queryByTestId('music-album-hero')).toBeNull()
    cleanup()
    _setClientFactoryForTest(() => fakeClient())
    view()
    await waitFor(() => expect(screen.getByTestId('music-album-hero')).toBeTruthy())
    expect(screen.getByTestId('music-album-hero').innerHTML).toContain('getCoverArt?id=al-a1')
    cleanup()
    view('tv')
    await waitFor(() => expect(screen.getByTestId('music-play-all')).toBeTruthy())
    expect(screen.queryByTestId('music-album-hero')).toBeNull()
  })

  it('the header shows the format of the album', async () => {
    view()
    await waitFor(() => expect(screen.getByText('Gator i november')).toBeTruthy())
    expect(screen.getByTestId('music-album-meta').textContent).toContain('FLAC 24/96')
  })

  it('on the phone radio lives in the … menu so the action row fits the screen', async () => {
    view('phone')
    await waitFor(() => expect(screen.getByTestId('music-album-more')).toBeTruthy())
    expect(screen.queryByTestId('music-radio')).toBeNull()
    expect(screen.getByTestId('music-shuffle')).toBeTruthy()
  })

  it('a heart per song saves it without playing the row', async () => {
    const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
    view()
    await waitFor(() => expect(screen.getByTestId('music-track-heart-1')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-heart-1'))
    expect(isFavoriteTrack(songs[1]!)).toBe(true)
    expect(screen.getByTestId('music-track-heart-1').getAttribute('aria-pressed')).toBe('true')
    expect(play).not.toHaveBeenCalled()
  })

  it('the album heart saves the album and says so', async () => {
    view()
    await waitFor(() => expect(screen.getByTestId('music-album-heart')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-album-heart'))
    expect(isFavoriteAlbum({ id: 'a1', sourceId: 'src-1', title: 'Kvällsljus', artist: 'Lina Holm' })).toBe(true)
    expect((await screen.findByTestId('music-toast')).textContent).toBe('Saved in Favourites')
  })

  it('find in the album filters the list; a found row plays from its place in the album; × clears', async () => {
    const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
    view()
    await waitFor(() => expect(screen.getByTestId('music-album-find')).toBeTruthy())
    fireEvent.change(screen.getByTestId('music-album-find'), { target: { value: 'NOVEMBER' } })
    expect(screen.queryByText('Första snön')).toBeNull()
    fireEvent.click(screen.getByText('Gator i november'))
    expect(play).toHaveBeenCalledWith(songs, 2, 'Kvällsljus')
    fireEvent.click(screen.getByTestId('music-album-find-clear'))
    expect(screen.getByText('Första snön')).toBeTruthy()
  })

  it('the download button shows the album size', async () => {
    view()
    await waitFor(() => expect(screen.getByTestId('music-download')).toBeTruthy())
    expect(screen.getByTestId('music-download').textContent).toContain('312 MB')
  })

  it('the … menu adds the whole album to the queue', async () => {
    const dispatch = vi.spyOn(musicPlayer, 'dispatch').mockImplementation(() => {})
    view()
    await waitFor(() => expect(screen.getByTestId('music-album-more')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-album-more'))
    fireEvent.click(await screen.findByText('Add to queue'))
    expect(dispatch).toHaveBeenCalledTimes(3)
  })
})
