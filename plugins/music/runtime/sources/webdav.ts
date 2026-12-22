import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import { SourceError, type Artist, type MusicSource, type Track } from '../model'
import { parseLrc, plainLines } from '../lyrics/lrc'
import type { ServerLyrics } from '../lyrics/lyrics-source'
import { ART_PREFIX, buildWebdavIndex, type DavFile, type DavTags, type WebdavIndex } from './webdav-index'
import type { MusicClient } from './subsonic'

/**
 * WEBDAV-MUSIK — en mapp med ljudfiler på en WebDAV-server.
 *
 * Inloggningen och genomgången bor hos värden (webdav_library.rs), som för
 * filmbibliotekets WebDAV: `files?kind=audio` går trädet (202 med förlopp
 * tills det är klart), `tags` ger de taggar värden hunnit läsa (i bakgrunden,
 * cachade per fil), `stream` strömmar en fil med Range. Inga uppgifter finns
 * i någon adress här.
 *
 * Indexet byggs i minnet en gång per källa och session (webdav-index.ts) och
 * byggs om när fler taggar blivit klara.
 */

export const WEBDAV_TAGS_OFF_KEY = 'music_webdav_tags_off'
const WALK_TIMEOUT_MS = 15 * 60_000
const TAG_REFRESH_MS = 5_000

type Json = Record<string, unknown>

export interface WebdavDeps {
  fetch?: typeof fetch
  /** Väntan mellan förloppsfrågorna (tester: 0). */
  pollMs?: number
}

/** Taggläsningen (kostar en liten nedladdning per fil första gången). */
export function isWebdavTagsOn(): boolean {
  return getScopedStorageItem(WEBDAV_TAGS_OFF_KEY) !== '1'
}
export function setWebdavTagsOn(on: boolean): void {
  setScopedStorageItem(WEBDAV_TAGS_OFF_KEY, on ? '0' : '1')
}

interface State {
  files: Promise<DavFile[]> | null
  tags: Record<string, DavTags>
  pending: number
  tagsAt: number
  index: WebdavIndex | null
  indexKey: string
}
const states = new Map<string, State>()

/** Tester: glöm alla index. */
export function _resetWebdavForTest(): void {
  states.clear()
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

export function streamPath(sourceId: string, path: string): string {
  const q = new URLSearchParams({ source: sourceId, path })
  return `/api/webdav-library/stream?${q.toString()}`
}

/**
 * Vägarna en mappkälla läser genom. WebDAV går via webdav_library.rs; en
 * mapp på enheten via local_music.rs (samma index, samma taggläsare).
 */
export interface FolderEndpoints {
  files: string
  tags: string
  stream(path: string): string
  /** Bilden inuti en låt (omslag utan omslagsfil). */
  art(path: string): string
  /** Lokala taggar kostar ingen nedladdning: läses alltid. */
  tagsAlways?: boolean
}

export function webdavEndpoints(sourceId: string): FolderEndpoints {
  return {
    files: `/api/webdav-library/files?${new URLSearchParams({ source: sourceId, kind: 'audio' }).toString()}`,
    tags: `/api/webdav-library/tags?${new URLSearchParams({ source: sourceId }).toString()}`,
    stream: (path) => streamPath(sourceId, path),
    art: (path) => `/api/webdav-library/art?${new URLSearchParams({ source: sourceId, path }).toString()}`,
  }
}

export function createWebdavClient(src: MusicSource, deps: WebdavDeps = {}): MusicClient {
  return createFolderClient(src, webdavEndpoints(src.id), deps)
}

export function createFolderClient(src: MusicSource, ep: FolderEndpoints, deps: WebdavDeps = {}): MusicClient {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const pollMs = deps.pollMs ?? 1000
  const state = (): State => {
    let s = states.get(src.id)
    if (!s) {
      s = { files: null, tags: {}, pending: 0, tagsAt: 0, index: null, indexKey: '' }
      states.set(src.id, s)
    }
    return s
  }

  function failFor(status: number, body: Json | null): SourceError {
    if (status === 401 || status === 403) return new SourceError('auth', 'The WebDAV server rejected the login')
    if (status === 404 && body?.error === 'unknown_source') return new SourceError('auth', 'The WebDAV login is missing on this device')
    if (status === 404 && body?.error === 'folder_missing') return new SourceError('unreachable', 'The music folder is not on this device')
    if (status === 502 || status === 504) return new SourceError('unreachable', 'Could not reach the WebDAV server')
    if (status === 413) return new SourceError('server', 'The music folder is too large to scan')
    return new SourceError('server', `The WebDAV folder answered with status ${status}`)
  }

  async function getJson(url: string): Promise<{ status: number; body: Json | null }> {
    let res: Response
    try {
      res = await doFetch(url)
    } catch {
      throw new SourceError('unreachable', 'Could not reach the app’s music service')
    }
    const body = (await res.json().catch(() => null)) as Json | null
    return { status: res.status, body }
  }

  async function walk(): Promise<DavFile[]> {
    const url = ep.files
    const started = Date.now()
    for (;;) {
      const { status, body } = await getJson(url)
      if (status === 202) {
        if (Date.now() - started > WALK_TIMEOUT_MS) throw new SourceError('server', 'Scanning the music folder took too long')
        await sleep(pollMs)
        continue
      }
      if (status !== 200) throw failFor(status, body)
      const list = Array.isArray(body?.files) ? (body!.files as Json[]) : []
      return list
        .filter((f) => typeof f.path === 'string')
        .map((f) => ({ path: String(f.path), size: typeof f.size === 'number' ? f.size : undefined, mtime: typeof f.mtime === 'number' ? f.mtime : undefined }))
    }
  }

  async function refreshTags(s: State): Promise<void> {
    if (!ep.tagsAlways && !isWebdavTagsOn()) return
    const fresh = Date.now() - s.tagsAt < TAG_REFRESH_MS
    if (s.tagsAt && (fresh || s.pending === 0)) return
    s.tagsAt = Date.now()
    try {
      const { status, body } = await getJson(ep.tags)
      if (status !== 200 || !body) return
      if (body.tags && typeof body.tags === 'object') s.tags = body.tags as Record<string, DavTags>
      s.pending = typeof body.pending === 'number' ? body.pending : 0
    } catch {
      // Taggarna är en bonus: utan dem gäller mappnamnen.
    }
  }

  async function index(): Promise<WebdavIndex> {
    const s = state()
    if (!s.files) {
      s.files = walk()
      s.files.catch(() => { if (states.get(src.id) === s) s.files = null })
    }
    const files = await s.files
    await refreshTags(s)
    const key = `${files.length}:${Object.keys(s.tags).length}`
    if (!s.index || s.indexKey !== key) {
      s.index = buildWebdavIndex(src.id, files, s.tags)
      s.indexKey = key
    }
    return s.index
  }

  const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })
  const shuffle = <T,>(list: T[]): T[] => {
    const out = [...list]
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1))
      ;[out[i], out[j]] = [out[j], out[i]]
    }
    return out
  }
  const soft = async (load: () => Promise<Track[]>): Promise<Track[]> => {
    try { return await load() } catch { return [] }
  }

  return {
    async ping() {
      return { songCount: (await index()).tracks.length }
    },
    async newestAlbums(size = 30) {
      return (await index()).albums.slice(0, size)
    },
    // WebDAV vet inget om vad som spelats.
    async recentAlbums() {
      return []
    },
    async album(id) {
      const idx = await index()
      const album = idx.album(id)
      if (!album) throw new SourceError('server', 'The album is no longer in the music folder')
      return { album, tracks: idx.tracksOf(id) }
    },
    async playlists() {
      return []
    },
    async playlist() {
      throw new SourceError('server', 'WebDAV folders have no playlists')
    },
    async search(query, size = 20) {
      return (await index()).search(query, size)
    },
    async albums(offset, size) {
      return [...(await index()).albums].sort((a, b) => byName(a.title, b.title)).slice(offset, offset + size)
    },
    async artists() {
      const idx = await index()
      const by = new Map<string, Artist>()
      for (const a of idx.albums) {
        const name = a.artist.trim()
        if (!name) continue
        const prev = by.get(name)
        if (prev) prev.albumCount = (prev.albumCount ?? 0) + 1
        else by.set(name, { id: name, sourceId: src.id, name, albumCount: 1, ...(a.coverId ? { coverId: a.coverId } : {}) })
      }
      return [...by.values()].sort((a, b) => byName(a.name, b.name))
    },
    async artistAlbums(artistId) {
      return (await index()).albums.filter((a) => a.artist.trim() === artistId).sort((a, b) => byName(a.title, b.title))
    },
    async songs(offset, size) {
      return [...(await index()).tracks].sort((a, b) => byName(a.title, b.title)).slice(offset, offset + size)
    },
    streamUrl(trackId) {
      return ep.stream(trackId)
    },
    coverUrl(coverId) {
      return coverId.startsWith(ART_PREFIX) ? ep.art(coverId.slice(ART_PREFIX.length)) : ep.stream(coverId)
    },
    async lyrics(trackId): Promise<ServerLyrics | null> {
      try {
        const file = (await index()).lyricsFile(trackId)
        if (!file) return null
        const res = await doFetch(ep.stream(file))
        if (!res.ok) return null
        const text = await res.text()
        const synced = parseLrc(text)
        if (synced.length) return { synced, plain: null }
        const plain = plainLines(text)
        return plain.length ? { synced: null, plain } : null
      } catch {
        return null
      }
    },
    similar: (trackId, count = 20) => soft(async () => {
      const idx = await index()
      const seed = idx.tracks.find((t) => t.id === trackId)
      const same = idx.tracks.filter((t) => t.id !== trackId && seed && t.artist === seed.artist)
      return shuffle(same).slice(0, count)
    }),
    topSongs: (artist, count = 20) => soft(async () => (await index()).tracks.filter((t) => t.artist === artist).slice(0, count)),
    randomSongs: (count = 30) => soft(async () => shuffle((await index()).tracks).slice(0, count)),
    async scrobble() {
      // En mapp har ingen spelräknare.
    },
  }
}
