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

beforeEach(() => { __resetScopedStorage(); useFakeAudio() })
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

  it('Albums: a source that cannot list is named', async () => {
    saveSource(SRC)
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumsSection {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-missing-sources').textContent).toContain('NAS'))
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

describe('phone: settings blocks reach the full width', () => {
  it('the transition block and the card animation block stretch like the other cards', async () => {
    const { AudioSection } = await import('../sections/audio-page')
    const { HomeRowsSettings } = await import('../home-rows-settings')
    const nav = { pushLayer: () => () => {}, openAlbum: () => {}, openPlaylist: () => {}, openSources: () => {} }
    const a = render(<AudioSection platform="phone" {...nav} />)
    expect(screen.getByTestId('music-audio-transitions').style.alignSelf).toBe('stretch')
    a.unmount()
    render(<HomeRowsSettings platform="phone" />)
    expect(screen.getByTestId('music-card-fx-group').style.alignSelf).toBe('stretch')
    cleanup()
    render(<HomeRowsSettings platform="desktop" />)
    expect(screen.getByTestId('music-card-fx-group').style.alignSelf).toBe('flex-start')
  })
})

