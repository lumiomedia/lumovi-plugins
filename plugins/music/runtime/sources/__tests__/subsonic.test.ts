import { describe, expect, it, vi } from 'vitest'
import { createSubsonicClient } from '../subsonic'
import { SourceError, type MusicSource } from '../../model'

const SRC: MusicSource = { id: 's1', kind: 'subsonic', label: 'Hemma', url: 'http://nas.local:4533/', user: 'jerry', credentialId: 'c1' }

function ok(body: Record<string, unknown>) {
  return { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'ok', version: '1.16.1', ...body } }) }
}

function client(response: unknown, src = SRC) {
  const fetch = vi.fn(async () => response) as unknown as typeof globalThis.fetch
  return { fetch, c: createSubsonicClient(src, { fetch }) }
}

function calledUrl(fetch: unknown): URL {
  return new URL((fetch as ReturnType<typeof vi.fn>).mock.calls[0][0] as string, 'http://app.local')
}

describe('subsonic client', () => {
  it('calls go through the host, without any credentials', async () => {
    const { fetch, c } = client(ok({}))
    await c.ping()
    const url = calledUrl(fetch)
    expect(url.pathname).toBe('/api/music/rest/c1/ping')
    for (const k of ['u', 't', 's', 'p']) expect(url.searchParams.has(k)).toBe(false)
  })

  it('ping reports the song count when the server has getScanStatus', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce(ok({ scanStatus: { scanning: false, count: 4812 } })) as unknown as typeof globalThis.fetch
    const c = createSubsonicClient(SRC, { fetch })
    expect(await c.ping()).toEqual({ songCount: 4812 })
  })

  it('ping still succeeds when getScanStatus fails', async () => {
    const fetch = vi.fn()
      .mockResolvedValueOnce(ok({}))
      .mockResolvedValueOnce({ ok: false, status: 404, json: async () => ({}) }) as unknown as typeof globalThis.fetch
    const c = createSubsonicClient(SRC, { fetch })
    expect(await c.ping()).toEqual({})
  })

  it('classifies 40 as auth', async () => {
    const { c } = client({ ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'failed', error: { code: 40, message: 'Wrong username or password' } } }) })
    await expect(c.ping()).rejects.toMatchObject({ kind: 'auth' })
  })

  it('other subsonic errors are server errors', async () => {
    const { c } = client({ ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'failed', error: { code: 70, message: 'Not found' } } }) })
    await expect(c.album('x')).rejects.toMatchObject({ kind: 'server' })
  })

  it('network failure is unreachable, message has no url', async () => {
    const fetch = vi.fn(async () => { throw new TypeError('Failed to fetch /api/music/rest/c1/ping') }) as unknown as typeof globalThis.fetch
    const c = createSubsonicClient(SRC, { fetch })
    const err = await c.ping().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SourceError)
    expect((err as SourceError).kind).toBe('unreachable')
    expect((err as SourceError).message).not.toMatch(/c1|api\/music/)
  })

  it('http 401 is auth', async () => {
    const { c } = client({ ok: false, status: 401, json: async () => ({}) })
    await expect(c.ping()).rejects.toMatchObject({ kind: 'auth' })
  })

  it('a source the host does not know is a login error', async () => {
    const { c } = client({ ok: false, status: 404, json: async () => ({ error: 'unknown_source' }) })
    await expect(c.ping()).rejects.toMatchObject({ kind: 'auth' })
  })

  it('host 502 is unreachable', async () => {
    const { c } = client({ ok: false, status: 502, json: async () => ({ error: 'unreachable' }) })
    await expect(c.ping()).rejects.toMatchObject({ kind: 'unreachable' })
  })

  it('album maps tracks', async () => {
    const { c } = client(ok({ album: { id: 'al1', name: 'Kvällsljus', artist: 'Lina Holm', year: 2024, coverArt: 'al-al1', songCount: 2, duration: 400, song: [
      { id: 't1', title: 'Gator i november', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', duration: 198, coverArt: 'al-al1', track: 1 },
      { id: 't2', title: 'Utan längd', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', track: 2 },
    ] } }))
    const { album, tracks } = await c.album('al1')
    expect(album).toMatchObject({ id: 'al1', sourceId: 's1', title: 'Kvällsljus', artist: 'Lina Holm', year: 2024, coverId: 'al-al1', songCount: 2, durationSec: 400 })
    expect(tracks[0]).toEqual({ id: 't1', sourceId: 's1', title: 'Gator i november', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', durationSec: 198, coverId: 'al-al1', track: 1 })
  })

  it('missing duration stays undefined', async () => {
    const { c } = client(ok({ album: { id: 'al1', name: 'X', artist: 'Y', song: [{ id: 't2', title: 'Z' }] } }))
    const { tracks } = await c.album('al1')
    expect(tracks[0].durationSec).toBeUndefined()
    expect(tracks[0].artist).toBe('')
  })

  it('newestAlbums asks getAlbumList2 newest with size', async () => {
    const { fetch, c } = client(ok({ albumList2: { album: [{ id: 'a', name: 'A', artist: 'B' }] } }))
    const albums = await c.newestAlbums(12)
    const url = calledUrl(fetch)
    expect(url.pathname).toBe('/api/music/rest/c1/getAlbumList2')
    expect(url.searchParams.get('type')).toBe('newest')
    expect(url.searchParams.get('size')).toBe('12')
    expect(albums).toHaveLength(1)
  })

  it('empty lists come back empty, not undefined', async () => {
    const { c } = client(ok({ albumList2: {} }))
    expect(await c.newestAlbums()).toEqual([])
  })

  it('playlists and search map', async () => {
    const { c } = client(ok({ playlists: { playlist: [{ id: 'p1', name: 'Löpning 170 bpm', songCount: 30, coverArt: 'pl-p1' }] } }))
    expect(await c.playlists()).toEqual([{ id: 'p1', sourceId: 's1', title: 'Löpning 170 bpm', songCount: 30, coverId: 'pl-p1' }])
    const s = client(ok({ searchResult3: { album: [{ id: 'a', name: 'A', artist: 'B' }], song: [{ id: 't', title: 'T', artist: 'B' }] } }))
    const res = await s.c.search('hamn')
    expect(calledUrl(s.fetch).searchParams.get('query')).toBe('hamn')
    expect(res.albums).toHaveLength(1)
    expect(res.tracks).toHaveLength(1)
  })

  it('streamUrl is a host url with the id and no credentials', () => {
    const { c } = client(ok({}))
    const url = new URL(c.streamUrl('t 1&x'), 'http://app.local')
    expect(url.pathname).toBe('/api/music/rest/c1/stream')
    expect(url.searchParams.get('id')).toBe('t 1&x')
    for (const k of ['u', 't', 's', 'p']) expect(url.searchParams.has(k)).toBe(false)
  })

  it('coverUrl has size', () => {
    const { c } = client(ok({}))
    const url = new URL(c.coverUrl('al-al1', 512), 'http://app.local')
    expect(url.pathname).toBe('/api/music/rest/c1/getCoverArt')
    expect(url.searchParams.get('id')).toBe('al-al1')
    expect(url.searchParams.get('size')).toBe('512')
  })

  it('media urls are stable for the same item', () => {
    const { c } = client(ok({}))
    expect(c.coverUrl('al-1', 100)).toBe(c.coverUrl('al-1', 100))
    expect(c.streamUrl('t1')).toBe(c.streamUrl('t1'))
  })

  it('a server that never answers times out as unreachable', async () => {
    vi.useFakeTimers()
    try {
      const fetch = vi.fn((_u: string, init?: RequestInit) => new Promise((_r, reject) => {
        init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      })) as unknown as typeof globalThis.fetch
      const c = createSubsonicClient(SRC, { fetch })
      const p = c.ping().then(() => null, (e: unknown) => e)
      await vi.advanceTimersByTimeAsync(12_000)
      const err = await p
      expect(err).toBeInstanceOf(SourceError)
      expect((err as SourceError).kind).toBe('unreachable')
    } finally {
      vi.useRealTimers()
    }
  })
})
