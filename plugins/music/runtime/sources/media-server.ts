import { SourceError, type Album, type Artist, type MusicSource, type Playlist, type Track } from '../model'
import type { ServerLyrics } from '../lyrics/lyrics-source'
import type { LyricLine } from '../lyrics/lrc'
import type { LinkedCredentials } from './linked-sources'
import type { MusicClient } from './subsonic'

/**
 * JELLYFIN OCH EMBY — musikbiblioteket på en server appen redan är inloggad på.
 *
 * De två delar API (Emby är Jellyfins ursprung). Skillnaderna här: Emby har
 * ingen textväg, och Emby-roten kan ligga under `/emby` (`creds.base` är redan
 * rätt rot, se linked-sources.ts).
 *
 * Inloggningen följer med som frågeparameter (`api_key`), som i Emby-pluginet:
 * inga egna rubriker, alltså inga CORS-förfrågningar i förväg mot servern.
 * Fel bär aldrig adress eller token — de kan hamna i en toast.
 */

const REQUEST_TIMEOUT_MS = 10_000
const TICKS_PER_SEC = 10_000_000

type Json = Record<string, unknown>

export interface MediaServerDeps {
  fetch?: typeof fetch
}

const str = (v: unknown): string => (typeof v === 'string' ? v : typeof v === 'number' ? String(v) : '')
const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined)
const items = (v: unknown): Json[] => {
  const list = (v as Json | null)?.Items
  return Array.isArray(list) ? (list as Json[]) : []
}
const secs = (ticks: unknown): number | undefined => {
  const t = num(ticks)
  return t === undefined ? undefined : Math.round(t / TICKS_PER_SEC)
}
const kbps = (bps: number | undefined): number | undefined => (bps ? Math.round(bps / 1000) : undefined)
const clean = <T extends object>(o: T): T => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== '')) as T

export function createMediaServerClient(src: MusicSource, creds: LinkedCredentials, deps: MediaServerDeps = {}): MusicClient {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const base = creds.base.replace(/\/+$/, '')
  const emby = src.kind === 'emby'
  const user = encodeURIComponent(creds.userId)

  function url(path: string, params: Record<string, string | number | undefined> = {}, withToken = true): string {
    const q = new URLSearchParams()
    for (const [k, v] of Object.entries(params)) if (v !== undefined && v !== '') q.set(k, String(v))
    if (withToken) q.set('api_key', creds.token)
    const qs = q.toString()
    return `${base}${path}${qs ? `?${qs}` : ''}`
  }

  async function request(path: string, params?: Record<string, string | number | undefined>, method: 'GET' | 'POST' | 'DELETE' = 'GET', body?: Json): Promise<Response> {
    const abort = new AbortController()
    const timer = setTimeout(() => abort.abort(), REQUEST_TIMEOUT_MS)
    try {
      return await doFetch(url(path, params), {
        method,
        signal: abort.signal,
        ...(body ? { body: JSON.stringify(body), headers: { 'Content-Type': 'application/json' } } : {}),
      })
    } catch {
      throw new SourceError('unreachable', 'Could not reach the media server')
    } finally {
      clearTimeout(timer)
    }
  }

  async function get(path: string, params?: Record<string, string | number | undefined>): Promise<Json> {
    const res = await request(path, params)
    if (res.status === 401 || res.status === 403) throw new SourceError('auth', 'The media server rejected the login')
    if (!res.ok) throw new SourceError('server', `The media server answered with status ${res.status}`)
    try {
      return ((await res.json()) ?? {}) as Json
    } catch {
      throw new SourceError('server', 'The media server sent an unreadable answer')
    }
  }

  const userItems = (params: Record<string, string | number | undefined>) =>
    get(`/Users/${user}/Items`, { Recursive: 'true', Fields: 'Genres,MediaSources,ProductionYear', ...params })

  const toAlbum = (a: Json): Album => clean({
    id: str(a.Id),
    sourceId: src.id,
    title: str(a.Name),
    artist: str(a.AlbumArtist) || str((a.Artists as unknown[] | undefined)?.[0]),
    year: num(a.ProductionYear),
    coverId: (a.ImageTags as Json | undefined)?.Primary ? str(a.Id) : undefined,
    songCount: num(a.ChildCount) ?? num(a.SongCount),
    durationSec: secs(a.RunTimeTicks),
    genre: str((a.Genres as unknown[] | undefined)?.[0]) || undefined,
    starred: (a.UserData as Json | undefined)?.IsFavorite === true ? true : undefined,
  })
  const toTrack = (t: Json): Track => clean({
    id: str(t.Id),
    sourceId: src.id,
    title: str(t.Name),
    artist: str((t.Artists as unknown[] | undefined)?.[0]) || str(t.AlbumArtist),
    album: str(t.Album),
    albumId: str(t.AlbumId) || undefined,
    durationSec: secs(t.RunTimeTicks),
    // Låtens egen bild om den har en, annars albumets.
    coverId: (t.ImageTags as Json | undefined)?.Primary ? str(t.Id) : t.AlbumPrimaryImageTag && t.AlbumId ? str(t.AlbumId) : undefined,
    track: num(t.IndexNumber),
    suffix: str(t.Container).split(',')[0]?.trim().toLowerCase() || undefined,
    year: num(t.ProductionYear),
    genre: str((t.Genres as unknown[] | undefined)?.[0]) || undefined,
    starred: (t.UserData as Json | undefined)?.IsFavorite === true ? true : undefined,
    playCount: num((t.UserData as Json | undefined)?.PlayCount) || undefined,
    sizeBytes: num((t.MediaSources as Json[] | undefined)?.[0]?.Size),
    bitRate: kbps(num((t.MediaSources as Json[] | undefined)?.[0]?.Bitrate)),
  }) as Track
  const toPlaylist = (p: Json): Playlist => clean({
    id: str(p.Id),
    sourceId: src.id,
    title: str(p.Name),
    songCount: num(p.ChildCount),
    coverId: (p.ImageTags as Json | undefined)?.Primary ? str(p.Id) : undefined,
  })
  const tracksOf = (body: Json) => items(body).filter((t) => !t.Type || t.Type === 'Audio').map(toTrack)

  /** Radio och liknande får aldrig stoppa uppspelningen: fel → tom lista. */
  const soft = async (load: () => Promise<Track[]>): Promise<Track[]> => {
    try { return await load() } catch { return [] }
  }

  return {
    async ping() {
      await get('/System/Info')
      try {
        const count = num((await get('/Items/Counts', { UserId: creds.userId })).SongCount)
        return count === undefined ? {} : { songCount: count }
      } catch {
        return {}
      }
    },
    async newestAlbums(size = 30) {
      return items(await userItems({ IncludeItemTypes: 'MusicAlbum', SortBy: 'DateCreated', SortOrder: 'Descending', Limit: size })).map(toAlbum)
    },
    async recentAlbums(size = 10) {
      // Senast spelade låtar → deras album, i spelordning, utan dubbletter.
      const played = items(await userItems({ IncludeItemTypes: 'Audio', SortBy: 'DatePlayed', SortOrder: 'Descending', Filters: 'IsPlayed', Limit: size * 5 }))
      const seen = new Set<string>()
      const out: Album[] = []
      for (const t of played) {
        const id = str(t.AlbumId)
        if (!id || seen.has(id)) continue
        seen.add(id)
        out.push(clean({ id, sourceId: src.id, title: str(t.Album), artist: str(t.AlbumArtist), coverId: t.AlbumPrimaryImageTag ? id : undefined }))
        if (out.length >= size) break
      }
      return out
    },
    async album(id) {
      const [a, list] = await Promise.all([
        get(`/Users/${user}/Items/${encodeURIComponent(id)}`),
        get(`/Users/${user}/Items`, { ParentId: id, IncludeItemTypes: 'Audio', SortBy: 'ParentIndexNumber,IndexNumber', SortOrder: 'Ascending', Fields: 'AlbumPrimaryImageTag' }),
      ])
      return { album: toAlbum(a), tracks: tracksOf(list) }
    },
    async playlists() {
      return items(await userItems({ IncludeItemTypes: 'Playlist', Fields: 'ChildCount' }))
        .filter((p) => p.MediaType === 'Audio')
        .map(toPlaylist)
    },
    async playlist(id) {
      const [p, list] = await Promise.all([
        get(`/Users/${user}/Items/${encodeURIComponent(id)}`),
        get(`/Playlists/${encodeURIComponent(id)}/Items`, { UserId: creds.userId, Fields: 'AlbumPrimaryImageTag' }),
      ])
      return { playlist: toPlaylist(p), tracks: tracksOf(list) }
    },
    async albums(offset, size) {
      return items(await userItems({ IncludeItemTypes: 'MusicAlbum', SortBy: 'SortName', SortOrder: 'Ascending', StartIndex: offset, Limit: size })).map(toAlbum)
    },
    async artists() {
      return items(await get('/Artists/AlbumArtists', { UserId: creds.userId, SortBy: 'SortName', SortOrder: 'Ascending', Fields: 'ChildCount' }))
        .map((a) => clean({ id: str(a.Id), sourceId: src.id, name: str(a.Name), coverId: (a.ImageTags as Json | undefined)?.Primary ? str(a.Id) : undefined, albumCount: num(a.AlbumCount) ?? num(a.ChildCount) }) as Artist)
    },
    async artistAlbums(artistId) {
      return items(await userItems({ IncludeItemTypes: 'MusicAlbum', ArtistIds: artistId, SortBy: 'ProductionYear,SortName', SortOrder: 'Descending' })).map(toAlbum)
    },
    async songs(offset, size) {
      return items(await userItems({ IncludeItemTypes: 'Audio', SortBy: 'SortName', SortOrder: 'Ascending', StartIndex: offset, Limit: size, Fields: 'AlbumPrimaryImageTag,MediaSources' })).map(toTrack)
    },
    async search(query, size = 20) {
      const found = items(await userItems({ SearchTerm: query, IncludeItemTypes: 'MusicAlbum,Audio', Limit: size * 2, Fields: 'AlbumPrimaryImageTag' }))
      return {
        albums: found.filter((i) => i.Type === 'MusicAlbum').slice(0, size).map(toAlbum),
        tracks: found.filter((i) => i.Type === 'Audio').slice(0, size).map(toTrack),
      }
    },
    streamUrl(trackId) {
      // Den universella vägen: originalfilen när webbvyn kan spela den, annars
      // mp3 från servern (t.ex. ALAC eller DSD).
      return url(`/Audio/${encodeURIComponent(trackId)}/universal`, {
        UserId: creds.userId,
        DeviceId: creds.deviceId ?? 'lumovi-music',
        MaxStreamingBitrate: 320000,
        Container: 'opus,webm|opus,mp3,aac,m4a|aac,m4b|aac,flac,webma,webm|webma,wav,ogg',
        TranscodingContainer: 'mp3',
        TranscodingProtocol: 'http',
        AudioCodec: 'mp3',
      })
    },
    coverUrl(coverId, size) {
      // Bilder är öppna på Jellyfin/Emby: ingen token i <img>.
      return url(`/Items/${encodeURIComponent(coverId)}/Images/Primary`, { maxWidth: size, quality: 90 }, false)
    },
    async lyrics(trackId): Promise<ServerLyrics | null> {
      if (emby) return null
      try {
        const res = await request(`/Audio/${encodeURIComponent(trackId)}/Lyrics`)
        if (!res.ok) return null
        const lines = ((await res.json()) as Json | null)?.Lyrics
        if (!Array.isArray(lines) || lines.length === 0) return null
        const rows = lines as Json[]
        if (rows.every((l) => num(l.Start) !== undefined)) {
          const synced: LyricLine[] = rows.map((l) => ({ timeSec: (num(l.Start) ?? 0) / TICKS_PER_SEC, text: str(l.Text) }))
          return { synced, plain: null }
        }
        return { synced: null, plain: rows.map((l) => str(l.Text)) }
      } catch {
        return null
      }
    },
    similar: (trackId, count = 20) => soft(async () => tracksOf(await get(`/Items/${encodeURIComponent(trackId)}/InstantMix`, { UserId: creds.userId, Limit: count }))),
    topSongs: (artist, count = 20) => soft(async () => tracksOf(await userItems({ IncludeItemTypes: 'Audio', Artists: artist, SortBy: 'PlayCount', SortOrder: 'Descending', Limit: count }))),
    randomSongs: (count = 30) => soft(async () => tracksOf(await userItems({ IncludeItemTypes: 'Audio', SortBy: 'Random', Limit: count }))),
    async setFavorite(id, _kind, on) {
      const res = await request(`/Users/${user}/FavoriteItems/${encodeURIComponent(id)}`, undefined, on ? 'POST' : 'DELETE')
      // Nyare Jellyfin (10.9+) har flyttat vägen.
      if (res.status === 404 && !emby) await request(`/UserFavoriteItems/${encodeURIComponent(id)}`, { userId: creds.userId }, on ? 'POST' : 'DELETE')
      else if (!res.ok) throw new SourceError('server', `The media server answered with status ${res.status}`)
    },
    async scrobble(trackId, { submission }) {
      if (!submission) {
        await request('/Sessions/Playing', undefined, 'POST', { ItemId: trackId, CanSeek: true, PlayMethod: 'DirectStream' })
        return
      }
      const res = await request(`/Users/${user}/PlayedItems/${encodeURIComponent(trackId)}`, undefined, 'POST')
      // Nyare Jellyfin (10.9+) har flyttat vägen.
      if (res.status === 404 && !emby) await request(`/UserPlayedItems/${encodeURIComponent(trackId)}`, { userId: creds.userId }, 'POST')
    },
  }
}
