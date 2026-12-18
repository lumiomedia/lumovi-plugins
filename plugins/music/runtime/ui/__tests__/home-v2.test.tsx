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
import { _browseBackdropForTest, _focusBackdropForTest, _resetBackdropForTest } from '../backdrop-store'
import { _resetSourceHealthForTest, _setSourceDeadlineForTest } from '../../sources/deadline'

const SRC = { kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u', id: 'src-1' }
const nav = () => ({ openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn() })
const pool = Array.from({ length: 40 }, (_, i) => track(String(i + 1), { genre: i % 2 ? 'Ambient' : 'Rock', year: 2010 + (i % 3), albumId: `al${i % 4}`, album: `Rec ${i % 4}` }))

beforeEach(() => { __resetScopedStorage(); _resetPoolForTest() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest(); _resetBackdropForTest(); _setSourceDeadlineForTest(null); _resetSourceHealthForTest() })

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

  it('TV: the pager sits on the same row as Play album, so no empty row is left under the hero (Jerry 2026-12-18)', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    render(<MusicHome platform="tv" framed {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-featured-next')).toBeTruthy())
    const row = screen.getByTestId('music-featured-play').parentElement!
    expect(row.contains(screen.getByTestId('music-featured-next'))).toBe(true)
    // Fjärrens höger från View album når pilarna i stället för att hoppa ner i nästa rad.
    expect(screen.getByTestId('music-featured-view').getAttribute('data-f-right')).toBe('[data-testid="music-featured-prev"]')
  })

  it('Add to queue says Added to queue once done, and a second press takes the album out of the queue again (Jerry 2026-12-18)', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    const { musicPlayer } = await import('../../player/engine')
    musicPlayer.play([track('900')], 0, 'Other')
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-featured').textContent).toContain('3 songs'))
    const btn = () => screen.getByTestId('music-featured-queue')
    expect(btn().textContent).toBe('Add to queue')
    fireEvent.click(btn())
    await waitFor(() => expect(btn().textContent).toBe('Added to queue'))
    expect(getPlayerSnapshot().queue.upNext.length).toBe(3)
    fireEvent.click(btn())
    await waitFor(() => expect(btn().textContent).toBe('Add to queue'))
    expect(getPlayerSnapshot().queue.upNext.length).toBe(0)
    expect(getPlayerSnapshot().queue.current?.id).toBe('900')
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
    await waitFor(() => expect(screen.getByTestId('music-quick-favorites').textContent).toBe("Favourites"))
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

  it('stepping the hero puts that album in focus for the background; leaving the home lets it go', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ randomSongs: vi.fn(async () => pool) }))
    const view = render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-featured')).toBeTruthy())
    // Bara att stå där färgar inte över musiken …
    expect(_focusBackdropForTest()).toBeNull()
    fireEvent.click(screen.getByTestId('music-featured-next'))
    // … men ett album man bläddrat fram gör det.
    await waitFor(() => expect(_focusBackdropForTest()).not.toBeNull())
    view.unmount()
    expect(_focusBackdropForTest()).toBeNull()
    expect(_browseBackdropForTest()).toBeNull()
  })

  it('Shuffle all starts with the sources that answered instead of waiting for one that never does', async () => {
    _setSourceDeadlineForTest(2000, 40)
    saveSource(SRC)
    saveSource({ ...SRC, id: 'src-2', label: 'Away', url: 'http://away.local:4533' })
    _setClientFactoryForTest((src) => fakeClient({ randomSongs: vi.fn(src.id === 'src-2' ? () => new Promise<typeof pool>(() => {}) : async () => pool) }))
    render(<MusicHome platform="desktop" {...nav()} />)
    const quick = await screen.findByTestId('music-quick-shuffle')
    fireEvent.click(quick)
    await waitFor(() => expect(getPlayerSnapshot().queue.current).not.toBeNull(), { timeout: 1000 })
  })
})
