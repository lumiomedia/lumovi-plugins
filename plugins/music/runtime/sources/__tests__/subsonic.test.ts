import { describe, expect, it, vi } from 'vitest'
import { createSubsonicClient } from '../subsonic'
import { SourceError, type MusicSource } from '../../model'

const SRC: MusicSource = { id: 's1', kind: 'subsonic', label: 'Hemma', url: 'http://nas.local:4533/', user: 'jerry' }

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
    expect(url.pathname).toBe('/api/music/rest/s1/ping')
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
    const fetch = vi.fn(async () => { throw new TypeError('Failed to fetch /api/music/rest/s1/ping') }) as unknown as typeof globalThis.fetch
    const c = createSubsonicClient(SRC, { fetch })
    const err = await c.ping().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SourceError)
    expect((err as SourceError).kind).toBe('unreachable')
    expect((err as SourceError).message).not.toMatch(/s1|api\/music/)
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
      { id: 't1', title: 'Gator i november', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', duration: 198, coverArt: 'al-al1', track: 1, suffix: 'flac' },
      { id: 't2', title: 'Utan längd', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', track: 2 },
    ] } }))
    const { album, tracks } = await c.album('al1')
    expect(album).toMatchObject({ id: 'al1', sourceId: 's1', title: 'Kvällsljus', artist: 'Lina Holm', year: 2024, coverId: 'al-al1', songCount: 2, durationSec: 400 })
    expect(tracks[0]).toEqual({ id: 't1', sourceId: 's1', title: 'Gator i november', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', durationSec: 198, coverId: 'al-al1', track: 1, suffix: 'flac' })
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
    expect(url.pathname).toBe('/api/music/rest/s1/getAlbumList2')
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
    expect(url.pathname).toBe('/api/music/rest/s1/stream')
    expect(url.searchParams.get('id')).toBe('t 1&x')
    for (const k of ['u', 't', 's', 'p']) expect(url.searchParams.has(k)).toBe(false)
  })

  it('coverUrl has size', () => {
    const { c } = client(ok({}))
    const url = new URL(c.coverUrl('al-al1', 512), 'http://app.local')
    expect(url.pathname).toBe('/api/music/rest/s1/getCoverArt')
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

  describe('M2: lyrics, radio and scrobbling', () => {
    const song = (id: string) => ({ id, title: `Song ${id}`, artist: 'A', album: 'B', duration: 200 })

    it('lyrics: the synced version wins, times come in seconds', async () => {
      const { fetch, c } = client(ok({ lyricsList: { structuredLyrics: [
        { synced: false, line: [{ value: 'plain one' }] },
        { synced: true, line: [{ start: 2000, value: 'First' }, { start: 5500, value: 'Second' }] },
      ] } }))
      expect(await c.lyrics('t1')).toEqual({ synced: [{ timeSec: 2, text: 'First' }, { timeSec: 5.5, text: 'Second' }], plain: ['plain one'] })
      const url = calledUrl(fetch)
      expect(url.pathname).toBe('/api/music/rest/s1/getLyricsBySongId')
      expect(url.searchParams.get('id')).toBe('t1')
    })

    it("lyrics: the server's own offset moves the lines (ms; positive = sooner, as in OpenSubsonic and LRC)", async () => {
      const { c } = client(ok({ lyricsList: { structuredLyrics: [{ synced: true, offset: 500, line: [{ start: 2000, value: 'a' }] }] } }))
      expect((await c.lyrics('t1'))!.synced).toEqual([{ timeSec: 1.5, text: 'a' }])
    })

    it('lyrics: only plain text, nothing at all, and a server without the call', async () => {
      expect(await client(ok({ lyricsList: { structuredLyrics: [{ synced: false, line: [{ value: 'a' }, { value: 'b' }] }] } })).c.lyrics('t')).toEqual({ synced: null, plain: ['a', 'b'] })
      expect(await client(ok({ lyricsList: {} })).c.lyrics('t')).toBeNull()
      // An older Subsonic server answers "unknown method": that is "no lyrics", not an error.
      const old = { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'failed', error: { code: 0, message: 'not implemented' } } }) }
      expect(await client(old).c.lyrics('t')).toBeNull()
      expect(await client({ ok: false, status: 404, json: async () => ({}) }).c.lyrics('t')).toBeNull()
    })

    it('similar songs for a track, top songs for an artist, and random songs', async () => {
      const a = client(ok({ similarSongs2: { song: [song('1'), song('2')] } }))
      expect((await a.c.similar('t9', 25)).map((t) => t.id)).toEqual(['1', '2'])
      expect(calledUrl(a.fetch).pathname).toBe('/api/music/rest/s1/getSimilarSongs2')
      expect(Object.fromEntries(calledUrl(a.fetch).searchParams)).toEqual({ id: 't9', count: '25' })

      const b = client(ok({ topSongs: { song: [song('3')] } }))
      expect((await b.c.topSongs('Lina Holm', 10)).map((t) => t.id)).toEqual(['3'])
      expect(Object.fromEntries(calledUrl(b.fetch).searchParams)).toEqual({ artist: 'Lina Holm', count: '10' })

      const r = client(ok({ randomSongs: { song: [song('4')] } }))
      expect((await r.c.randomSongs(5)).map((t) => t.id)).toEqual(['4'])
      expect(Object.fromEntries(calledUrl(r.fetch).searchParams)).toEqual({ size: '5' })
    })

    it('radio calls answer with an empty list when the server cannot', async () => {
      const old = { ok: true, status: 200, json: async () => ({ 'subsonic-response': { status: 'failed', error: { code: 70, message: 'not found' } } }) }
      expect(await client(old).c.similar('t', 10)).toEqual([])
      expect(await client(old).c.topSongs('x', 10)).toEqual([])
      expect(await client(old).c.randomSongs(10)).toEqual([])
    })

    it('scrobble: "now playing" and "played" with the time it started', async () => {
      const a = client(ok({}))
      await a.c.scrobble('t1', { submission: false })
      expect(Object.fromEntries(calledUrl(a.fetch).searchParams)).toEqual({ id: 't1', submission: 'false' })
      const b = client(ok({}))
      await b.c.scrobble('t1', { submission: true, startedAtMs: 1_797_000_000_000 })
      expect(Object.fromEntries(calledUrl(b.fetch).searchParams)).toEqual({ id: 't1', submission: 'true', time: '1797000000000' })
    })
  })

  describe('library details (v2)', () => {
    it('a song carries year, genre, favourite, play count, format and size', async () => {
      const { c } = client(ok({ album: { id: 'al', name: 'K', song: [{ id: 't1', title: 'G', artist: 'L', album: 'K', year: 2024, genre: 'Pop', starred: '2026-01-02T10:00:00Z', playCount: 14, bitDepth: 16, samplingRate: 44100, bitRate: 980, size: 31_000_000, suffix: 'FLAC' }] } }))
      const { tracks } = await c.album('al')
      expect(tracks[0]).toMatchObject({ year: 2024, genre: 'Pop', starred: true, playCount: 14, bitDepth: 16, sampleRate: 44100, bitRate: 980, sizeBytes: 31_000_000, suffix: 'flac' })
    })
    it('an album carries its genre and favourite', async () => {
      const { c } = client(ok({ album: { id: 'al', name: 'K', genre: 'Jazz', starred: '2026-01-02T10:00:00Z', song: [] } }))
      expect((await c.album('al')).album).toMatchObject({ genre: 'Jazz', starred: true })
    })
    it('setFavorite stars and unstars songs and albums', async () => {
      const a = client(ok({}))
      await a.c.setFavorite!('t1', 'track', true)
      expect(calledUrl(a.fetch).pathname).toBe('/api/music/rest/s1/star')
      expect(calledUrl(a.fetch).searchParams.get('id')).toBe('t1')
      const b = client(ok({}))
      await b.c.setFavorite!('al', 'album', false)
      expect(calledUrl(b.fetch).pathname).toBe('/api/music/rest/s1/unstar')
      expect(calledUrl(b.fetch).searchParams.get('albumId')).toBe('al')
    })
  })

  describe('library listing', () => {
    it('albums asks for an alphabetical page', async () => {
      const { fetch, c } = client(ok({ albumList2: { album: [{ id: 'a1', name: 'Hamnen', artist: 'Oskar' }] } }))
      const out = await c.albums!(60, 30)
      const url = calledUrl(fetch)
      expect(url.pathname).toBe('/api/music/rest/s1/getAlbumList2')
      expect(url.searchParams.get('type')).toBe('alphabeticalByName')
      expect(url.searchParams.get('offset')).toBe('60')
      expect(url.searchParams.get('size')).toBe('30')
      expect(out).toEqual([expect.objectContaining({ id: 'a1', title: 'Hamnen', sourceId: 's1' })])
    })

    it('artists flattens the index', async () => {
      const { c } = client(ok({ artists: { index: [{ name: 'A', artist: [{ id: 'r1', name: 'Abba', albumCount: 9, coverArt: 'ar-r1' }] }, { name: 'O', artist: [{ id: 'r2', name: 'Oskar' }] }] } }))
      expect(await c.artists!()).toEqual([
        { id: 'r1', sourceId: 's1', name: 'Abba', albumCount: 9, coverId: 'ar-r1' },
        { id: 'r2', sourceId: 's1', name: 'Oskar' },
      ])
    })

    it('artistAlbums reads getArtist', async () => {
      const { fetch, c } = client(ok({ artist: { id: 'r1', name: 'Abba', album: [{ id: 'a1', name: 'Arrival', artist: 'Abba' }] } }))
      const out = await c.artistAlbums!('r1')
      expect(calledUrl(fetch).searchParams.get('id')).toBe('r1')
      expect(out[0]).toEqual(expect.objectContaining({ id: 'a1', title: 'Arrival' }))
    })

    it('songs pages through search3 with an empty query', async () => {
      const { fetch, c } = client(ok({ searchResult3: { song: [{ id: 't1', title: 'Ett', artist: 'Abba' }] } }))
      const out = await c.songs!(100, 100)
      const url = calledUrl(fetch)
      expect(url.pathname).toBe('/api/music/rest/s1/search3')
      expect(url.searchParams.get('query')).toBe('')
      expect(url.searchParams.get('songOffset')).toBe('100')
      expect(url.searchParams.get('songCount')).toBe('100')
      expect(url.searchParams.get('albumCount')).toBe('0')
      expect(out[0]).toEqual(expect.objectContaining({ id: 't1' }))
    })
  })
})
