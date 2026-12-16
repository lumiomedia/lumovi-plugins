import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, listSources, _setClientFactoryForTest } from '../../sources/source-store'
import { loadPool, _resetPoolForTest } from '../../library/pool'
import { _setSourceDeadlineForTest } from '../../sources/deadline'
import { MusicHome, _resetHomeCacheForTest } from '../music-home'
import { album, fakeClient } from './fake-client'
import { _setCacheBackendForTest } from '../../library/disk-cache'
import { AlbumsSection } from '../sections/albums-page'

const never = (): Promise<never> => new Promise<never>(() => {})
const nav = () => ({ openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn() })

beforeEach(() => { __resetScopedStorage(); _resetPoolForTest(); _resetHomeCacheForTest(); _setSourceDeadlineForTest(30) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _setSourceDeadlineForTest(null) })

describe('a source that never answers', () => {
  it('does not hold up the home: the answering source shows after the deadline', async () => {
    saveSource({ kind: 'subsonic', label: 'Up', url: 'http://up', user: 'u' })
    saveSource({ kind: 'jellyfin' as never, label: 'Gone', url: 'http://gone', user: 'u' })
    _setClientFactoryForTest((src) => src.label === 'Gone'
      ? fakeClient({ ping: vi.fn(() => never()), newestAlbums: vi.fn(() => never()), playlists: vi.fn(() => never()), randomSongs: vi.fn(() => never()) })
      : fakeClient({ newestAlbums: vi.fn(async () => [album('up1', { title: 'Svarar' })]) }))
    render(<MusicHome platform="desktop" {...nav()} />)
    expect(await screen.findByTestId('music-album-up1', undefined, { timeout: 1000 })).toBeTruthy()
  })

  it('is skipped in the pool after the deadline', async () => {
    saveSource({ kind: 'subsonic', label: 'A', url: 'http://a', user: 'u' })
    saveSource({ kind: 'subsonic', label: 'B', url: 'http://b', user: 'u' })
    let n = 0
    const song = { id: '1', sourceId: 'x', title: 't', artist: 'a', album: 'b' }
    _setClientFactoryForTest(() => (n++ === 0 ? { randomSongs: never } : { randomSongs: async () => [song] }) as never)
    expect(await loadPool(listSources())).toEqual([song])
  })
})

describe('coming back to Music', () => {
  it('shows the last home straight away while it refreshes', async () => {
    saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas', user: 'u' })
    let calls = 0
    _setClientFactoryForTest(() => fakeClient({ newestAlbums: vi.fn(async () => (++calls === 1 ? [album('a1')] : never())) }))
    const first = render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    first.unmount()
    render(<MusicHome platform="desktop" {...nav()} />)
    expect(screen.getByTestId('music-album-a1')).toBeTruthy()
  })
})

describe('after a restart', () => {
  it('home and albums draw from the disk cache while the server is asked again', async () => {
    const disk = new Map<string, unknown>()
    const backend = { get: async (k: string) => disk.get(k) ?? null, put: async (k: string, v: unknown) => { disk.set(k, v) } }
    _setCacheBackendForTest(backend)
    saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas', user: 'u' })
    _setClientFactoryForTest(() => fakeClient({ newestAlbums: vi.fn(async () => [album('a1')]), albums: vi.fn(async (o: number) => (o === 0 ? [album('g1', { title: 'Grid' })] : [])) }))
    const first = render(<MusicHome platform="desktop" {...nav()} />)
    await screen.findByTestId('music-album-a1')
    first.unmount()
    const grid = render(<AlbumsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    await screen.findByTestId('music-album-g1')
    grid.unmount()
    // Omstart: minnet tomt, servern svarar inte alls.
    _resetHomeCacheForTest()
    _setCacheBackendForTest(backend)
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(() => never()), newestAlbums: vi.fn(() => never()), playlists: vi.fn(() => never()), albums: vi.fn(() => never()), randomSongs: vi.fn(() => never()) }))
    const again = render(<MusicHome platform="desktop" {...nav()} />)
    expect(await screen.findByTestId('music-album-a1', undefined, { timeout: 800 })).toBeTruthy()
    again.unmount()
    render(<AlbumsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    expect(await screen.findByTestId('music-album-g1', undefined, { timeout: 800 })).toBeTruthy()
  })
})
