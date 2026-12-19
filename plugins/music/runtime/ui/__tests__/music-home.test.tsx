import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setLangForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { SourceError } from '../../model'
import { _resetMusicNavForTest, getMusicNav } from '../music-nav'
import { MusicHome, _resetHomeCacheForTest } from '../music-home'
import { fakeClient, track } from './fake-client'
import { rememberPlayed } from '../recent'
import { getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { useFakeAudio } from './player-fixture'

const SRC = { kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }

beforeEach(() => { __resetScopedStorage(); _resetHomeCacheForTest() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

const nav = () => ({ openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn() })

describe('MusicHome', () => {
  it('home shows empty state when no sources', () => {
    const n = nav()
    render(<MusicHome platform="desktop" {...n} />)
    expect(screen.getByText('Add your music')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-empty-sources'))
    expect(n.openSources).toHaveBeenCalled()
  })

  it('home shows empty state on source error', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    const err = new SourceError('auth', 'The music server rejected the login')
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(async () => { throw err }), newestAlbums: vi.fn(async () => { throw err }), playlists: vi.fn(async () => { throw err }) }))
    const n = nav()
    render(<MusicHome platform="desktop" {...n} />)
    await waitFor(() => expect(screen.getByText('Login required')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-error-sources'))
    expect(n.openSources).toHaveBeenCalled()
  })

  it('home renders newest albums and playlists', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient())
    const n = nav()
    render(<MusicHome platform="tv" {...n} />)
    await waitFor(() => expect(screen.getAllByText('Album a2').length).toBeGreaterThan(0))
    expect(screen.getByText('Recently added')).toBeTruthy()
    expect(screen.getByText('Your playlists')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-album-a1'))
    expect(n.openAlbum).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', sourceId: 'src-1' }))
    fireEvent.click(screen.getByTestId('music-playlist-p1'))
    expect(n.openPlaylist).toHaveBeenCalledWith(expect.objectContaining({ id: 'p1' }))
  })

  it("Lumovi's own playlists come first among the playlists, with the cover of their first song", async () => {
    const { saveLocalPlaylist } = await import('../../playlists/local-playlists')
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    const id = saveLocalPlaylist({ title: 'Imported mix', tracks: [track('1'), track('2')], origin: 'spotify' })
    const n = nav()
    render(<MusicHome platform="desktop" {...n} />)
    const card = await screen.findByTestId(`music-playlist-${id}`)
    expect(card.textContent).toContain('Imported mix')
    expect(card.textContent).toContain('2 songs')
    expect(card.querySelector('img')!.getAttribute('src')).toContain('getCoverArt?id=al-a1')
    const cards = [...document.querySelectorAll('[data-testid^="music-playlist-"]')].map((e) => e.getAttribute('data-testid'))
    expect(cards[0]).toBe(`music-playlist-${id}`)
    fireEvent.click(card)
    expect(n.openPlaylist).toHaveBeenCalledWith(expect.objectContaining({ id, sourceId: 'local' }))
  })

  it('empty rows are hidden', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient({ playlists: vi.fn(async () => []) }))
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    expect(screen.queryByText('Your playlists')).toBeNull()
    expect(screen.queryByText('Continue listening')).toBeNull()
  })

  it('one Sources button opens a menu with All, each source, Add and Manage (no row of chips)', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    saveSource({ ...SRC, id: 'src-2', label: 'Plex' })
    _setClientFactoryForTest(() => fakeClient())
    const n = nav()
    render(<MusicHome platform="desktop" {...n} />)
    expect(screen.queryByTestId('music-chip-src-1')).toBeNull()
    const button = await screen.findByTestId('music-source-menu')
    expect(button.textContent).toContain('Sources')
    fireEvent.click(button)
    const menu = () => screen.getByTestId('music-glass-menu')
    await waitFor(() => expect(menu().textContent).toMatch(/NAS/))
    // Skrivbordets glasmeny: det valda är en markerad rad med bock, inte en textbock.
    expect(menu().querySelector('[aria-selected="true"]')!.textContent).toBe('All')
    expect(menu().textContent).toContain('Plex')
    expect(menu().textContent).toContain('+ Add source')
    fireEvent.click(screen.getByText(/^Plex/))
    expect(screen.getByTestId('music-source-menu').textContent).toContain('Plex')
    fireEvent.click(screen.getByTestId('music-source-menu'))
    fireEvent.click(screen.getByText('Manage sources'))
    expect(n.openSources).toHaveBeenCalled()
  })

  it('search shows matching albums and songs', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    saveSource({ ...SRC, id: 'src-1' })
    const search = vi.fn(async () => ({ albums: [{ id: 'h', sourceId: 'src-1', title: 'Hamnljus', artist: 'Oskar Vik' }], tracks: [] }))
    _setClientFactoryForTest(() => fakeClient({ search }))
    render(<MusicHome platform="desktop" {...nav()} />)
    fireEvent.change(screen.getByTestId('music-search'), { target: { value: 'hamn' } })
    await vi.advanceTimersByTimeAsync(350)
    await waitFor(() => expect(screen.getAllByText('Hamnljus').length).toBeGreaterThan(0))
    expect(search).toHaveBeenCalledWith('hamn', expect.any(Number))
    vi.useRealTimers()
  })
})

describe('Continue listening card', () => {
  afterEach(() => _resetPlayerForTest())
  const seed = () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient())
    useFakeAudio()
    rememberPlayed({ kind: 'album', id: 'a1', sourceId: 'src-1', title: 'Kvällsljus', subtitle: 'Lina Holm' })
  }

  it('clicking the play button plays without opening the album', async () => {
    seed()
    const n = nav()
    render(<MusicHome platform="desktop" {...n} />)
    fireEvent.click(await screen.findByTestId('music-continue-play-a1'))
    await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
    expect(n.openAlbum).not.toHaveBeenCalled()
  })

  it('the play button turns into Pause while that album plays, and pauses it (Jerry 2026-12-19)', async () => {
    seed()
    render(<MusicHome platform="tv" {...nav()} />)
    const btn = () => screen.getByTestId('music-continue-play-a1')
    await screen.findByTestId('music-continue-play-a1')
    expect(btn().getAttribute('aria-label')).toBe('Play')
    fireEvent.click(btn())
    await waitFor(() => expect(btn().getAttribute('aria-label')).toBe('Pause'))
    fireEvent.click(btn())
    await waitFor(() => expect(getPlayerSnapshot().playing).toBe(false))
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    expect(btn().getAttribute('aria-label')).toBe('Play')
    _resetPlayerForTest()
  })

  it('Enter on the play button plays without opening the album', async () => {
    seed()
    const n = nav()
    render(<MusicHome platform="tv" {...n} />)
    const btn = await screen.findByTestId('music-continue-play-a1')
    fireEvent.keyDown(btn, { key: 'Enter' })
    fireEvent.keyUp(btn, { key: 'Enter' })
    await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
    expect(n.openAlbum).not.toHaveBeenCalled()
  })
})

describe('home details', () => {
  afterEach(() => { _resetPlayerForTest(); __setLangForTests('en') })

  it('song counts in the sources menu follow the app language', async () => {
    __setLangForTests('sv')
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient())
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-stats').textContent).toContain(`4${'\u00a0'}812`))
    fireEvent.click(screen.getByTestId('music-source-menu'))
    expect(screen.getByTestId('music-glass-menu').textContent).toContain(`NAS · 4${'\u00a0'}812`)
  })

  it('search shows the source error when every source fails', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    const err = new SourceError('unreachable', 'Could not reach the music server')
    _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async () => { throw err }) }))
    render(<MusicHome platform="desktop" {...nav()} />)
    fireEvent.change(screen.getByTestId('music-search'), { target: { value: 'hamn' } })
    await waitFor(() => expect(screen.getByText('Can’t reach the server')).toBeTruthy(), { timeout: 2000 })
    expect(screen.queryByText('Nothing found')).toBeNull()
  })

  it('a source that timed out and then answers: the error goes away and the home loads by itself (Jerry 2026-12-19)', async () => {
    const { _setSourceDeadlineForTest, _resetSourceHealthForTest } = await import('../../sources/deadline')
    _setSourceDeadlineForTest(30, 10)
    try {
      saveSource({ ...SRC, id: 'src-1' })
      let wake!: () => void
      const slow = new Promise<void>((r) => { wake = r })
      let first = true
      const base = fakeClient()
      _setClientFactoryForTest(() => fakeClient({
        newestAlbums: vi.fn(async (n: number) => { if (first) { await slow } return base.newestAlbums(n) }),
        playlists: vi.fn(async () => { if (first) { await slow } return base.playlists() }),
      }))
      render(<MusicHome platform="desktop" {...nav()} />)
      await waitFor(() => expect(screen.getByTestId('music-error-retry')).toBeTruthy(), { timeout: 2000 })
      first = false
      await act(async () => { wake() })
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy(), { timeout: 2000 })
      expect(screen.queryByTestId('music-error-retry')).toBeNull()
    } finally { _setSourceDeadlineForTest(null); _resetSourceHealthForTest() }
  })

  it('TV focus starts on the first Continue card when there is one', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient())
    rememberPlayed({ kind: 'album', id: 'a1', sourceId: 'src-1', title: 'Kvällsljus', subtitle: 'Lina Holm' })
    render(<MusicHome platform="tv" {...nav()} />)
    const card = await screen.findByTestId('music-continue-a1')
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    expect(card.hasAttribute('data-init')).toBe(true)
    expect(document.querySelectorAll('[data-init]')).toHaveLength(1)
  })

  it('TV focus starts on the first playlist when there are only playlists', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient({ newestAlbums: vi.fn(async () => []) }))
    render(<MusicHome platform="tv" {...nav()} />)
    const p = await screen.findByTestId('music-playlist-p1')
    expect(p.hasAttribute('data-init')).toBe(true)
  })

  it('row cards carry the app card classes, so the glare and the VHS case follow the app settings', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient())
    const n = nav()
    render(<MusicHome platform="desktop" {...n} />)
    const card = await screen.findByTestId('music-album-a1')
    expect(card.className).toBe('group')
    const box = card.firstElementChild as HTMLElement
    expect(box.className).toBe('vhs-box')
    expect(box.querySelector('.vhs-spine > span')?.textContent).toBe('Album a1')
    expect(box.querySelector('.poster-card-radius img')).toBeTruthy()
    // Skrivbordet: versalraden först, sedan titeln — som appens radkort.
    const caption = card.querySelector('[data-music-card-caption]')!
    expect((caption.children[0] as HTMLElement).style.textTransform).toBe('uppercase')
    expect(caption.children[1]!.textContent).toBe('Album a1')
  })

  it('with the menu around the page, a row has Show all that goes to its section', async () => {
    saveSource({ ...SRC, id: 'src-1' })
    _setClientFactoryForTest(() => fakeClient())
    const n = nav()
    render(<MusicHome platform="desktop" framed {...n} />)
    await screen.findByTestId('music-album-a1')
    fireEvent.click(screen.getAllByTestId('music-show-all')[0]!)
    expect(getMusicNav().section).toBe('albums')
    _resetMusicNavForTest()
  })
})
