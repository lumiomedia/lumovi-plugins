import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource } from '../../sources/source-store'
import type { Track } from '../../model'
import {
  collectionState,
  downloadCollection,
  listOfflineCollections,
  offlineKey,
  offlineTracksOf,
  offlineUrlFor,
  refreshMusicOffline,
  removeCollection,
  _setOfflineFetchForTest,
} from '../music-offline'

// Värdens /api/offline: ett index i minnet.
let items: Array<Record<string, unknown>> = []
let posts: Array<Record<string, unknown>> = []
let deletes: string[] = []
let full = false
beforeEach(() => {
  __resetScopedStorage()
  items = []
  posts = []
  deletes = []
  full = false
  _setOfflineFetchForTest((async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    if (method === 'POST') {
      if (full) return { ok: false, status: 507, json: async () => ({ error: 'disk_full' }) }
      const body = JSON.parse(String(init!.body)) as Record<string, unknown>
      posts.push(body)
      const item = { id: `o${items.length + 1}`, key: body.key, file: `o${items.length + 1}.flac`, status: 'queued', downloadedBytes: 0, totalBytes: null, meta: body.meta }
      items.push(item)
      return { ok: true, status: 200, json: async () => ({ item }) }
    }
    if (method === 'DELETE') {
      const id = new URL(url, 'http://x').searchParams.get('id')!
      deletes.push(id)
      items = items.filter((i) => i.id !== id)
      return { ok: true, status: 200, json: async () => ({}) }
    }
    return { ok: true, status: 200, json: async () => ({ items, storage: { usedBytes: 0, freeBytes: 1, reserveBytes: 0 } }) }
  }) as unknown as typeof globalThis.fetch)
})
afterEach(() => _setOfflineFetchForTest(null))

const SRC = { id: 'nav', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const t = (n: number, extra: Partial<Track> = {}): Track => ({ id: `t${n}`, sourceId: 'nav', title: `Låt ${n}`, artist: 'Robyn', album: 'Honey', albumId: 'al1', track: n, durationSec: 200, suffix: 'flac', ...extra })
const ALBUM = { kind: 'album' as const, id: 'al1', sourceId: 'nav', title: 'Honey', artist: 'Robyn', coverId: 'c1' }

describe('music offline', () => {
  it('downloads every track of an album through the app, marked as music', async () => {
    saveSource(SRC)
    const res = await downloadCollection([t(1), t(2)], ALBUM)
    expect(res).toEqual({ started: 2, error: null })
    expect(posts.map((p) => p.key)).toEqual([offlineKey(t(1)), offlineKey(t(2))])
    expect(posts[0]).toMatchObject({
      url: '/api/music/rest/nav/stream?id=t1',
      fileName: 'Låt 1.flac',
      meta: { kind: 'music', title: 'Låt 1', artist: 'Robyn', album: 'Honey', sourceId: 'nav', trackId: 't1', track: 1, durationSec: 200, collection: ALBUM },
    })
    // Inga inloggningsuppgifter i det som sparas.
    expect(JSON.stringify(posts)).not.toMatch(/password|token|[?&][tsu]=/)
  })

  it('a full disk stops the rest and says so', async () => {
    saveSource(SRC)
    full = true
    expect(await downloadCollection([t(1), t(2)], ALBUM)).toEqual({ started: 0, error: 'disk_full' })
    expect(posts).toEqual([])
  })

  it('finished tracks play from the device; the rest from the server', async () => {
    saveSource(SRC)
    await downloadCollection([t(1), t(2)], ALBUM)
    items[0]!.status = 'done'
    await refreshMusicOffline()
    expect(offlineUrlFor(t(1))).toBe('/api/offline/file/o1.flac')
    expect(offlineUrlFor(t(2))).toBeNull()
    expect(collectionState(ALBUM, 2)).toEqual({ done: 1, active: 1, total: 2 })
  })

  it('the downloaded shelf groups by album and works without the server', async () => {
    saveSource(SRC)
    await downloadCollection([t(2), t(1)], ALBUM)
    for (const i of items) i.status = 'done'
    // Film-nedladdningar i samma index syns inte här.
    items.push({ id: 'film', key: 'x', file: 'film.mkv', status: 'done', meta: { title: 'Dune', mediaType: 'movie' } })
    await refreshMusicOffline()
    const shelf = listOfflineCollections()
    expect(shelf).toHaveLength(1)
    expect(shelf[0]).toMatchObject({ collection: ALBUM, count: 2 })
    // Låtarna byggs ur metadatan, i albumets ordning.
    expect(offlineTracksOf(ALBUM).map((x) => x.id)).toEqual(['t1', 't2'])
    expect(offlineTracksOf(ALBUM)[0]).toMatchObject({ title: 'Låt 1', artist: 'Robyn', album: 'Honey', sourceId: 'nav', durationSec: 200 })
  })

  it('removing an album deletes its files only', async () => {
    saveSource(SRC)
    await downloadCollection([t(1)], ALBUM)
    await downloadCollection([t(5, { albumId: 'al2', album: 'Body Talk' })], { ...ALBUM, id: 'al2', title: 'Body Talk' })
    for (const i of items) i.status = 'done'
    await refreshMusicOffline()
    await removeCollection(ALBUM)
    expect(deletes).toEqual(['o1'])
    expect(listOfflineCollections().map((c) => c.collection.id)).toEqual(['al2'])
  })

  it('a track whose source is gone is skipped, not sent', async () => {
    const res = await downloadCollection([t(1)], ALBUM)
    expect(res).toEqual({ started: 0, error: null })
    expect(posts).toEqual([])
  })
})
