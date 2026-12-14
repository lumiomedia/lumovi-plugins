import { SourceError, type Album, type Artist, type MusicSource, type Playlist, type Track } from '../model'
import type { ServerLyrics } from '../lyrics/lyrics-source'

const REQUEST_TIMEOUT_MS = 10_000

type Json = Record<string, unknown>

export interface SubsonicDeps {
  fetch?: typeof fetch
}

/**
 * Det en musikkälla kan. Navidrome/Subsonic, Jellyfin/Emby och Plex har var
 * sin klient med samma form (media-server.ts, plex.ts).
 */
export interface MusicClient {
  ping(): Promise<{ songCount?: number }>
  newestAlbums(size?: number): Promise<Album[]>
  recentAlbums(size?: number): Promise<Album[]>
  album(id: string): Promise<{ album: Album; tracks: Track[] }>
  playlists(): Promise<Playlist[]>
  playlist(id: string): Promise<{ playlist: Playlist; tracks: Track[] }>
  search(query: string, size?: number): Promise<{ albums: Album[]; tracks: Track[] }>
  /** `hint`: låtens `stream` (källans egen ledtråd, t.ex. Plex part-nyckel). */
  streamUrl(trackId: string, hint?: string): string
  coverUrl(coverId: string, size: number): string
  /** Serverns egna texter (OpenSubsonic); `null` när de saknas eller servern inte kan frågan. */
  lyrics(trackId: string): Promise<ServerLyrics | null>
  /** Radio. Tom lista när servern inte kan frågan eller inget hittar. */
  similar(trackId: string, count?: number): Promise<Track[]>
  topSongs(artist: string, count?: number): Promise<Track[]>
  randomSongs(count?: number): Promise<Track[]>
  /** Anmäl till användarens egen server: "spelas nu" (`submission: false`) eller spelad. */
  scrobble(trackId: string, options: { submission: boolean; startedAtMs?: number }): Promise<void>
  /** Spara favoriten hos källan. Saknas när källan inte har favoriter (de sparas då bara i appen). */
  setFavorite?(id: string, kind: 'track' | 'album', on: boolean): Promise<void>
  /** Biblioteket (steg 2). Valfria: en källa utan dem hoppas över och nämns på sidan. */
  /** Alla album A–Ö, en sida i taget. */
  albums?(offset: number, size: number): Promise<Album[]>
  artists?(): Promise<Artist[]>
  artistAlbums?(artistId: string): Promise<Album[]>
  /** Alla låtar, en sida i taget (källans egen ordning). */
  songs?(offset: number, size: number): Promise<Track[]>
}

/** Det äldre namnet; samma form. */
export type SubsonicClient = MusicClient

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const list = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : [])
const opt = <T,>(v: T | undefined | ''): T | undefined => (v === '' ? undefined : v)

export function createSubsonicClient(src: MusicSource, deps: SubsonicDeps = {}): SubsonicClient {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  // Allt går via värden (music_proxy.rs): den lägger på u/t/s/v/c/f, så inga
  // uppgifter finns i adresserna — inte i <audio>, <img> eller mediesessionen.
  // Samma låt ger alltid samma adress, så omslag cachas.
  const base = `/api/music/rest/${encodeURIComponent(src.id)}`

  function url(method: string, params: Record<string, string | number> = {}): string {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) q.set(k, String(v))
    const qs = q.toString()
    return `${base}/${method}${qs ? `?${qs}` : ''}`
  }

  async function call(method: string, params?: Record<string, string | number>): Promise<Json> {
    let res: Response
    // En adress som aldrig svarar ska inte lämna "Laddar…" i en minut.
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS)
    try {
      res = await doFetch(url(method, params), { signal: abort.signal })
    } catch {
      throw new SourceError('unreachable', 'Could not reach the music server')
    } finally {
      clearTimeout(timer)
    }
    if (res.status === 401 || res.status === 403) throw new SourceError('auth', 'The music server rejected the login')
    // Värden känner inte id:t (raderat, eller uppgifterna finns på en annan enhet).
    if (res.status === 404 && (await res.json().catch(() => null) as Json | null)?.error === 'unknown_source') {
      throw new SourceError('auth', 'The music login is missing on this device')
    }
    if (res.status === 502 || res.status === 504) throw new SourceError('unreachable', 'Could not reach the music server')
    if (!res.ok) throw new SourceError('server', `The music server answered with status ${res.status}`)
    let body: Json
    try {
      body = (await res.json()) as Json
    } catch {
      throw new SourceError('server', 'The music server sent an unreadable answer')
    }
    const r = body['subsonic-response'] as Json | undefined
    if (!r) throw new SourceError('server', 'The address does not look like a Subsonic server')
    if (r.status !== 'ok') {
      const code = num((r.error as Json | undefined)?.code)
      if (code === 40 || code === 41 || code === 44) throw new SourceError('auth', 'The music server rejected the login')
      throw new SourceError('server', `The music server reported error ${code ?? 'unknown'}`)
    }
    return r
  }

  const toAlbum = (a: Json): Album => ({
    id: str(a.id),
    sourceId: src.id,
    title: str(a.name ?? a.title),
    artist: str(a.artist),
    year: num(a.year),
    coverId: opt(str(a.coverArt)),
    songCount: num(a.songCount),
    durationSec: num(a.duration),
    genre: opt(str(a.genre)),
    starred: a.starred ? true : undefined,
  })
  const toTrack = (t: Json): Track => ({
    id: str(t.id),
    sourceId: src.id,
    title: str(t.title),
    artist: str(t.artist),
    album: str(t.album),
    albumId: opt(str(t.albumId)),
    durationSec: num(t.duration),
    coverId: opt(str(t.coverArt)),
    track: num(t.track),
    suffix: opt(str(t.suffix).toLowerCase()),
    year: num(t.year),
    genre: opt(str(t.genre)),
    starred: t.starred ? true : undefined,
    playCount: num(t.playCount),
    bitDepth: num(t.bitDepth),
    sampleRate: num(t.samplingRate),
    bitRate: num(t.bitRate),
    sizeBytes: num(t.size),
  })
  const toPlaylist = (p: Json): Playlist => ({
    id: str(p.id),
    sourceId: src.id,
    title: str(p.name),
    songCount: num(p.songCount),
    coverId: opt(str(p.coverArt)),
  })
  const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T

  const albumList = async (type: 'newest' | 'recent', size: number) =>
    list(((await call('getAlbumList2', { type, size })).albumList2 as Json | undefined)?.album).map((a) => clean(toAlbum(a)))

  return {
    async ping() {
      await call('ping')
      // Antalet låtar är en bonus (källchipet): getScanStatus finns inte på
      // alla Subsonic-servrar, så ett fel där gör inte källan trasig.
      try {
        const count = num(((await call('getScanStatus')).scanStatus as Json | undefined)?.count)
        return count === undefined ? {} : { songCount: count }
      } catch {
        return {}
      }
    },
    newestAlbums: (size = 30) => albumList('newest', size),
    recentAlbums: (size = 10) => albumList('recent', size),
    async album(id) {
      const a = ((await call('getAlbum', { id })).album ?? {}) as Json
      return { album: clean(toAlbum(a)), tracks: list(a.song).map((t) => clean(toTrack(t))) }
    },
    async playlists() {
      return list(((await call('getPlaylists')).playlists as Json | undefined)?.playlist).map((p) => clean(toPlaylist(p)))
    },
    async playlist(id) {
      const p = ((await call('getPlaylist', { id })).playlist ?? {}) as Json
      return { playlist: clean(toPlaylist(p)), tracks: list(p.entry).map((t) => clean(toTrack(t))) }
    },
    async albums(offset, size) {
      return list(((await call('getAlbumList2', { type: 'alphabeticalByName', offset, size })).albumList2 as Json | undefined)?.album).map((a) => clean(toAlbum(a)))
    },
    async artists() {
      const index = list(((await call('getArtists')).artists as Json | undefined)?.index)
      return index.flatMap((i) => list(i.artist)).map((a) => clean({ id: str(a.id), sourceId: src.id, name: str(a.name), coverId: opt(str(a.coverArt)), albumCount: num(a.albumCount) }))
    },
    async artistAlbums(artistId) {
      return list(((await call('getArtist', { id: artistId })).artist as Json | undefined)?.album).map((a) => clean(toAlbum(a)))
    },
    async songs(offset, size) {
      const r = ((await call('search3', { query: '', songOffset: offset, songCount: size, albumCount: 0, artistCount: 0 })).searchResult3 ?? {}) as Json
      return list(r.song).map((t) => clean(toTrack(t)))
    },
    async search(query, size = 20) {
      const r = ((await call('search3', { query, albumCount: size, songCount: size, artistCount: 0 })).searchResult3 ?? {}) as Json
      return { albums: list(r.album).map((a) => clean(toAlbum(a))), tracks: list(r.song).map((t) => clean(toTrack(t))) }
    },
    streamUrl: (trackId) => url('stream', { id: trackId }),
    coverUrl: (coverId, size) => url('getCoverArt', { id: coverId, size }),
    async lyrics(trackId) {
      // Texter är en bonus: en äldre server, ett nätfel eller ett tomt svar är "ingen text".
      let versions: Json[]
      try {
        versions = list(((await call('getLyricsBySongId', { id: trackId })).lyricsList as Json | undefined)?.structuredLyrics)
      } catch {
        return null
      }
      let synced: ServerLyrics['synced'] = null
      let plain: ServerLyrics['plain'] = null
      for (const v of versions) {
        const lines = list(v.line)
        if (lines.length === 0) continue
        if (v.synced === true && !synced) {
          // `offset` i ms: positivt = texten kommer tidigare (OpenSubsonic, som LRC).
          const offsetSec = (num(v.offset) ?? 0) / 1000
          synced = lines
            .filter((l) => num(l.start) !== undefined)
            .map((l) => ({ timeSec: Math.max(0, Math.round(((num(l.start) ?? 0) / 1000 - offsetSec) * 1000) / 1000), text: str(l.value).trim() }))
          if (synced.length === 0) synced = null
        } else if (v.synced !== true && !plain) {
          plain = lines.map((l) => str(l.value).trim())
        }
      }
      return synced || plain ? { synced, plain } : null
    },
    async similar(trackId, count = 30) {
      try { return list(((await call('getSimilarSongs2', { id: trackId, count })).similarSongs2 as Json | undefined)?.song).map((t) => clean(toTrack(t))) } catch { return [] }
    },
    async topSongs(artist, count = 30) {
      try { return list(((await call('getTopSongs', { artist, count })).topSongs as Json | undefined)?.song).map((t) => clean(toTrack(t))) } catch { return [] }
    },
    async randomSongs(count = 30) {
      try { return list(((await call('getRandomSongs', { size: count })).randomSongs as Json | undefined)?.song).map((t) => clean(toTrack(t))) } catch { return [] }
    },
    async setFavorite(id, kind, on) {
      await call(on ? 'star' : 'unstar', kind === 'album' ? { albumId: id } : { id })
    },
    async scrobble(trackId, { submission, startedAtMs }) {
      await call('scrobble', { id: trackId, submission: String(submission), ...(submission && startedAtMs ? { time: startedAtMs } : {}) })
    },
  }
}
