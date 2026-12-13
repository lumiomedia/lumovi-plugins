import { md5 } from './md5'
import { SourceError, type Album, type MusicSource, type Playlist, type Track } from '../model'

const API_VERSION = '1.16.1'
const CLIENT = 'lumovi'
const REQUEST_TIMEOUT_MS = 10_000

type Json = Record<string, unknown>

export interface SubsonicDeps {
  fetch?: typeof fetch
  /** Saltet byts per API-anrop (medieadresser: ett per klient); testerna låser det. */
  salt?: () => string
}

export interface SubsonicClient {
  ping(): Promise<{ songCount?: number }>
  newestAlbums(size?: number): Promise<Album[]>
  recentAlbums(size?: number): Promise<Album[]>
  album(id: string): Promise<{ album: Album; tracks: Track[] }>
  playlists(): Promise<Playlist[]>
  playlist(id: string): Promise<{ playlist: Playlist; tracks: Track[] }>
  search(query: string, size?: number): Promise<{ albums: Album[]; tracks: Track[] }>
  streamUrl(trackId: string): string
  coverUrl(coverId: string, size: number): string
}

function randomSalt(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const list = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : [])
const opt = <T,>(v: T | undefined | ''): T | undefined => (v === '' ? undefined : v)

export function createSubsonicClient(src: MusicSource, deps: SubsonicDeps = {}): SubsonicClient {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const salt = deps.salt ?? randomSalt
  const base = src.url.trim().replace(/\/+$/, '')

  // Ström- och omslagsadresser får ETT salt per klient: samma låt/omslag ger
  // samma adress, så <img> inte laddar om vid varje rendering och webbläsarens
  // cache träffar. Subsonic tillåter att saltet återanvänds.
  const mediaSalt = salt()

  function url(method: string, params: Record<string, string | number> = {}, s: string = salt()): string {
    const q = new URLSearchParams({ u: src.user, t: md5(src.password + s), s, v: API_VERSION, c: CLIENT, f: 'json' })
    for (const [k, v] of Object.entries(params)) q.set(k, String(v))
    return `${base}/rest/${method}?${q.toString()}`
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
    async search(query, size = 20) {
      const r = ((await call('search3', { query, albumCount: size, songCount: size, artistCount: 0 })).searchResult3 ?? {}) as Json
      return { albums: list(r.album).map((a) => clean(toAlbum(a))), tracks: list(r.song).map((t) => clean(toTrack(t))) }
    },
    streamUrl: (trackId) => url('stream', { id: trackId }, mediaSalt),
    coverUrl: (coverId, size) => url('getCoverArt', { id: coverId, size }, mediaSalt),
  }
}
