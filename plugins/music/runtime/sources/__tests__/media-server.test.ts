import { describe, expect, it, vi } from 'vitest'
import { createMediaServerClient } from '../media-server'
import type { MusicSource } from '../../model'

const JF: MusicSource = { id: 'jellyfin', kind: 'jellyfin', label: 'Hemmabio', url: 'http://jf.local:8096', user: 'jerry' }
const EMBY: MusicSource = { id: 'emby', kind: 'emby', label: 'Emby', url: 'http://emby.local:8096', user: 'jerry' }
const CREDS = { base: 'http://jf.local:8096', userId: 'u1', token: 'tok-jf', deviceId: 'dev-1' }

const audio = (id: string, extra: Record<string, unknown> = {}) => ({
  Id: id, Name: `Song ${id}`, Type: 'Audio', Artists: ['Lina Holm'], AlbumArtist: 'Lina Holm', Album: 'Kvällsljus', AlbumId: 'al1',
  RunTimeTicks: 1_980_000_000, IndexNumber: Number(id), AlbumPrimaryImageTag: 'tag', ...extra,
})
const albumItem = (id: string, extra: Record<string, unknown> = {}) => ({
  Id: id, Name: `Album ${id}`, Type: 'MusicAlbum', AlbumArtist: 'Lina Holm', ProductionYear: 2021, ChildCount: 9,
  RunTimeTicks: 24_000_000_000, ImageTags: { Primary: 'x' }, ...extra,
})

function server(routes: Record<string, unknown>, status: Record<string, number> = {}) {
  const calls: string[] = []
  const fetchFn = vi.fn(async (input: string, init?: RequestInit) => {
    const url = new URL(String(input))
    calls.push(`${init?.method ?? 'GET'} ${url.pathname}${url.search}`)
    const st = status[url.pathname] ?? 200
    const body = routes[url.pathname]
    if (body === undefined && st === 200) return { ok: false, status: 404, json: async () => ({}) } as Response
    return { ok: st < 300, status: st, json: async () => body } as Response
  })
  return { fetchFn, calls }
}

const client = (routes: Record<string, unknown>, opts: { src?: MusicSource; status?: Record<string, number> } = {}) => {
  const s = server(routes, opts.status)
  return { ...s, c: createMediaServerClient(opts.src ?? JF, CREDS, { fetch: s.fetchFn as unknown as typeof fetch }) }
}

describe('Jellyfin/Emby music client', () => {
  it('ping asks the server and counts songs', async () => {
    const { c } = client({ '/System/Info': { Id: 's1' }, '/Items/Counts': { SongCount: 1234 } })
    await expect(c.ping()).resolves.toEqual({ songCount: 1234 })
  })

  it('every call carries the token as api_key, never as a header', async () => {
    const { c, fetchFn, calls } = client({ '/System/Info': {}, '/Items/Counts': {} })
    await c.ping()
    expect(calls[0]).toContain('api_key=tok-jf')
    const init = fetchFn.mock.calls[0][1] as RequestInit | undefined
    expect(JSON.stringify(init?.headers ?? {})).not.toContain('tok-jf')
  })

  it('newest albums: the user’s music albums, newest first, mapped', async () => {
    const { c, calls } = client({ '/Users/u1/Items': { Items: [albumItem('a1')] } })
    await expect(c.newestAlbums(5)).resolves.toEqual([
      { id: 'a1', sourceId: 'jellyfin', title: 'Album a1', artist: 'Lina Holm', year: 2021, coverId: 'a1', songCount: 9, durationSec: 2400 },
    ])
    expect(calls[0]).toMatch(/IncludeItemTypes=MusicAlbum/)
    expect(calls[0]).toMatch(/SortBy=DateCreated/)
    expect(calls[0]).toMatch(/SortOrder=Descending/)
    expect(calls[0]).toMatch(/Limit=5/)
  })

  it('an album: its tracks in disc/track order, cover from the album image tag', async () => {
    const { c, calls } = client({
      '/Users/u1/Items/al1': albumItem('al1'),
      '/Users/u1/Items': { Items: [audio('1', { Container: 'flac' }), audio('2', { AlbumPrimaryImageTag: undefined, ImageTags: {} })] },
    })
    const { album, tracks } = await c.album('al1')
    expect(album.title).toBe('Album al1')
    expect(tracks[0]).toEqual({ id: '1', sourceId: 'jellyfin', title: 'Song 1', artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'al1', durationSec: 198, coverId: 'al1', track: 1, suffix: 'flac' })
    expect(tracks[1].coverId).toBeUndefined()
    expect(calls[1]).toMatch(/ParentId=al1/)
    expect(calls[1]).toMatch(/SortBy=ParentIndexNumber%2CIndexNumber/)
  })

  it('playlists: only audio playlists', async () => {
    const { c } = client({ '/Users/u1/Items': { Items: [
      { Id: 'p1', Name: 'Kväll', Type: 'Playlist', MediaType: 'Audio', ChildCount: 3, ImageTags: { Primary: 'x' } },
      { Id: 'p2', Name: 'Filmer', Type: 'Playlist', MediaType: 'Video' },
    ] } })
    await expect(c.playlists()).resolves.toEqual([{ id: 'p1', sourceId: 'jellyfin', title: 'Kväll', songCount: 3, coverId: 'p1' }])
  })

  it('a playlist’s tracks come from the playlist endpoint', async () => {
    const { c } = client({
      '/Users/u1/Items/p1': { Id: 'p1', Name: 'Kväll', Type: 'Playlist', MediaType: 'Audio' },
      '/Playlists/p1/Items': { Items: [audio('3')] },
    })
    const { playlist, tracks } = await c.playlist('p1')
    expect(playlist.title).toBe('Kväll')
    expect(tracks.map((t) => t.id)).toEqual(['3'])
  })

  it('search splits albums and songs', async () => {
    const { c, calls } = client({ '/Users/u1/Items': { Items: [albumItem('a1'), audio('1')] } })
    const r = await c.search('lina', 20)
    expect(r.albums.map((a) => a.id)).toEqual(['a1'])
    expect(r.tracks.map((t) => t.id)).toEqual(['1'])
    expect(calls[0]).toMatch(/SearchTerm=lina/)
  })

  it('the stream address uses the universal audio endpoint with the token', () => {
    const { c } = client({})
    const url = new URL(c.streamUrl('t9'))
    expect(url.origin + url.pathname).toBe('http://jf.local:8096/Audio/t9/universal')
    expect(url.searchParams.get('api_key')).toBe('tok-jf')
    expect(url.searchParams.get('UserId')).toBe('u1')
    expect(url.searchParams.get('DeviceId')).toBe('dev-1')
    expect(url.searchParams.get('TranscodingContainer')).toBe('mp3')
  })

  it('covers come from the item image without the token', () => {
    const { c } = client({})
    expect(c.coverUrl('al1', 300)).toBe('http://jf.local:8096/Items/al1/Images/Primary?maxWidth=300&quality=90')
  })

  it('Jellyfin lyrics: timed lines from ticks; plain when there are no times', async () => {
    const { c } = client({ '/Audio/t1/Lyrics': { Lyrics: [{ Text: 'Hej', Start: 12_500_000 }, { Text: 'Då', Start: 40_000_000 }] } })
    await expect(c.lyrics('t1')).resolves.toEqual({ synced: [{ timeSec: 1.25, text: 'Hej' }, { timeSec: 4, text: 'Då' }], plain: null })
    const { c: c2 } = client({ '/Audio/t1/Lyrics': { Lyrics: [{ Text: 'Hej' }, { Text: 'Då' }] } })
    await expect(c2.lyrics('t1')).resolves.toEqual({ synced: null, plain: ['Hej', 'Då'] })
  })

  it('no lyrics (404) or Emby: null, so the chain moves on', async () => {
    const { c } = client({})
    await expect(c.lyrics('t1')).resolves.toBeNull()
    const { c: e, fetchFn } = client({}, { src: EMBY })
    await expect(e.lyrics('t1')).resolves.toBeNull()
    expect(fetchFn).not.toHaveBeenCalled()
  })

  it('radio: instant mix for similar, random songs, top songs by artist', async () => {
    const { c, calls } = client({ '/Items/t1/InstantMix': { Items: [audio('5')] }, '/Users/u1/Items': { Items: [audio('6')] } })
    expect((await c.similar('t1', 10)).map((t) => t.id)).toEqual(['5'])
    expect((await c.randomSongs(10)).map((t) => t.id)).toEqual(['6'])
    expect(calls[1]).toMatch(/SortBy=Random/)
    await c.topSongs('Lina Holm', 5)
    expect(calls[2]).toMatch(/Artists=Lina\+Holm/)
    expect(calls[2]).toMatch(/SortBy=PlayCount/)
  })

  it('radio never breaks playback: a failing server gives an empty list', async () => {
    const { c } = client({}, { status: { '/Items/t1/InstantMix': 500 } })
    await expect(c.similar('t1')).resolves.toEqual([])
  })

  it('scrobble: now playing as a session report, played marks the item played', async () => {
    const { c, calls } = client({ '/Sessions/Playing': {}, '/Users/u1/PlayedItems/t1': {} })
    await c.scrobble('t1', { submission: false })
    await c.scrobble('t1', { submission: true, startedAtMs: 1_700_000_000_000 })
    expect(calls[0]).toMatch(/^POST \/Sessions\/Playing/)
    expect(calls[1]).toMatch(/^POST \/Users\/u1\/PlayedItems\/t1/)
  })

  it('a rejected token is an auth error without URL or token in the message', async () => {
    const { c } = client({ '/System/Info': {} }, { status: { '/System/Info': 401 } })
    const err = await c.ping().catch((e: Error) => e)
    expect((err as { kind?: string }).kind).toBe('auth')
    expect(String((err as Error).message)).not.toMatch(/tok-jf|jf\.local/)
  })

  it('an unreachable server is "unreachable"', async () => {
    const c = createMediaServerClient(JF, CREDS, { fetch: (async () => { throw new TypeError('Failed to fetch') }) as unknown as typeof fetch })
    await expect(c.ping()).rejects.toMatchObject({ kind: 'unreachable' })
  })

  it('songs carry year, genre, favourite, play count and size (v2)', async () => {
    const { c } = client({ '/Users/u1/Items': { Items: [audio('1', { ProductionYear: 2019, Genres: ['Rock'], UserData: { IsFavorite: true, PlayCount: 7 }, MediaSources: [{ Size: 9_000_000, Bitrate: 320000 }] })] } })
    const [t] = await c.randomSongs(1)
    expect(t).toMatchObject({ year: 2019, genre: 'Rock', starred: true, playCount: 7, sizeBytes: 9_000_000, bitRate: 320 })
  })

  it('setFavorite adds and removes the item from the user’s favourites', async () => {
    const { c, calls } = client({ '/Users/u1/FavoriteItems/t1': {} })
    await c.setFavorite!('t1', 'track', true)
    await c.setFavorite!('t1', 'track', false)
    expect(calls[0]).toMatch(/^POST \/Users\/u1\/FavoriteItems\/t1/)
    expect(calls[1]).toMatch(/^DELETE \/Users\/u1\/FavoriteItems\/t1/)
  })

  describe('library listing', () => {
    it('albums: a page of albums sorted by name', async () => {
      const { c, calls } = client({ '/Users/u1/Items': { Items: [albumItem('a1')] } })
      const out = await c.albums!(60, 30)
      expect(calls[0]).toContain('IncludeItemTypes=MusicAlbum')
      expect(calls[0]).toContain('SortBy=SortName')
      expect(calls[0]).toContain('StartIndex=60')
      expect(calls[0]).toContain('Limit=30')
      expect(out[0]).toEqual(expect.objectContaining({ id: 'a1', title: 'Album a1' }))
    })

    it('artists: album artists by name', async () => {
      const { c, calls } = client({ '/Artists/AlbumArtists': { Items: [{ Id: 'r1', Name: 'Abba', ImageTags: { Primary: 'x' }, AlbumCount: 4 }] } })
      expect(await c.artists!()).toEqual([{ id: 'r1', sourceId: 'jellyfin', name: 'Abba', coverId: 'r1', albumCount: 4 }])
      expect(calls[0]).toContain('UserId=u1')
    })

    it('artistAlbums: the albums for one artist', async () => {
      const { c, calls } = client({ '/Users/u1/Items': { Items: [albumItem('a2')] } })
      const out = await c.artistAlbums!('r1')
      expect(calls[0]).toContain('ArtistIds=r1')
      expect(out[0].id).toBe('a2')
    })

    it('songs: a page of audio items', async () => {
      const { c, calls } = client({ '/Users/u1/Items': { Items: [audio('1')] } })
      const out = await c.songs!(100, 100)
      expect(calls[0]).toContain('IncludeItemTypes=Audio')
      expect(calls[0]).toContain('StartIndex=100')
      expect(out[0].id).toBe('1')
    })
  })
})
