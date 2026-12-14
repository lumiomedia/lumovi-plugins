import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { MusicHome } from '../music-home'
import { fakeClient, track } from './fake-client'
import { getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { useFakeAudio } from './player-fixture'
import { _resetPoolForTest } from '../../library/pool'
import { toggleFavoriteTrack } from '../../library/favorites'

const SRC = { kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u', id: 'src-1' }
const nav = () => ({ openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn() })
const pool = Array.from({ length: 40 }, (_, i) => track(String(i + 1), { genre: i % 2 ? 'Ambient' : 'Rock', year: 2010 + (i % 3), albumId: `al${i % 4}`, album: `Rec ${i % 4}` }))

beforeEach(() => { __resetScopedStorage(); _resetPoolForTest() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('music home v2', () => {
  useFakeAudio()

  it('shows the song total, the featured album, quick picks, mixes and moods', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-featured')).toBeTruthy())
    expect(screen.getByTestId('music-stats').textContent).toMatch(/4[,\s ]?812/)
    for (const id of ['shuffle', 'random', 'favorites', 'time']) expect(screen.getByTestId(`music-quick-${id}`)).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('music-mix-discover')).toBeTruthy())
    expect(screen.getByTestId('music-mood-calm')).toBeTruthy()
    expect(screen.getByTestId('music-mood-energy')).toBeTruthy()
  })

  it('the featured album plays its songs; the pager moves to the next', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-featured')).toBeTruthy())
    expect(screen.getByTestId('music-featured').textContent).toContain('Album a1')
    fireEvent.click(screen.getByTestId('music-featured-next'))
    expect(screen.getByTestId('music-featured').textContent).toContain('Album a2')
    await waitFor(() => expect(screen.getByTestId('music-featured').textContent).toContain('3 songs'))
    fireEvent.click(screen.getByTestId('music-featured-play'))
    expect(getPlayerSnapshot().queue.current?.title).toBe('Song 1')
  })

  it('Favourites plays the hearted songs; a mix plays its songs', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    await toggleFavoriteTrack(track('7'))
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-quick-favorites').textContent).toContain('1 song'))
    fireEvent.click(screen.getByTestId('music-quick-favorites'))
    expect(getPlayerSnapshot().queue.current?.id).toBe('7')
    await waitFor(() => expect(screen.getByTestId('music-mix-discover')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-mix-discover'))
    expect(getPlayerSnapshot().queue.contextLabel).toBe('Discover')
  })

  it('Random album opens an album from the library', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    const n = nav()
    render(<MusicHome platform="phone" {...n} />)
    await waitFor(() => expect(screen.getByTestId('music-quick-random')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-quick-random'))
    expect(n.openAlbum).toHaveBeenCalled()
  })
})
