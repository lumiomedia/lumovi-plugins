import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { MusicStyles } from '../music-styles'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { recordPlay } from '../../library/play-stats'
import { listLocalPlaylists, saveLocalPlaylist, takeFreshPlaylist } from '../../playlists/local-playlists'
import { getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { album, fakeClient, playlist, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const startRadio = vi.fn(async () => true)
vi.mock('../../player/radio', async (orig) => ({ ...(await orig<typeof import('../../player/radio')>()), startRadio: (...a: unknown[]) => startRadio(...(a as [])) }))

import { SearchSection } from '../sections/search-page'
import { StatsSection } from '../sections/stats-page'
import { PlaylistsSection } from '../sections/playlists-page'
import { RadioSection } from '../sections/radio-page'
import { DownloadsSection } from '../sections/downloads-page'
import { AudioSection } from '../sections/audio-page'

const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const nav = () => ({ platform: 'desktop' as const, openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn(), pushLayer: () => () => {} })

beforeEach(() => { __resetScopedStorage(); useFakeAudio(); startRadio.mockClear() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('music sections, step 1', () => {
  it('Search: no sources shows the same empty card as home', () => {
    render(<SearchSection {...nav()} />)
    expect(screen.getByTestId('music-section-search')).toBeTruthy()
    expect(screen.getByTestId('music-empty-card')).toBeTruthy()
  })

  it('Search: typing finds albums and opening one goes to the album', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async () => ({ albums: [album('a9', { title: 'Hamnen' })], tracks: [track('7')] })) }))
    const n = nav()
    render(<SearchSection {...n} />)
    fireEvent.change(screen.getByTestId('music-search'), { target: { value: 'ham' } })
    await waitFor(() => expect(screen.getByTestId('music-album-a9')).toBeTruthy(), { timeout: 2000 })
    fireEvent.click(screen.getByTestId('music-album-a9'))
    expect(n.openAlbum).toHaveBeenCalledWith(expect.objectContaining({ id: 'a9' }))
  })

  it('Stats: top songs, artists and the total; empty without plays', () => {
    const empty = render(<StatsSection {...nav()} />)
    expect(screen.getByTestId('music-stats-empty')).toBeTruthy()
    empty.unmount()
    recordPlay(track('1', { title: 'Hamnen' }), 1); recordPlay(track('1', { title: 'Hamnen' }), 2)
    render(<StatsSection {...nav()} />)
    expect(screen.getByTestId('music-stats-total').textContent).toContain('2')
    expect(screen.getByTestId('music-section-stats').textContent).toContain('Hamnen')
    expect(screen.getByTestId('music-section-stats').textContent).toContain('Lina Holm')
  })

  it('Stats: one play is singular ("1 play", not "1 plays")', () => {
    recordPlay(track('1', { title: 'Hamnen' }), 1); recordPlay(track('2', { title: 'Kajen' }), 2)
    render(<StatsSection {...nav()} />)
    const text = screen.getByTestId('music-section-stats').textContent ?? ''
    expect(text).toMatch(/1 (play|spelning)(?![a-z])/)
    expect(text).not.toMatch(/1 (plays|spelningar)/)
  })

  it('Playlists: the server lists and your own imported ones', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ playlists: vi.fn(async () => [playlist('p1', { title: 'Server list' })]) }))
    saveLocalPlaylist({ title: 'Imported', tracks: [track('1')], origin: 'spotify' })
    const n = nav()
    render(<PlaylistsSection {...n} />)
    await waitFor(() => expect(screen.getAllByText('Server list').length).toBeGreaterThan(0))
    expect(screen.getAllByText('Imported').length).toBeGreaterThan(0)
    fireEvent.click(screen.getByTestId('music-playlist-p1'))
    expect(n.openPlaylist).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
  })

  it('Playlists: "New playlist" makes an empty list of your own and opens it ready to name (Jerry 2026-12-17: "hur skapar jag en playlist?")', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ playlists: vi.fn(async () => []) }))
    const n = nav()
    render(<PlaylistsSection {...n} />)
    fireEvent.click(await screen.findByTestId('music-playlist-new'))
    const mine = listLocalPlaylists()
    expect(mine).toHaveLength(1)
    expect(mine[0]!.title).toBe('New playlist')
    expect(mine[0]!.tracks).toEqual([])
    expect(n.openPlaylist).toHaveBeenCalledWith(expect.objectContaining({ id: mine[0]!.id, sourceId: 'local' }))
    // Albumsidan som öppnas tar emot den nya listan med namnfältet öppet, en gång.
    expect(takeFreshPlaylist(mine[0]!.id)).toBe(true)
    expect(takeFreshPlaylist(mine[0]!.id)).toBe(false)
  })

  it('Playlists: the cards look like the artist cards: round picture, the name, and the song count under it (Jerry 2026-12-18)', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ playlists: vi.fn(async () => [playlist('p1', { title: 'Morning', songCount: 12 })]) }))
    render(<PlaylistsSection {...nav()} />)
    const card = await screen.findByTestId('music-playlist-p1')
    expect((card.querySelector('[data-music-card-art]') as HTMLElement).style.borderRadius).toBe('50%')
    expect(card.textContent).toContain('Morning')
    expect(card.textContent).toContain('12 songs')
  })

  it('Playlists: no sources shows the empty card', () => {
    render(<PlaylistsSection {...nav()} />)
    expect(screen.getByTestId('music-empty-card')).toBeTruthy()
  })

  it('Radio: a station per most played artist starts radio from their top song', async () => {
    recordPlay(track('1', { artist: 'Oskar Berg' }), 1)
    render(<RadioSection {...nav()} />)
    fireEvent.click(screen.getByTestId('music-radio-Oskar Berg'))
    await act(async () => {})
    expect(startRadio).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }), expect.stringContaining('Oskar Berg'))
  })

  it('Radio on TV: the focus ring goes round the round picture, not the card; the line under the heading is TV size (Jerry 2026-12-18)', async () => {
    recordPlay(track('1', { artist: 'Oskar Berg' }), 1)
    __setTvModeForTests(true)
    try {
      render(<RadioSection {...nav()} platform="tv" />)
      const card = screen.getByTestId('music-radio-Oskar Berg')
      expect(card.hasAttribute('data-music-round')).toBe(true)
      expect(card.querySelector('[data-music-round-art]')).toBeTruthy()
      const sub = screen.getByTestId('music-stats')
      expect(parseInt(sub.style.fontSize, 10)).toBeGreaterThanOrEqual(21)
      render(<MusicStyles />)
      const css = document.querySelector('[data-music-styles]')!.textContent ?? ''
      expect(css).toMatch(/\[data-music-round\][^{]*\{[^}]*outline: none/)
      expect(css).toMatch(/\[data-music-round-art\][^{]*\{[^}]*box-shadow: 0 0 0 3px rgb\(var\(--accent-500\)\)/)
    } finally { __setTvModeForTests(false) }
  })

  it('Radio: nothing played or saved says how to get stations', () => {
    render(<RadioSection {...nav()} />)
    expect(screen.getByTestId('music-radio-empty')).toBeTruthy()
  })

  it('Downloads: says when nothing is saved offline', () => {
    render(<DownloadsSection {...nav()} />)
    expect(screen.getByTestId('music-downloads-empty')).toBeTruthy()
  })

  it('Audio: the transition choice changes playback, and play reporting lives here', () => {
    render(<AudioSection {...nav()} />)
    fireEvent.click(screen.getByTestId('music-audio-transition-smart'))
    expect(getPlayerSnapshot().transition).toBe('smart')
    expect(screen.getByTestId('music-audio-transition-smart').getAttribute('aria-checked')).toBe('true')
    expect(screen.getByTestId('music-scrobble')).toBeTruthy()
  })
})
