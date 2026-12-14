import { SourceError, type Album, type Artist, type MusicSource, type Playlist, type Track } from '../model'
import type { LinkedCredentials } from './linked-sources'
import type { MusicClient } from './subsonic'

/**
 * PLEX — musikbiblioteken (sektioner av typen `artist`) på den server
 * Plex-pluginet är inloggat på, med serverns egen token.
 *
 * Token som frågeparameter (`X-Plex-Token`) och bara `Accept` som rubrik — en
 * säker rubrik, så webbvyn gör inga CORS-förfrågningar i förväg. Fel bär
 * aldrig adress eller token.
 *
 * Varje låt bär sin part-nyckel som `stream`; uppspelningen hämtar då filen
 * direkt. Utan nyckel (äldre kö) går den via Plex universella omkodare.
 */

const REQUEST_TIMEOUT_MS = 10_000

type Json = Record<string, unknown>

export interface PlexDeps {
  fetch?: typeof fetch
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T
const container = (body: Json): Json => ((body.MediaContainer as Json | undefined) ?? {})
const metadata = (body: Json): Json[] => {
  const m = container(body).Metadata
  return Array.isArray(m) ? (m as Json[]) : []
}

export function createPlexClient(src: MusicSource, creds: LinkedCredentials, deps: PlexDeps = {}): MusicClient {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const base = creds.base.replace(/\/+$/, '')
  let sectionKeys: Promise<string[]> | null = null

  function url(path: string, params: Record<string, string | number | undefined> = {}): string {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v))
    q.set('X-Plex-Token', creds.token)
    return `${base}${path}?${q.toString()}`
  }

  async function get(path: string, params?: Record<string, string | number | undefined>): Promise<Json> {
    let res: Response
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS)
    try {
      res = await doFetch(url(path, params), { headers: { Accept: 'application/json' }, signal: abort.signal })
    } catch {
      throw new SourceError('unreachable', 'Could not reach the Plex server')
    } finally {
      clearTimeout(timer)
    }
    if (res.status === 401 || res.status === 403) throw new SourceError('auth', 'The Plex server rejected the login')
    if (!res.ok) throw new SourceError('server', `The Plex server answered with status ${res.status}`)
    try {
      return ((await res.json()) ?? {}) as Json
    } catch {
      throw new SourceError('server', 'The Plex server sent an unreadable answer')
    }
  }

  /** Musikbibliotekens nycklar; hämtas en gång per klient. */
  function sections(): Promise<string[]> {
    if (!sectionKeys) {
      sectionKeys = get('/library/sections').then((body) => {
        const dirs = container(body).Directory
        return (Array.isArray(dirs) ? (dirs as Json[]) : []).filter((d) => d.type === 'artist').map((d) => str(d.key))
      })
      sectionKeys.catch(() => { sectionKeys = null })
    }
    return sectionKeys
  }

  async function acrossSections(params: Record<string, string | number>): Promise<Json[]> {
    const keys = await sections()
    const pages = await Promise.all(keys.map((k) => get(`/library/sections/${encodeURIComponent(k)}/all`, params)))
    return pages.flatMap(metadata)
  }

  const toAlbum = (a: Json): Album => clean({
    id: str(a.ratingKey),
    sourceId: src.id,
    title: str(a.title),
    artist: str(a.parentTitle),
    year: num(a.year),
    coverId: str(a.thumb) || undefined,
    songCount: num(a.leafCount),
    durationSec: num(a.duration) === undefined ? undefined : Math.round((num(a.duration) ?? 0) / 1000),
  })
  const toTrack = (t: Json): Track => {
    const media = Array.isArray(t.Media) ? (t.Media as Json[])[0] : undefined
    const part = media && Array.isArray(media.Part) ? (media.Part as Json[])[0] : undefined
    return clean({
      id: str(t.ratingKey),
      sourceId: src.id,
      title: str(t.title),
      // Samlingsskivor: låtens egen artist står i originalTitle.
      artist: str(t.originalTitle) || str(t.grandparentTitle),
      album: str(t.parentTitle),
      albumId: str(t.parentRatingKey) || undefined,
      durationSec: num(t.duration) === undefined ? undefined : Math.round((num(t.duration) ?? 0) / 1000),
      coverId: str(t.thumb) || str(t.parentThumb) || undefined,
      track: num(t.index),
      stream: str(part?.key) || undefined,
      suffix: str(media?.container).toLowerCase() || undefined,
      year: num(t.parentYear) ?? num(t.year),
      genre: str((Array.isArray(t.Genre) ? (t.Genre as Json[])[0] : undefined)?.tag) || undefined,
      playCount: num(t.viewCount),
      bitRate: num(media?.bitrate),
      sizeBytes: num(part?.size),
    }) as Track
  }
  const toPlaylist = (p: Json): Playlist => clean({
    id: str(p.ratingKey),
    sourceId: src.id,
    title: str(p.title),
    songCount: num(p.leafCount),
    coverId: str(p.composite) || str(p.thumb) || undefined,
  })
  const onlyTracks = (list: Json[]) => list.filter((m) => !m.type || m.type === 'track').map(toTrack)
  const soft = async (load: () => Promise<Track[]>): Promise<Track[]> => {
    try { return await load() } catch { return [] }
  }
  const page = (size: number) => ({ 'X-Plex-Container-Start': 0, 'X-Plex-Container-Size': size })

  return {
    async ping() {
      await get('/identity')
      try {
        const keys = await sections()
        const totals = await Promise.all(keys.map(async (k) => num(container(await get(`/library/sections/${encodeURIComponent(k)}/all`, { type: 10, ...page(0) })).totalSize) ?? 0))
        return keys.length ? { songCount: totals.reduce((a, b) => a + b, 0) } : {}
      } catch {
        return {}
      }
    },
    async newestAlbums(size = 30) {
      const all = await acrossSections({ type: 9, sort: 'addedAt:desc', ...page(size) })
      return all.sort((a, b) => (num(b.addedAt) ?? 0) - (num(a.addedAt) ?? 0)).slice(0, size).map(toAlbum)
    },
    async recentAlbums(size = 10) {
      const all = await acrossSections({ type: 9, sort: 'lastViewedAt:desc', ...page(size) })
      return all.filter((a) => num(a.lastViewedAt))
        .sort((a, b) => (num(b.lastViewedAt) ?? 0) - (num(a.lastViewedAt) ?? 0)).slice(0, size).map(toAlbum)
    },
    async album(id) {
      const key = encodeURIComponent(id)
      const [a, children] = await Promise.all([get(`/library/metadata/${key}`), get(`/library/metadata/${key}/children`)])
      return { album: toAlbum(metadata(a)[0] ?? {}), tracks: onlyTracks(metadata(children)) }
    },
    async playlists() {
      return metadata(await get('/playlists', { playlistType: 'audio' })).map(toPlaylist)
    },
    async playlist(id) {
      const key = encodeURIComponent(id)
      const [p, list] = await Promise.all([get(`/playlists/${key}`), get(`/playlists/${key}/items`)])
      return { playlist: toPlaylist(metadata(p)[0] ?? {}), tracks: onlyTracks(metadata(list)) }
    },
    async albums(offset, size) {
      const all = await acrossSections({ type: 9, sort: 'titleSort', 'X-Plex-Container-Start': offset, 'X-Plex-Container-Size': size })
      return all.map(toAlbum)
    },
    async artists() {
      const all = await acrossSections({ type: 8, sort: 'titleSort', ...page(5000) })
      return all.map((a) => clean({ id: str(a.ratingKey), sourceId: src.id, name: str(a.title), coverId: str(a.thumb) || undefined, albumCount: num(a.childCount) }) as Artist)
    },
    async artistAlbums(artistId) {
      return metadata(await get(`/library/metadata/${encodeURIComponent(artistId)}/children`)).filter((m) => !m.type || m.type === 'album').map(toAlbum)
    },
    async songs(offset, size) {
      return onlyTracks(await acrossSections({ type: 10, sort: 'titleSort', 'X-Plex-Container-Start': offset, 'X-Plex-Container-Size': size }))
    },
    async search(query, size = 20) {
      const hubs = container(await get('/hubs/search', { query, limit: size })).Hub
      const list = Array.isArray(hubs) ? (hubs as Json[]) : []
      const of = (type: string) => list.filter((h) => h.type === type).flatMap((h) => (Array.isArray(h.Metadata) ? (h.Metadata as Json[]) : []))
      return { albums: of('album').slice(0, size).map(toAlbum), tracks: of('track').slice(0, size).map(toTrack) }
    },
    streamUrl(trackId, hint) {
      if (hint && hint.startsWith('/')) return url(hint)
      return url('/music/:/transcode/universal/start.mp3', {
        path: `/library/metadata/${trackId}`,
        protocol: 'http',
        directPlay: 0,
        directStream: 1,
        mediaIndex: 0,
        partIndex: 0,
        'X-Plex-Client-Identifier': creds.deviceId ?? 'lumovi-music',
        'X-Plex-Product': 'Lumovi',
      })
    },
    coverUrl(coverId, size) {
      return url('/photo/:/transcode', { width: size, height: size, minSize: 1, upscale: 1, url: coverId })
    },
    async lyrics() {
      return null
    },
    similar: (trackId, count = 20) => soft(async () => onlyTracks(metadata(await get(`/library/metadata/${encodeURIComponent(trackId)}/nearest`, { limit: count })))),
    topSongs: (artist, count = 20) => soft(async () => {
      const hubs = container(await get('/hubs/search', { query: artist, limit: count * 2 })).Hub
      const tracks = (Array.isArray(hubs) ? (hubs as Json[]) : []).filter((h) => h.type === 'track')
        .flatMap((h) => (Array.isArray(h.Metadata) ? (h.Metadata as Json[]) : []))
        .filter((t) => str(t.grandparentTitle).toLowerCase() === artist.toLowerCase() || str(t.originalTitle).toLowerCase() === artist.toLowerCase())
      return tracks.sort((a, b) => (num(b.viewCount) ?? 0) - (num(a.viewCount) ?? 0)).slice(0, count).map(toTrack)
    }),
    randomSongs: (count = 30) => soft(async () => onlyTracks(await acrossSections({ type: 10, sort: 'random', ...page(count) })).slice(0, count)),
    async scrobble(trackId, { submission }) {
      // Plex har ingen enkel "spelas nu" utan en hel uppspelningssession.
      if (!submission) return
      await get('/:/scrobble', { key: trackId, identifier: 'com.plexapp.plugins.library' }).catch(() => undefined)
    },
  }
}
