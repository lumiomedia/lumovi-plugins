import type { Album, Track } from '../model'
import { clientFor, listSources } from '../sources/source-store'
import { jsonStore } from './store-util'

/**
 * FAVORITER (skärm 9–10, hjärtan). Appen håller valet själv, så hjärtat
 * fungerar för alla källor och syns direkt. Källor som har favoriter
 * (Navidrome `star`, Jellyfin/Emby `FavoriteItems`) får valet också, utan att
 * vänta: svarar de inte gäller appens val ändå.
 *
 * `off` är låtar och album användaren tagit bort fast källan säger `starred`.
 * Profilens lagring synkas: inga strömledtrådar eller adresser sparas.
 */
export const FAVORITES_KEY = 'music_favorites_v1'
const MAX_TRACKS = 2000

interface FavState { tracks: Track[]; albums: Album[]; off: string[] }
const EMPTY: FavState = { tracks: [], albums: [], off: [] }
const valid = (v: unknown): v is FavState => !!v && typeof v === 'object' && Array.isArray((v as FavState).tracks) && Array.isArray((v as FavState).albums) && Array.isArray((v as FavState).off)
const store = jsonStore<FavState>(FAVORITES_KEY, EMPTY, valid)

const keyOf = (x: { sourceId: string; id: string }) => `${x.sourceId}:${x.id}`
const albumKey = (a: { sourceId: string; id: string }) => `album:${keyOf(a)}`

function slim(t: Track): Track {
  const { stream: _stream, ...rest } = t
  return rest
}

function pushToSource(sourceId: string, id: string, kind: 'track' | 'album', on: boolean): void {
  const src = listSources().find((s) => s.id === sourceId)
  if (!src) return
  try {
    const set = clientFor(src).setFavorite
    if (set) void set(id, kind, on).catch(() => {})
  } catch { /* källan kan inte frågan: appens val gäller */ }
}

export function isFavoriteTrack(t: Track): boolean {
  const s = store.read()
  const k = keyOf(t)
  if (s.tracks.some((x) => keyOf(x) === k)) return true
  if (s.off.includes(k)) return false
  return t.starred === true
}

export function isFavoriteAlbum(a: Album): boolean {
  const s = store.read()
  if (s.albums.some((x) => keyOf(x) === keyOf(a))) return true
  if (s.off.includes(albumKey(a))) return false
  return a.starred === true
}

/** Byt hjärtat; ger det nya läget. */
export async function toggleFavoriteTrack(t: Track): Promise<boolean> {
  const on = !isFavoriteTrack(t)
  const s = store.read()
  const k = keyOf(t)
  const rest = s.tracks.filter((x) => keyOf(x) !== k)
  store.write({
    ...s,
    tracks: on ? [slim(t), ...rest].slice(0, MAX_TRACKS) : rest,
    off: on ? s.off.filter((x) => x !== k) : [...s.off.filter((x) => x !== k), k],
  })
  pushToSource(t.sourceId, t.id, 'track', on)
  return on
}

export async function toggleFavoriteAlbum(a: Album): Promise<boolean> {
  const on = !isFavoriteAlbum(a)
  const s = store.read()
  const k = albumKey(a)
  const rest = s.albums.filter((x) => keyOf(x) !== keyOf(a))
  store.write({
    ...s,
    albums: on ? [{ id: a.id, sourceId: a.sourceId, title: a.title, artist: a.artist, ...(a.coverId ? { coverId: a.coverId } : {}), ...(a.year ? { year: a.year } : {}) }, ...rest] : rest,
    off: on ? s.off.filter((x) => x !== k) : [...s.off.filter((x) => x !== k), k],
  })
  pushToSource(a.sourceId, a.id, 'album', on)
  return on
}

/** Hjärtade låtar i appen, senast hjärtad först (snabbvalet Favoriter). */
export function listFavoriteTracks(): Track[] {
  const live = new Set(listSources().map((s) => s.id))
  return store.read().tracks.filter((t) => live.has(t.sourceId))
}

/** Ritas om när ett hjärta ändras. */
export const useFavorites = store.use
