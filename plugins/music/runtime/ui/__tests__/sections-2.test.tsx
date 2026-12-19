import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { ALBUM_PAGE } from '../../library/catalog'
import { album, fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'
import { AlbumsSection } from '../sections/albums-page'
import { ArtistsSection } from '../sections/artists-page'
import { SongsSection } from '../sections/songs-page'
import { ArtistView } from '../artist-view'

const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const nav = () => ({ platform: 'desktop' as const, openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn(), openArtist: vi.fn(), pushLayer: () => () => {} })

beforeEach(() => { vi.stubGlobal('IntersectionObserver', undefined); /* knappen, inte rullmarkören: testmiljön rullar inte */ __resetScopedStorage(); useFakeAudio() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('music sections, step 2', () => {
  it('no sources: Albums, Artists and Songs show the empty card', () => {
    for (const S of [AlbumsSection, ArtistsSection, SongsSection]) {
      const v = render(<S {...nav()} />)
      expect(screen.getByTestId('music-empty-card')).toBeTruthy()
      v.unmount()
    }
  })

  it('Albums: a grid, and Load more fetches the next page', async () => {
    saveSource(SRC)
    const albums = vi.fn(async (offset: number) => (offset === 0 ? Array.from({ length: ALBUM_PAGE }, (_, i) => album(`a${i}`, { title: `A ${String(i).padStart(2, '0')}` })) : [album('z1', { title: 'Zz' })]))
    _setClientFactoryForTest(() => fakeClient({ albums }))
    const n = nav()
    render(<AlbumsSection {...n} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a0')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-albums-more'))
    await waitFor(() => expect(screen.getByTestId('music-album-z1')).toBeTruthy())
    expect(albums).toHaveBeenLastCalledWith(ALBUM_PAGE, ALBUM_PAGE)
    expect(screen.queryByTestId('music-albums-more')).toBeNull()
    fireEvent.click(screen.getByTestId('music-album-a0'))
    expect(n.openAlbum).toHaveBeenCalledWith(expect.objectContaining({ id: 'a0' }))
  })

  it('Albums: a source that timed out is asked again from its start on Load more, not skipped ahead', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://a', user: 'u' })
    const calls: number[] = []
    let first = true
    _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async (offset: number) => {
      calls.push(offset)
      if (first) { first = false; throw new Error('timeout') }
      return [album('late1', { title: 'Late' })]
    }) }))
    render(<AlbumsSection {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-albums-more')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-albums-more'))
    await waitFor(() => expect(screen.getByTestId('music-album-late1')).toBeTruthy())
    expect(calls).toEqual([0, 0])
  })

  it('Albums: a source that never answers does not keep the list asking for more', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://a', user: 'u' })
    saveSource({ id: 'src-2', kind: 'subsonic', label: 'Gone', url: 'http://b', user: 'u' })
    const gone = vi.fn(async () => { throw new Error('unreachable') })
    _setClientFactoryForTest((s) => fakeClient({ albums: s.id === 'src-2' ? gone : vi.fn(async () => [album('only', { title: 'Only' })]) }))
    render(<AlbumsSection {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-album-only')).toBeTruthy())
    // Gone har kvar sin plats, så en fråga till är rimlig — men ger den inget nytt är listan slut.
    fireEvent.click(screen.getByTestId('music-albums-more'))
    await waitFor(() => expect(screen.queryByTestId('music-albums-more')).toBeNull())
    expect(gone).toHaveBeenCalledTimes(2)
  })

  it('Albums: a source that cannot list is passed over quietly (no "Couldn\'t reach" line)', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumsSection {...nav()} />)
    await waitFor(() => expect(screen.queryByTestId('music-albums-loading')).toBeNull())
    expect(screen.queryByTestId('music-missing-sources')).toBeNull()
    expect(document.body.textContent).not.toContain('reach')
  })

  it('Artists: A–Z list; picking one opens the artist', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ artists: vi.fn(async () => [{ id: 'r2', sourceId: 'src-1', name: 'Björk' }, { id: 'r1', sourceId: 'src-1', name: 'ABBA', albumCount: 3 }]) }))
    const n = nav()
    render(<ArtistsSection {...n} />)
    await waitFor(() => expect(screen.getByTestId('music-artist-ABBA')).toBeTruthy())
    const names = [...document.querySelectorAll('[data-testid^="music-artist-"]')].map((e) => e.getAttribute('data-testid'))
    expect(names).toEqual(['music-artist-ABBA', 'music-artist-Björk'])
    fireEvent.click(screen.getByTestId('music-artist-ABBA'))
    expect(n.openArtist).toHaveBeenCalledWith(expect.objectContaining({ name: 'ABBA' }))
  })

  it('Artist page: top songs play, albums open', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ artistAlbums: vi.fn(async () => [album('al9', { title: 'Arrival' })]), topSongs: vi.fn(async () => [track('1'), track('2')]) }))
    const n = nav()
    render(<ArtistView entry={{ name: 'ABBA', refs: [{ id: 'r1', sourceId: 'src-1', name: 'ABBA' }] }} platform="desktop" openAlbum={n.openAlbum} />)
    await waitFor(() => expect(screen.getByTestId('music-artist-view').textContent).toContain('Arrival'))
    fireEvent.click(screen.getByTestId('music-artist-play'))
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    fireEvent.click(screen.getByTestId('music-album-al9'))
    expect(n.openAlbum).toHaveBeenCalledWith(expect.objectContaining({ id: 'al9' }))
  })

  it('Artist page: Play turns into Pause while the top songs play, and pauses (Jerry 2026-12-19)', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ artistAlbums: vi.fn(async () => []), topSongs: vi.fn(async () => [track('1'), track('2')]) }))
    render(<ArtistView entry={{ name: 'ABBA', refs: [{ id: 'r1', sourceId: 'src-1', name: 'ABBA' }] }} platform="tv" openAlbum={() => {}} />)
    const btn = await screen.findByTestId('music-artist-play')
    expect(btn.getAttribute('aria-label')).toBe('Play')
    fireEvent.click(btn)
    await waitFor(() => expect(screen.getByTestId('music-artist-play').getAttribute('aria-label')).toBe('Pause'))
    expect(screen.getByTestId('music-artist-play').textContent).toContain('Pause')
    fireEvent.click(screen.getByTestId('music-artist-play'))
    await waitFor(() => expect(getPlayerSnapshot().playing).toBe(false))
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    expect(screen.getByTestId('music-artist-play').getAttribute('aria-label')).toBe('Play')
  })

  it('Artist page: the heading sits below the floating Back button (desktop and phone, not TV)', () => {
    const entry = { name: 'ABBA', refs: [{ id: 'r1', sourceId: 'src-1', name: 'ABBA' }] }
    const { unmount } = render(<ArtistView entry={entry} platform="desktop" openAlbum={() => {}} />)
    expect(screen.getByTestId('music-section-artist').style.paddingTop).toBe('80px')
    unmount()
    const phone = render(<ArtistView entry={entry} platform="phone" openAlbum={() => {}} />)
    expect(screen.getByTestId('music-section-artist').style.paddingTop).toBe('64px')
    phone.unmount()
    render(<ArtistView entry={entry} platform="tv" openAlbum={() => {}} />)
    expect(screen.getByTestId('music-section-artist').style.paddingTop).toBe('32px')
  })

  it('Songs: rows play from their place, Shuffle all shuffles what is loaded', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ songs: vi.fn(async () => [track('1'), track('2'), track('3')]) }))
    render(<SongsSection {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-song-2')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-song-2'))
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    fireEvent.click(screen.getByTestId('music-songs-shuffle'))
    expect(getPlayerSnapshot().queue.shuffle).toBe(true)
  })
})

describe('Songs on TV (Jerry 2026-12-19: "hamnar mitt i, inte på start")', () => {
  const songsTv = async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ songs: vi.fn(async () => [track('1'), track('2')]) }))
    render(<SongsSection {...nav()} platform="tv" />)
    await waitFor(() => expect(screen.getByTestId('music-song-1')).toBeTruthy())
    return screen.getByTestId('music-songs-shuffle')
  }

  it('Shuffle all is where the page starts; down goes to the first song, right to the find field and on to the player', async () => {
    const shuffle = await songsTv()
    expect(shuffle.hasAttribute('data-init')).toBe(true)
    expect(shuffle.getAttribute('data-f-down')).toBe('[data-testid^="music-song-"]')
    expect(shuffle.getAttribute('data-f-right')).toBe('[data-testid="music-songs-find"]')
    const find = screen.getByTestId('music-songs-find')
    expect(find.getAttribute('data-f-left')).toBe('[data-testid="music-songs-shuffle"]')
    expect(find.getAttribute('data-f-down')).toBe('[data-testid^="music-song-"]')
    expect(find.getAttribute('data-f-right')).toBe('[data-music-mini-bar] [data-testid="music-mini-toggle"]')
    expect(find.style.height).toBe('56px')
    expect(find.style.fontSize).toBe('21px')
  })

  it('the find field asks the sources and lists the hits; × brings the whole list back (Jerry 2026-12-19: "vill ha en sök i songs bredvid shuffle")', async () => {
    saveSource(SRC)
    const search = vi.fn(async () => ({ albums: [], tracks: [track('7')] }))
    _setClientFactoryForTest(() => fakeClient({ songs: vi.fn(async () => [track('1'), track('2')]), search }))
    render(<SongsSection {...nav()} />)
    await screen.findByTestId('music-songs-shuffle')
    const find = screen.getByTestId('music-songs-find') as HTMLInputElement
    expect(find.placeholder).toBe('Find a song')
    fireEvent.change(find, { target: { value: 'seven' } })
    await waitFor(() => expect(search).toHaveBeenCalledWith('seven', 60))
    await waitFor(() => expect(screen.getByText('Song 7')).toBeTruthy())
    expect(screen.queryByText('Song 1')).toBeNull()
    fireEvent.click(screen.getByTestId('music-songs-find-clear'))
    await waitFor(() => expect(screen.getByText('Song 1')).toBeTruthy())
    expect(screen.queryByText('Song 7')).toBeNull()
  })

  it('no hits says so', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient({ songs: vi.fn(async () => [track('1')]), search: vi.fn(async () => ({ albums: [], tracks: [] })) }))
    render(<SongsSection {...nav()} />)
    const find = await screen.findByTestId('music-songs-find')
    fireEvent.change(find, { target: { value: 'zzz' } })
    await waitFor(() => expect(screen.getByTestId('music-songs-none').textContent).toBe('Nothing found'))
  })

  it('up from the player goes back to Shuffle all when you came from there, otherwise the usual way', async () => {
    const shuffle = await songsTv()
    const bar = document.createElement('div')
    bar.setAttribute('data-music-mini-bar', '')
    const toggle = document.createElement('button')
    toggle.setAttribute('data-f', '')
    bar.append(toggle)
    document.body.append(bar)
    shuffle.focus()
    toggle.focus()
    expect(toggle.getAttribute('data-f-up')).toBe('[data-testid="music-songs-shuffle"]')
    screen.getByTestId('music-song-2').focus()
    toggle.focus()
    expect(toggle.hasAttribute('data-f-up')).toBe(false)
    bar.remove()
  })
})

describe('phone: settings', () => {
  it('the transition block stretches like the other cards', async () => {
    const { AudioSection } = await import('../sections/audio-page')
    const nav = { pushLayer: () => () => {}, openAlbum: () => {}, openPlaylist: () => {}, openSources: () => {} }
    render(<AudioSection platform="phone" {...nav} />)
    expect(screen.getByTestId('music-audio-transitions').style.alignSelf).toBe('stretch')
  })

  it('each home row is its own block with the title above its buttons; there is no shared card animation block', async () => {
    const { HomeRowsSettings } = await import('../home-rows-settings')
    render(<HomeRowsSettings platform="phone" />)
    const block = screen.getByTestId('music-homerow-recent')
    expect(block.hasAttribute('data-homerow-block')).toBe(true)
    expect(block.style.flexDirection).toBe('column')
    expect(block.firstElementChild!.textContent).toBe('Recently added')
    expect(block.lastElementChild!.querySelector('[data-testid="music-homerow-toggle-recent"]')).toBeTruthy()
    expect(screen.queryByTestId('music-card-fx-glare')).toBeNull()
    expect(screen.queryByTestId('music-card-fx-group')).toBeNull()
    cleanup()
    // Skrivbordet: också ett block per rad, med titeln till vänster och knapparna till höger.
    render(<HomeRowsSettings platform="desktop" />)
    const row = screen.getByTestId('music-homerow-recent')
    expect(row.hasAttribute('data-homerow-block')).toBe(true)
    expect(row.style.flexDirection).not.toBe('column')
    expect(row.parentElement!.children.length).toBeGreaterThan(5)
    expect(screen.queryByTestId('music-card-fx-glare')).toBeNull()
  })

  it('glare is the base and not a choice: a row picks Vinyl, Expand or Off instead', async () => {
    const { HomeRowsSettings } = await import('../home-rows-settings')
    render(<HomeRowsSettings platform="desktop" />)
    fireEvent.click(screen.getByTestId('music-homerow-fx-recent'))
    const menu = await screen.findByTestId('music-glass-menu')
    expect([...menu.querySelectorAll('[role="option"]')].map((o) => o.textContent)).toEqual(['Standard', 'Vinyl', 'Expand', 'Off'])
  })
})

describe('phone: artists', () => {
  it('are round portraits two to a row, with the name under', async () => {
    const { ArtistsSection } = await import('../sections/artists-page')
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://a', user: 'u' })
    _setClientFactoryForTest(() => fakeClient({ artists: async () => [{ id: 'ar1', sourceId: 'src-1', name: 'Misfits', albumCount: 2 }] } as never))
    render(<ArtistsSection platform="phone" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} openArtist={() => {}} />)
    const card = await screen.findByTestId('music-artist-Misfits')
    expect(document.querySelector<HTMLElement>('[data-music-grid]')!.style.gridTemplateColumns).toBe('repeat(2, minmax(0, 1fr))')
    expect((card.querySelector('[data-music-card-art]') as HTMLElement).style.borderRadius).toBe('50%')
    expect(card.style.flexDirection).toBe('column')
  })
})

