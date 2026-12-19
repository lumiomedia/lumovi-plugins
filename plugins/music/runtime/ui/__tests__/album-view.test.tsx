import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer } from '../../player/engine'
import { AlbumView } from '../album-view'
import { createLocalPlaylist, getLocalPlaylist, listLocalPlaylists, markFreshPlaylist } from '../../playlists/local-playlists'
import { fakeClient, track } from './fake-client'

const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const pushLayer = () => () => {}
// Rename och Remove ligger i ⋯-menyn, inte som en egen knapprad (Jerry 2026-12-18: "så blir det renare").
const fromMore = async (label: string) => { fireEvent.click(await screen.findByTestId('music-album-more')); const menus = await screen.findAllByTestId('music-glass-menu'); fireEvent.click(within(menus.at(-1)!).getByText(label)) }

beforeEach(() => { __resetScopedStorage(); saveSource(SRC) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); vi.restoreAllMocks() })

describe('AlbumView', () => {
  it('shows header and tracks', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    expect(screen.getByText('Album a1')).toBeTruthy()
    expect(screen.getByText('ALBUM')).toBeTruthy()
    expect(screen.getByTestId('music-album-meta').textContent).toContain('Lina Holm')
    expect(screen.getByText(/2024 · 3 songs · 10 min/)).toBeTruthy()
  })

  it('album click on track plays from that index', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-2'))
    expect(play).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: '1' })]), 2, 'Album a1')
    fireEvent.click(screen.getByTestId('music-play-all'))
    expect(play).toHaveBeenLastCalledWith(expect.any(Array), 0, 'Album a1')
  })

  it('renders track without duration and cover', async () => {
    _setClientFactoryForTest(() => fakeClient({ album: vi.fn(async () => ({ album: { id: 'a9', sourceId: 'src-1', title: 'Bare', artist: 'X' }, tracks: [track('1', { durationSec: undefined, coverId: undefined })] })) }))
    render(<AlbumView kind="album" id="a9" sourceId="src-1" platform="phone" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 1')).toBeTruthy())
    expect(screen.getByTestId('music-track-0').textContent).toContain('–:–')
    expect(screen.getAllByTestId('music-cover-placeholder').length).toBeGreaterThan(0)
  })

  it('dots menu offers play next and enqueue', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const dispatch = vi.spyOn(musicPlayer, 'dispatch').mockImplementation(() => {})
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-dots-1'))
    const menu = await screen.findByTestId('music-glass-menu')
    expect(menu.textContent).toContain('Play next')
    expect(menu.textContent).toContain('Add to queue')
    fireEvent.click(screen.getByText('Add to queue'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'enqueue', track: expect.objectContaining({ id: '2' }) })
  })

  it('a song or the whole album goes into a new playlist named after it, or into one of your own', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-dots-1'))
    fireEvent.click(await screen.findByText('Add to playlist'))
    fireEvent.click(await screen.findByText('New playlist…'))
    // Namnet går att välja; förifyllt med låtens namn (Jerry 2026-12-17: "vill kunna sätta namn").
    const name = await screen.findByTestId('music-new-playlist-name') as HTMLInputElement
    expect(name.value).toBe('Song 2')
    fireEvent.change(name, { target: { value: 'Song 2' } })
    fireEvent.click(screen.getByTestId('music-new-playlist-save'))
    await waitFor(() => expect(listLocalPlaylists()).toHaveLength(1))
    const mine = listLocalPlaylists()[0]!
    expect(mine.title).toBe('Song 2')
    expect(mine.tracks.map((t) => t.id)).toEqual(['2'])
    // Nästa låt läggs i den egna listan.
    fireEvent.click(screen.getByTestId('music-track-dots-2'))
    fireEvent.click(await screen.findByText('Add to playlist'))
    const pick = await waitFor(() => { const m = screen.getAllByTestId('music-glass-menu').at(-1)!; const row = within(m).getByText('Song 2'); return row })
    fireEvent.click(pick)
    await waitFor(() => expect(listLocalPlaylists()[0]!.tracks.map((t) => t.id)).toEqual(['2', '3']))
  })

  it('your own playlist can be renamed (Jerry 2026-12-17: "fixa namnbyte av playlists")', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const id = createLocalPlaylist('Song 2', [track('2')])
    render(<AlbumView kind="playlist" id={id} sourceId="local" platform="desktop" pushLayer={pushLayer} />)
    expect(screen.queryByTestId('music-playlist-rename')).toBeNull()
    await fromMore('Rename')
    const field = screen.getByTestId('music-playlist-rename-field') as HTMLInputElement
    expect(field.value).toBe('Song 2')
    fireEvent.change(field, { target: { value: '  Kvällslistan ' } })
    fireEvent.click(screen.getByTestId('music-playlist-rename-save'))
    expect(getLocalPlaylist(id)!.title).toBe('Kvällslistan')
    await waitFor(() => expect(screen.queryByTestId('music-playlist-rename-field')).toBeNull())
    // Ett tomt namn sparas inte.
    await fromMore('Rename')
    fireEvent.change(screen.getByTestId('music-playlist-rename-field'), { target: { value: '   ' } })
    fireEvent.click(screen.getByTestId('music-playlist-rename-save'))
    expect(getLocalPlaylist(id)!.title).toBe('Kvällslistan')
  })

  it('a playlist just made from the Playlists page opens empty with its name field ready', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const id = createLocalPlaylist('New playlist', [])
    markFreshPlaylist(id)
    render(<AlbumView kind="playlist" id={id} sourceId="local" platform="desktop" pushLayer={pushLayer} />)
    const field = await screen.findByTestId('music-playlist-rename-field') as HTMLInputElement
    expect(field.value).toBe('New playlist')
    fireEvent.change(field, { target: { value: 'Natt' } })
    fireEvent.click(screen.getByTestId('music-playlist-rename-save'))
    expect(getLocalPlaylist(id)!.title).toBe('Natt')
  })

  it('your own playlist has an "Add songs" search: a hit is added with one press and shows up in the list (Jerry 2026-12-17)', async () => {
    _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async () => ({ albums: [], tracks: [track('41', { title: 'Into My Arms' })] })) }))
    const id = createLocalPlaylist('Mine', [track('2')])
    render(<AlbumView kind="playlist" id={id} sourceId="local" platform="desktop" pushLayer={pushLayer} />)
    fireEvent.change(await screen.findByTestId('music-playlist-add-search'), { target: { value: 'into' } })
    fireEvent.click(await screen.findByTestId('music-playlist-add-41', {}, { timeout: 2000 }))
    expect(getLocalPlaylist(id)!.tracks.map((t) => t.id)).toEqual(['2', '41'])
    await waitFor(() => expect(screen.getAllByText('Into My Arms').length).toBeGreaterThan(1))
  })

  it('on TV holding a row opens its menu without playing it (the row has no dots there)', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.contextMenu(screen.getByTestId('music-track-0'))
    expect(await screen.findByTestId('tv-glass-menu')).toBeTruthy()
    expect(play).not.toHaveBeenCalled()
  })

  it('a full screen button stands in the action row whenever something plays, and opens Now Playing as it opens (Jerry 2026-12-18: "ingen helskärmsknapp som tar en till coverflow")', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const openLyrics = vi.fn()
    const openFullscreen = vi.fn()
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} openLyrics={openLyrics} openFullscreen={openFullscreen} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    expect(screen.queryByTestId('music-album-fullscreen')).toBeNull()
    // En låt från ett annat album räcker.
    act(() => { musicPlayer.play([track('77')], 0) })
    fireEvent.click(await screen.findByTestId('music-album-fullscreen'))
    expect(openFullscreen).toHaveBeenCalledTimes(1)
    expect(openLyrics).not.toHaveBeenCalled()
  })

  it('TV: right from the last button in the action row goes to Find, not down to the lyrics card (the page jumped, Jerry 2026-12-18)', async () => {
    const { _resetPlayerForTest } = await import('../../player/engine')
    _resetPlayerForTest()
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} openFullscreen={() => {}} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    const find = '[data-testid="music-album-find"]'
    expect(screen.getByTestId('music-album-more').getAttribute('data-f-right')).toBe(find)
    act(() => { musicPlayer.play([track('77')], 0) })
    await screen.findByTestId('music-album-fullscreen')
    expect(screen.getByTestId('music-album-fullscreen').getAttribute('data-f-right')).toBe(find)
    expect(screen.getByTestId('music-album-more').getAttribute('data-f-right')).toBe('[data-testid="music-album-fullscreen"]')
    // Tangentbordet kommer på OK, inte när fokus landar i fältet.
    expect((screen.getByTestId('music-album-find') as HTMLInputElement).readOnly).toBe(true)
  })

  it('TV: the button row is one chain from Play to Find and back; down from any of them is the first song; down from the last song is the player (Jerry 2026-12-19)', async () => {
    const { _resetPlayerForTest } = await import('../../player/engine')
    _resetPlayerForTest()
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    const sel = (id: string) => `[data-testid="${id}"]`
    const row = ['music-play-all', 'music-shuffle', 'music-album-heart', 'music-download', 'music-album-more', 'music-album-find']
    row.forEach((id, i) => {
      const el = screen.getByTestId(id)
      expect(el.getAttribute('data-f-right')).toBe(row[i + 1] ? sel(row[i + 1]!) : null)
      expect(el.getAttribute('data-f-left')).toBe(i > 0 ? sel(row[i - 1]!) : null)
      expect(el.getAttribute('data-f-down')).toBe(sel('music-track-0'))
    })
    expect(screen.getByTestId('music-track-2').getAttribute('data-f-down')).toBe('[data-music-mini-bar] [data-testid="music-mini-toggle"]')
    expect(screen.getByTestId('music-track-1').hasAttribute('data-f-down')).toBe(false)
    // Filtrerat: ▾ går till den första låten som syns.
    fireEvent.change(screen.getByTestId('music-album-find'), { target: { value: 'Song 2' } })
    await waitFor(() => expect(screen.getByTestId('music-play-all').getAttribute('data-f-down')).toBe(sel('music-track-1')))
    expect(screen.getByTestId('music-track-1').getAttribute('data-f-down')).toBe('[data-music-mini-bar] [data-testid="music-mini-toggle"]')
  })

  it.each(['tv', 'desktop'] as const)('%s: Play turns into Pause once the album plays, and Pause pauses (Jerry 2026-12-19)', async (platform) => {
    const { _resetPlayerForTest } = await import('../../player/engine')
    const { useFakeAudio } = await import('./player-fixture')
    _resetPlayerForTest()
    useFakeAudio()
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform={platform} pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    const btn = () => screen.getByTestId('music-play-all')
    expect(btn().getAttribute('aria-label')).toBe('Play')
    await act(async () => { fireEvent.click(btn()) })
    await waitFor(() => expect(btn().getAttribute('aria-label')).toBe('Pause'))
    expect(btn().textContent).toContain('Pause')
    await act(async () => { fireEvent.click(btn()) })
    await waitFor(() => expect(btn().getAttribute('aria-label')).toBe('Play'))
    // Pausat, inte omstartat: samma låt står kvar.
    const { getPlayerSnapshot } = await import('../../player/engine')
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    expect(getPlayerSnapshot().playing).toBe(false)
    _resetPlayerForTest()
  })

  it('no separate Radio button: radio lives in the ⋯ menu (Jerry 2026-12-18)', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    expect(screen.queryByTestId('music-radio')).toBeNull()
    fireEvent.click(screen.getByTestId('music-album-more'))
    expect(within(await screen.findByTestId('tv-glass-menu')).getByText('Start radio')).toBeTruthy()
  })

  it('phone: every song row has its heart', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    expect(screen.getByTestId('music-track-heart-0').getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByTestId('music-track-heart-2')).toBeTruthy()
  })

  it('phone opens the same glass menu at the button, not a bottom sheet', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-dots-0'))
    expect((await screen.findByTestId('music-glass-menu')).textContent).toContain('Play next')
    expect(screen.queryByTestId('music-track-sheet')).toBeNull()
    expect(screen.queryByTestId('tv-glass-menu')).toBeNull()
  })

  describe('the look on TV (Jerry 2026-12-13: "very empty", small titles)', () => {
    const open = async () => {
      _setClientFactoryForTest(() => fakeClient())
      render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    }

    it("the album's own cover is the page backdrop — a tiny (24 px) copy scaled up, no CSS blur on TV", async () => {
      await open()
      const backdrop = screen.getByTestId('music-backdrop')
      const image = backdrop.firstElementChild as HTMLElement
      expect(image.style.backgroundImage).toContain('getCoverArt?id=al-a1&size=24')
      // A full-screen CSS blur is too heavy for the Mi Box; the upscaling is the blur.
      expect(image.style.filter).toBe('')
      expect(backdrop.getAttribute('aria-hidden')).toBe('true')
    })

    it('desktop blurs the backdrop properly', async () => {
      _setClientFactoryForTest(() => fakeClient())
      render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
      expect((screen.getByTestId('music-backdrop').firstElementChild as HTMLElement).style.filter).toContain('blur')
    })

    it('the phone has no backdrop', async () => {
      _setClientFactoryForTest(() => fakeClient())
      render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
      expect(screen.queryByTestId('music-backdrop')).toBeNull()
    })

    it('every song is its own grey row with air between, in the TV text sizes', async () => {
      await open()
      const row = screen.getByTestId('music-track-0')
      expect(row.style.background).not.toBe('')
      expect(row.style.minHeight).toBe('76px')
      expect((row.parentElement as HTMLElement).style.gap).toBe('10px')
      expect(screen.getByText('Song 1').style.fontSize).toBe('30px')
      expect(screen.getByText('ALBUM').style.fontSize).toBe('19px')
      expect(screen.getByTestId('music-album-meta').style.fontSize).toBe('23px')
    })
  })

  describe('radio', () => {
    it('the Radio button starts a radio on the first song, with songs like it after', async () => {
      const similar = vi.fn(async () => [track('8'), track('9')])
      _setClientFactoryForTest(() => fakeClient({ similar }))
      const playRadio = vi.spyOn(musicPlayer, 'playRadio').mockImplementation(() => {})
      render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
      fireEvent.click(screen.getByTestId('music-album-more'))
      fireEvent.click(within(await screen.findByTestId('tv-glass-menu')).getByText('Start radio'))
      await waitFor(() => expect(playRadio).toHaveBeenCalled())
      expect(playRadio.mock.calls[0]![0].map((t) => t.id)).toEqual(['1', '8', '9'])
      expect(playRadio.mock.calls[0]![1]).toBe('Radio: Song 1')
      expect(similar).toHaveBeenCalledWith('1', expect.any(Number))
    })

    it('says so when the server has no similar songs, and plays nothing', async () => {
      _setClientFactoryForTest(() => fakeClient())
      const playRadio = vi.spyOn(musicPlayer, 'playRadio').mockImplementation(() => {})
      render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
      fireEvent.click(screen.getByTestId('music-album-more'))
      fireEvent.click(within(await screen.findByTestId('tv-glass-menu')).getByText('Start radio'))
      expect(await screen.findByText('No similar songs found')).toBeTruthy()
      expect(playRadio).not.toHaveBeenCalled()
    })

    it('a song\'s menu can start a radio on that song', async () => {
      _setClientFactoryForTest(() => fakeClient({ similar: async () => [track('9')] }))
      const playRadio = vi.spyOn(musicPlayer, 'playRadio').mockImplementation(() => {})
      render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
      fireEvent.contextMenu(screen.getByTestId('music-track-1'))
      fireEvent.click(await screen.findByText('Start radio'))
      await waitFor(() => expect(playRadio).toHaveBeenCalled())
      expect(playRadio.mock.calls[0]![0].map((t) => t.id)).toEqual(['2', '9'])
    })
  })

  describe("one of Lumovi's own playlists", () => {
    it('is read from the device, plays like any playlist, and can be removed', async () => {
      const { saveLocalPlaylist, listLocalPlaylists } = await import('../../playlists/local-playlists')
      const client = fakeClient()
      _setClientFactoryForTest(() => client)
      const id = saveLocalPlaylist({ title: 'Imported mix', tracks: [track('1'), track('2')] })
      const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
      const onClose = vi.fn()
      render(<AlbumView kind="playlist" id={id} sourceId="local" platform="desktop" pushLayer={pushLayer} onClose={onClose} />)
      expect(await screen.findByText('Imported mix')).toBeTruthy()
      expect(client.playlist).not.toHaveBeenCalled()
      fireEvent.click(screen.getByTestId('music-track-1'))
      expect(play.mock.calls[0]![0].map((t) => t.id)).toEqual(['1', '2'])
      expect(play.mock.calls[0]![1]).toBe(1)
      // Removing asks first.
      expect(screen.queryByTestId('music-playlist-remove')).toBeNull()
      await fromMore('Remove playlist')
      expect(listLocalPlaylists().length).toBe(1)
      fireEvent.click(screen.getByTestId('music-playlist-remove-confirm'))
      expect(listLocalPlaylists().length).toBe(0)
      expect(onClose).toHaveBeenCalled()
    })

    it("a server's playlist has no remove button", async () => {
      _setClientFactoryForTest(() => fakeClient())
      render(<AlbumView kind="playlist" id="p1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
      await waitFor(() => expect(screen.getByText('PLAYLIST')).toBeTruthy())
      expect(screen.queryByTestId('music-playlist-remove')).toBeNull()
    })

    it('one that is gone says so instead of loading for ever', async () => {
      _setClientFactoryForTest(() => fakeClient())
      render(<AlbumView kind="playlist" id="lp-gone" sourceId="local" platform="desktop" pushLayer={pushLayer} />)
      expect(await screen.findByText('The server answered with an error')).toBeTruthy()
    })
  })

  it('playlist loads through playlist()', async () => {
    const client = fakeClient()
    _setClientFactoryForTest(() => client)
    render(<AlbumView kind="playlist" id="p1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('PLAYLIST')).toBeTruthy())
    expect(client.playlist).toHaveBeenCalledWith('p1')
  })
})
