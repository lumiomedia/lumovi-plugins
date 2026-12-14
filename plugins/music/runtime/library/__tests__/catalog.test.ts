import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _setSourceDeadlineForTest } from '../../sources/deadline'
import { listSources } from '../../sources/source-store'
import { ALBUM_PAGE, SONG_PAGE, loadAlbums, loadArtist, loadArtists, loadSongs } from '../catalog'
import { album, fakeClient, track } from '../../ui/__tests__/fake-client'
import type { MusicSource } from '../../model'

const A = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://a', user: 'u' }
const B = { id: 'src-2', kind: 'subsonic' as const, label: 'Laptop', url: 'http://b', user: 'u' }
const never = (): Promise<never> => new Promise(() => {})

beforeEach(() => { __resetScopedStorage(); saveSource(A); saveSource(B) })
afterEach(() => { _setClientFactoryForTest(null); _setSourceDeadlineForTest(null) })

describe('library catalog', () => {
  it('albums from two sources merge A–Z; a full page means there is more', async () => {
    _setClientFactoryForTest((s: MusicSource) => fakeClient({
      albums: vi.fn(async () => s.id === 'src-1'
        ? Array.from({ length: ALBUM_PAGE }, (_, i) => album(`n${i}`, { title: `Zeta ${i}` }))
        : [album('b1', { sourceId: 'src-2', title: 'Alfa' })]),
    }))
    const r = await loadAlbums(listSources(), 0)
    expect(r.items[0]!.title).toBe('Alfa')
    expect(r.items.length).toBe(ALBUM_PAGE + 1)
    expect(r.more).toBe(true)
    expect(r.missing).toEqual([])
  })

  it('a source that hangs is skipped after the deadline and named', async () => {
    _setSourceDeadlineForTest(20)
    _setClientFactoryForTest((s: MusicSource) => fakeClient({ albums: vi.fn(() => (s.id === 'src-1' ? never() : Promise.resolve([album('b1', { sourceId: 'src-2' })]))) }))
    const r = await loadAlbums(listSources(), 0)
    expect(r.items.map((a) => a.id)).toEqual(['b1'])
    expect(r.missing).toEqual(['NAS'])
    expect(r.more).toBe(false)
  })

  it('a source without the method is named, not an error', async () => {
    _setClientFactoryForTest((s: MusicSource) => fakeClient(s.id === 'src-1' ? {} : { songs: vi.fn(async () => [track('1', { sourceId: 'src-2' })]) }))
    const r = await loadSongs(listSources(), 1)
    expect(r.items.length).toBe(1)
    expect(r.missing).toEqual(['NAS'])
  })

  it('songs ask each source for the right offset', async () => {
    const songs = vi.fn(async () => [])
    _setClientFactoryForTest(() => fakeClient({ songs }))
    await loadSongs(listSources(), 2)
    expect(songs).toHaveBeenCalledWith(2 * SONG_PAGE, SONG_PAGE)
  })

  it('artists with the same name across sources become one, album counts add up', async () => {
    _setClientFactoryForTest((s: MusicSource) => fakeClient({ artists: vi.fn(async () => [{ id: `${s.id}-abba`, sourceId: s.id, name: 'ABBA', albumCount: 2 }, ...(s.id === 'src-2' ? [{ id: 'x', sourceId: s.id, name: 'Björk' }] : [])]) }))
    const r = await loadArtists(listSources())
    expect(r.items.map((a) => a.name)).toEqual(['ABBA', 'Björk'])
    expect(r.items[0]!.albumCount).toBe(4)
    expect(r.items[0]!.refs.length).toBe(2)
  })

  it('one artist: albums from every source it is in, and top songs', async () => {
    const artistAlbums = vi.fn(async (id: string) => [album(`al-${id}`)])
    const topSongs = vi.fn(async () => [track('9')])
    _setClientFactoryForTest(() => fakeClient({ artistAlbums, topSongs }))
    const r = await loadArtist({ name: 'ABBA', albumCount: 2, refs: [{ id: 'r1', sourceId: 'src-1', name: 'ABBA' }, { id: 'r2', sourceId: 'src-2', name: 'ABBA' }] })
    expect(r.albums.map((a) => a.id).sort()).toEqual(['al-r1', 'al-r2'])
    expect(r.top[0]!.id).toBe('9')
    expect(topSongs).toHaveBeenCalledWith('ABBA', 10)
  })
})
