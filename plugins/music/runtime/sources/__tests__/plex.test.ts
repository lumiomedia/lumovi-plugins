import { describe, expect, it, vi } from 'vitest'
import { createPlexClient } from '../plex'
import type { MusicSource } from '../../model'

const SRC: MusicSource = { id: 'plex', kind: 'plex', label: 'Plexen', url: 'http://plex.local:32400', user: 'jerry' }
const CREDS = { base: 'http://plex.local:32400', userId: '', token: 'tok-plex', deviceId: 'cid' }

const SECTIONS = { MediaContainer: { Directory: [{ key: '3', type: 'artist', title: 'Music' }, { key: '1', type: 'movie', title: 'Movies' }] } }
const trackMeta = (id: string, extra: Record<string, unknown> = {}) => ({
  ratingKey: id, type: 'track', title: `Song ${id}`, grandparentTitle: 'Lina Holm', parentTitle: 'Kvällsljus', parentRatingKey: 'al1',
  duration: 198_000, index: Number(id), parentThumb: '/library/metadata/al1/thumb/1',
  Media: [{ container: 'flac', Part: [{ key: `/library/parts/${id}0/1700/file.flac` }] }], ...extra,
})
const albumMeta = (id: string, extra: Record<string, unknown> = {}) => ({
  ratingKey: id, type: 'album', title: `Album ${id}`, parentTitle: 'Lina Holm', year: 2021, thumb: `/library/metadata/${id}/thumb/1`,
  leafCount: 9, addedAt: 100, ...extra,
})

function server(routes: Record<string, unknown>, status: Record<string, number> = {}) {
  const calls: string[] = []
  const fetchFn = vi.fn(async (input: string, _init?: RequestInit) => {
    const url = new URL(String(input))
    calls.push(`${url.pathname}${url.search}`)
    const st = status[url.pathname] ?? 200
    const body = routes[url.pathname]
    if (body === undefined && st === 200) return { ok: false, status: 404, json: async () => ({}) } as Response
    return { ok: st < 300, status: st, json: async () => body } as Response
  })
  return { fetchFn, calls }
}
const client = (routes: Record<string, unknown>, status?: Record<string, number>) => {
  const s = server(routes, status)
  return { ...s, c: createPlexClient(SRC, CREDS, { fetch: s.fetchFn as unknown as typeof fetch }) }
}

describe('Plex music client', () => {
  it('ping checks the server and counts songs in the music libraries', async () => {
    const { c, calls } = client({ '/identity': { MediaContainer: {} }, '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { totalSize: 512 } } })
    await expect(c.ping()).resolves.toEqual({ songCount: 512 })
    expect(calls.some((x) => x.startsWith('/library/sections/1/'))).toBe(false)
    expect(calls[0]).toContain('X-Plex-Token=tok-plex')
  })

  it('asks for JSON (a safelisted header) and never sends the token as a header', async () => {
    const { c, fetchFn } = client({ '/identity': {}, '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: {} } })
    await c.ping()
    const init = fetchFn.mock.calls[0][1] as RequestInit
    expect(init.headers).toEqual({ Accept: 'application/json' })
  })

  it('newest albums across the music libraries, mapped', async () => {
    const { c, calls } = client({ '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { Metadata: [albumMeta('a1')] } } })
    await expect(c.newestAlbums(5)).resolves.toEqual([
      { id: 'a1', sourceId: 'plex', title: 'Album a1', artist: 'Lina Holm', year: 2021, coverId: '/library/metadata/a1/thumb/1', songCount: 9 },
    ])
    const q = calls.find((x) => x.startsWith('/library/sections/3/all'))!
    expect(q).toMatch(/type=9/)
    expect(q).toMatch(/sort=addedAt%3Adesc/)
    expect(q).toMatch(/X-Plex-Container-Size=5/)
  })

  it('an album with its tracks; each track carries its part key as the stream hint', async () => {
    const { c } = client({
      '/library/metadata/al1': { MediaContainer: { Metadata: [albumMeta('al1')] } },
      '/library/metadata/al1/children': { MediaContainer: { Metadata: [trackMeta('1')] } },
    })
    const { album, tracks } = await c.album('al1')
    expect(album.title).toBe('Album al1')
    expect(tracks[0]).toEqual({
      id: '1', sourceId: 'plex', title: 'Song 1', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', durationSec: 198,
      coverId: '/library/metadata/al1/thumb/1', track: 1, stream: '/library/parts/10/1700/file.flac', suffix: 'flac',
    })
  })

  it('a track by another artist on a compilation shows that artist', async () => {
    const { c } = client({
      '/library/metadata/al1': { MediaContainer: { Metadata: [albumMeta('al1')] } },
      '/library/metadata/al1/children': { MediaContainer: { Metadata: [trackMeta('2', { originalTitle: 'Gäst' })] } },
    })
    expect((await c.album('al1')).tracks[0].artist).toBe('Gäst')
  })

  it('audio playlists and their items', async () => {
    const { c, calls } = client({
      '/playlists': { MediaContainer: { Metadata: [{ ratingKey: 'p1', title: 'Kväll', leafCount: 2, composite: '/playlists/p1/composite/1' }] } },
      '/playlists/p1': { MediaContainer: { Metadata: [{ ratingKey: 'p1', title: 'Kväll', leafCount: 2 }] } },
      '/playlists/p1/items': { MediaContainer: { Metadata: [trackMeta('3')] } },
    })
    await expect(c.playlists()).resolves.toEqual([{ id: 'p1', sourceId: 'plex', title: 'Kväll', songCount: 2, coverId: '/playlists/p1/composite/1' }])
    expect(calls[0]).toMatch(/playlistType=audio/)
    expect((await c.playlist('p1')).tracks.map((t) => t.id)).toEqual(['3'])
  })

  it('search reads the album and track hubs', async () => {
    const { c } = client({ '/hubs/search': { MediaContainer: { Hub: [
      { type: 'album', Metadata: [albumMeta('a1')] },
      { type: 'track', Metadata: [trackMeta('1')] },
      { type: 'movie', Metadata: [{ ratingKey: 'm1', type: 'movie', title: 'Film' }] },
    ] } } })
    const r = await c.search('lina')
    expect(r.albums.map((a) => a.id)).toEqual(['a1'])
    expect(r.tracks.map((t) => t.id)).toEqual(['1'])
  })

  it('stream: the part file with the token when the hint is there', () => {
    const { c } = client({})
    expect(c.streamUrl('1', '/library/parts/10/1700/file.flac')).toBe('http://plex.local:32400/library/parts/10/1700/file.flac?X-Plex-Token=tok-plex')
  })

  it('stream without a hint: the universal audio transcoder for that item', () => {
    const { c } = client({})
    const url = new URL(c.streamUrl('1'))
    expect(url.pathname).toBe('/music/:/transcode/universal/start.mp3')
    expect(url.searchParams.get('path')).toBe('/library/metadata/1')
    expect(url.searchParams.get('X-Plex-Token')).toBe('tok-plex')
    expect(url.searchParams.get('X-Plex-Client-Identifier')).toBe('cid')
  })

  it('covers go through the photo transcoder at the asked size', () => {
    const { c } = client({})
    const url = new URL(c.coverUrl('/library/metadata/a1/thumb/1', 300))
    expect(url.pathname).toBe('/photo/:/transcode')
    expect(url.searchParams.get('url')).toBe('/library/metadata/a1/thumb/1')
    expect(url.searchParams.get('width')).toBe('300')
  })

  it('no server lyrics on Plex: null without asking', async () => {
    const { c, fetchFn } = client({})
    await expect(c.lyrics('1')).resolves.toBeNull()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('random songs from the music libraries; radio errors give an empty list', async () => {
    const { c, calls } = client({ '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { Metadata: [trackMeta('4')] } } })
    expect((await c.randomSongs(10)).map((t) => t.id)).toEqual(['4'])
    expect(calls.find((x) => x.startsWith('/library/sections/3/all'))).toMatch(/sort=random/)
    const { c: broken } = client({}, { '/library/sections': 500 })
    await expect(broken.randomSongs()).resolves.toEqual([])
  })

  it('played marks the item watched on the server; now playing sends nothing', async () => {
    const { c, calls } = client({ '/:/scrobble': {} })
    await c.scrobble('1', { submission: false })
    expect(calls).toEqual([])
    await c.scrobble('1', { submission: true })
    expect(calls[0]).toMatch(/^\/:\/scrobble\?key=1&identifier=com\.plexapp\.plugins\.library/)
  })

  it('a rejected token is an auth error without the address or token', async () => {
    const { c } = client({ '/identity': {} }, { '/identity': 401 })
    const err = await c.ping().catch((e: Error) => e)
    expect(err).toMatchObject({ kind: 'auth' })
    expect(String((err as Error).message)).not.toMatch(/tok-plex|plex\.local/)
  })

  it('songs carry year, play count, bitrate and size (v2)', async () => {
    const { c } = client({ '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { Metadata: [trackMeta('1', { parentYear: 2018, viewCount: 3, Genre: [{ tag: 'Folk' }], Media: [{ container: 'flac', bitrate: 900, Part: [{ key: '/p/1', size: 30_000_000 }] }] })] } } })
    const [t] = await c.randomSongs(1)
    expect(t).toMatchObject({ year: 2018, playCount: 3, genre: 'Folk', bitRate: 900, sizeBytes: 30_000_000 })
  })

  describe('library listing', () => {
    it('albums: a page of albums by title, from the music libraries', async () => {
      const { c, calls } = client({ '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { Metadata: [albumMeta('a1')] } } })
      const out = await c.albums!(60, 30)
      const call = calls.find((x) => x.startsWith('/library/sections/3/all'))!
      expect(call).toContain('type=9')
      expect(call).toContain('sort=titleSort')
      expect(call).toContain('X-Plex-Container-Start=60')
      expect(call).toContain('X-Plex-Container-Size=30')
      expect(out[0]).toEqual(expect.objectContaining({ id: 'a1' }))
    })

    it('artists: type 8, with the artist picture', async () => {
      const { c } = client({ '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { Metadata: [{ ratingKey: 'r1', type: 'artist', title: 'Abba', thumb: '/library/metadata/r1/thumb/1', childCount: 5 }] } } })
      expect(await c.artists!()).toEqual([{ id: 'r1', sourceId: 'plex', name: 'Abba', coverId: '/library/metadata/r1/thumb/1', albumCount: 5 }])
    })

    it('artistAlbums: the artist children', async () => {
      const { c } = client({ '/library/metadata/r1/children': { MediaContainer: { Metadata: [albumMeta('a2')] } } })
      expect((await c.artistAlbums!('r1'))[0].id).toBe('a2')
    })

    it('songs: type 10 by title, paged', async () => {
      const { c, calls } = client({ '/library/sections': SECTIONS, '/library/sections/3/all': { MediaContainer: { Metadata: [trackMeta('1')] } } })
      const out = await c.songs!(100, 100)
      const call = calls.find((x) => x.startsWith('/library/sections/3/all'))!
      expect(call).toContain('type=10')
      expect(call).toContain('X-Plex-Container-Start=100')
      expect(out[0].id).toBe('1')
    })
  })
})
