import { afterEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { createWebdavClient, setWebdavTagsOn, isWebdavTagsOn, _resetWebdavForTest } from '../webdav'
import type { MusicSource } from '../../model'

const SRC: MusicSource = { id: 'dav1', kind: 'webdav', label: 'NAS-musik', url: 'https://nas.local/dav/Music', user: 'jerry' }
const FILES = [
  { filename: '01 - Små eldar.flac', path: '/Lina Holm/Kvällsljus/01 - Små eldar.flac', size: 30_000_000, mtime: 10 },
  { filename: '02 - Vind.flac', path: '/Lina Holm/Kvällsljus/02 - Vind.flac', size: 30_000_000, mtime: 10 },
  { filename: 'cover.jpg', path: '/Lina Holm/Kvällsljus/cover.jpg', size: 90_000, mtime: 10 },
  { filename: '01 - Små eldar.lrc', path: '/Lina Holm/Kvällsljus/01 - Små eldar.lrc', size: 300, mtime: 10 },
]

type Reply = { status: number; body?: unknown; text?: string }
function host(script: Record<string, Reply[] | Reply>) {
  const calls: string[] = []
  const fetchFn = vi.fn(async (input: string) => {
    const url = String(input)
    calls.push(url)
    const key = Object.keys(script).find((k) => url.startsWith(k))
    const entry = key ? script[key] : { status: 404, body: {} }
    const reply = Array.isArray(entry) ? (entry.length > 1 ? entry.shift()! : entry[0]) : entry
    return { ok: reply.status < 300, status: reply.status, json: async () => reply.body, text: async () => reply.text ?? '' } as Response
  })
  return { fetchFn, calls }
}
const make = (script: Record<string, Reply[] | Reply>) => {
  const h = host(script)
  return { ...h, c: createWebdavClient(SRC, { fetch: h.fetchFn as unknown as typeof fetch, pollMs: 0 }) }
}

afterEach(() => { __resetScopedStorage(); _resetWebdavForTest() })

describe('WebDAV music client', () => {
  it('waits for the host walk (202) and builds albums from the folders', async () => {
    const { c, calls } = make({
      '/api/webdav-library/files?source=dav1&kind=audio': [{ status: 202, body: { running: true, done: 1, total: 3 } }, { status: 200, body: { files: FILES } }],
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: {}, pending: 0 } },
    })
    const albums = await c.newestAlbums(10)
    expect(albums).toEqual([{ id: '/Lina Holm/Kvällsljus', sourceId: 'dav1', title: 'Kvällsljus', artist: 'Lina Holm', songCount: 2, coverId: '/Lina Holm/Kvällsljus/cover.jpg' }])
    expect(calls.filter((u) => u.includes('/files?')).length).toBe(2)
  })

  it('one walk per source, shared by all calls', async () => {
    const { c, calls } = make({
      '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: FILES } },
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: {}, pending: 0 } },
    })
    await Promise.all([c.newestAlbums(), c.album('/Lina Holm/Kvällsljus'), c.search('vind')])
    expect(calls.filter((u) => u.includes('/files?')).length).toBe(1)
  })

  it('tags from the host replace the folder names', async () => {
    const { c } = make({
      '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: FILES } },
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: { '/Lina Holm/Kvällsljus/02 - Vind.flac': { title: 'Vinden', durationSec: 215 } }, pending: 0 } },
    })
    const { tracks } = await c.album('/Lina Holm/Kvällsljus')
    expect(tracks[1]).toMatchObject({ title: 'Vinden', durationSec: 215 })
  })

  it('tag reading switched off: the host is never asked for tags', async () => {
    setWebdavTagsOn(false)
    expect(isWebdavTagsOn()).toBe(false)
    const { c, calls } = make({ '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: FILES } } })
    await c.newestAlbums()
    expect(calls.some((u) => u.includes('/tags?'))).toBe(false)
  })

  it('stream and cover go through the host with source and path, never the login', () => {
    const { c } = make({})
    expect(c.streamUrl('/Lina Holm/Kvällsljus/01 - Små eldar.flac')).toBe('/api/webdav-library/stream?source=dav1&path=%2FLina+Holm%2FKv%C3%A4llsljus%2F01+-+Sm%C3%A5+eldar.flac')
    expect(c.coverUrl('/Lina Holm/Kvällsljus/cover.jpg', 300)).toContain('/api/webdav-library/stream?source=dav1&path=')
  })

  it('a cover from inside a song is asked for by the song\'s path', () => {
    const { c } = make({})
    expect(c.coverUrl('art:/Other/Album/01 - X.mp3', 300)).toBe('/api/webdav-library/art?source=dav1&path=%2FOther%2FAlbum%2F01+-+X.mp3')
  })

  it('the .lrc next to a song is its synced lyrics', async () => {
    const { c } = make({
      '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: FILES } },
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: {}, pending: 0 } },
      '/api/webdav-library/stream?source=dav1&path=%2FLina+Holm%2FKv%C3%A4llsljus%2F01+-+Sm%C3%A5+eldar.lrc': { status: 200, text: '[00:01.50]Hej\n[00:04.00]Då' },
    })
    await expect(c.lyrics('/Lina Holm/Kvällsljus/01 - Små eldar.flac')).resolves.toEqual({ synced: [{ timeSec: 1.5, text: 'Hej' }, { timeSec: 4, text: 'Då' }], plain: null })
    await expect(c.lyrics('/Lina Holm/Kvällsljus/02 - Vind.flac')).resolves.toBeNull()
  })

  it('radio: same artist first, then random; playlists are empty', async () => {
    const { c } = make({
      '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: FILES } },
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: {}, pending: 0 } },
    })
    const similar = await c.similar('/Lina Holm/Kvällsljus/01 - Små eldar.flac', 5)
    expect(similar.map((t) => t.title)).toEqual(['Vind'])
    expect((await c.randomSongs(5)).length).toBe(2)
    expect((await c.topSongs('Lina Holm', 5)).length).toBe(2)
    await expect(c.playlists()).resolves.toEqual([])
  })

  it('ping: the song count; the login missing on this device is an auth error', async () => {
    const { c } = make({
      '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: FILES } },
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: {}, pending: 0 } },
    })
    await expect(c.ping()).resolves.toEqual({ songCount: 2 })
    _resetWebdavForTest()
    const { c: gone } = make({ '/api/webdav-library/files?source=dav1&kind=audio': { status: 404, body: { error: 'unknown_source' } } })
    await expect(gone.ping()).rejects.toMatchObject({ kind: 'auth' })
  })

  it('a walk that fails on the server reports the reason without the address', async () => {
    const { c } = make({ '/api/webdav-library/files?source=dav1&kind=audio': { status: 502, body: { error: 'network' } } })
    const err = await c.ping().catch((e: Error) => e)
    expect(err).toMatchObject({ kind: 'unreachable' })
    expect(String((err as Error).message)).not.toContain('nas.local')
  })

  describe('library listing', () => {
    const ready = () => make({
      '/api/webdav-library/files?source=dav1&kind=audio': { status: 200, body: { files: [...FILES, { filename: '01 - Hamn.flac', path: '/Oskar Berg/Hamnen/01 - Hamn.flac', size: 1, mtime: 5 }] } },
      '/api/webdav-library/tags?source=dav1': { status: 200, body: { tags: {}, pending: 0 } },
    })
    it('albums: A–Z, paged', async () => {
      const { c } = ready()
      expect((await c.albums!(0, 10)).map((a) => a.title)).toEqual(['Hamnen', 'Kvällsljus'])
      expect((await c.albums!(1, 10)).map((a) => a.title)).toEqual(['Kvällsljus'])
    })
    it('artists come from the songs, with the name as id', async () => {
      const { c } = ready()
      expect(await c.artists!()).toEqual([
        { id: 'Lina Holm', sourceId: 'dav1', name: 'Lina Holm', albumCount: 1, coverId: '/Lina Holm/Kvällsljus/cover.jpg' },
        { id: 'Oskar Berg', sourceId: 'dav1', name: 'Oskar Berg', albumCount: 1 },
      ])
      expect((await c.artistAlbums!('Oskar Berg')).map((a) => a.title)).toEqual(['Hamnen'])
    })
    it('songs: A–Z by title, paged', async () => {
      const { c } = ready()
      expect((await c.songs!(0, 2)).length).toBe(2)
      expect((await c.songs!(2, 2)).length).toBe(1)
    })
  })
})
