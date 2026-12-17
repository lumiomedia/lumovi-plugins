import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, onProfileChanged, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { Playlist, Track } from '../model'

/**
 * LUMOVIS EGNA SPELLISTOR (M2): det en import skapar. Låtarna är hänvisningar
 * till användarens egna källor (källa + låt-id + det som behövs för att rita
 * raden) — aldrig adresser eller inloggningar, så listan får synkas med
 * profilen. En källa som tas bort lämnar hänvisningar som inte går att spela;
 * de hoppas över av spelaren som vilken trasig låt som helst.
 */
export const LOCAL_SOURCE_ID = 'local'
export const LOCAL_PLAYLISTS_KEY = 'music_local_playlists_v1'
const MAX_PLAYLISTS = 50
const MAX_TRACKS = 1000

export interface LocalPlaylist {
  id: string
  title: string
  tracks: Track[]
  createdAt: number
  origin?: 'spotify'
}

const listeners = new Set<() => void>()
let cache: { raw: string | null; list: LocalPlaylist[] } | null = null

function ref(t: Track): Track {
  // Bara kända fält: inget annat som råkat följa med objektet.
  return {
    id: String(t.id), sourceId: String(t.sourceId), title: String(t.title ?? ''), artist: String(t.artist ?? ''), album: String(t.album ?? ''),
    ...(typeof t.albumId === 'string' ? { albumId: t.albumId } : {}),
    ...(typeof t.durationSec === 'number' ? { durationSec: t.durationSec } : {}),
    ...(typeof t.coverId === 'string' ? { coverId: t.coverId } : {}),
    ...(typeof t.track === 'number' ? { track: t.track } : {}),
    ...(typeof t.stream === 'string' ? { stream: t.stream } : {}),
  }
}

export function listLocalPlaylists(): LocalPlaylist[] {
  const raw = getScopedStorageItem(LOCAL_PLAYLISTS_KEY)
  if (cache && cache.raw === raw) return cache.list
  let list: LocalPlaylist[] = []
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) {
      list = parsed.filter((p): p is LocalPlaylist => !!p && typeof p === 'object' && typeof (p as LocalPlaylist).id === 'string'
        && typeof (p as LocalPlaylist).title === 'string' && Array.isArray((p as LocalPlaylist).tracks))
    }
  } catch { list = [] }
  cache = { raw, list }
  return list
}

function write(list: LocalPlaylist[]): void {
  setScopedStorageItem(LOCAL_PLAYLISTS_KEY, JSON.stringify(list.slice(0, MAX_PLAYLISTS)))
  cache = null
  for (const l of listeners) l()
}

/** Spara en ny spellista; id:t tillbaka. En tom lista sparas inte (`''`). */
export function saveLocalPlaylist(input: { title: string; tracks: Track[]; origin?: 'spotify' }): string {
  if (input.tracks.length === 0) return ''
  const id = `lp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  const playlist: LocalPlaylist = {
    id,
    title: input.title.trim() || 'Playlist',
    tracks: input.tracks.slice(0, MAX_TRACKS).map(ref),
    createdAt: Date.now(),
    ...(input.origin ? { origin: input.origin } : {}),
  }
  write([playlist, ...listLocalPlaylists()])
  return id
}

/** EGEN SPELLISTA (Jerry 2026-12-17): skapas ur låtarna man står på, med deras namn; id:t tillbaka. */
export function createLocalPlaylist(title: string, tracks: Track[]): string {
  if (tracks.length > 0) return saveLocalPlaylist({ title, tracks })
  // En tom egen lista (knappen "New playlist" på sidan Playlists): låtarna läggs till efteråt.
  const id = `lp-${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
  write([{ id, title: title.trim() || 'Playlist', tracks: [], createdAt: Date.now() }, ...listLocalPlaylists()])
  return id
}

/*
  NY LISTA ÖPPNAS MED NAMNFÄLTET ÖPPET. Sidan Playlists märker listan den
  just skapat; albumsidan som öppnar den tar märket (en gång) och börjar i
  namnbytet, så man skriver namnet direkt.
*/
const fresh = new Set<string>()
export function markFreshPlaylist(id: string): void { fresh.add(id) }
export function takeFreshPlaylist(id: string): boolean { return fresh.delete(id) }

/** Lägg låtar sist i en egen spellista; de som redan finns hoppas över. Antalet tillagda tillbaka. */
export function addToLocalPlaylist(id: string, tracks: Track[]): number {
  const list = listLocalPlaylists()
  const at = list.findIndex((p) => p.id === id)
  if (at < 0) return 0
  const p = list[at]!
  const have = new Set(p.tracks.map((t) => `${t.sourceId}:${t.id}`))
  const fresh = tracks.filter((t) => { const k = `${t.sourceId}:${t.id}`; if (have.has(k)) return false; have.add(k); return true })
  if (fresh.length === 0) return 0
  const next = [...list]
  next[at] = { ...p, tracks: [...p.tracks, ...fresh.map(ref)].slice(0, MAX_TRACKS) }
  write(next)
  return fresh.length
}

/** Byt namn på en egen spellista. Ett tomt namn ändrar ingenting; sant när namnet byttes. */
export function renameLocalPlaylist(id: string, title: string): boolean {
  const name = title.trim()
  if (!name) return false
  const list = listLocalPlaylists()
  const at = list.findIndex((p) => p.id === id)
  if (at < 0) return false
  const next = [...list]
  next[at] = { ...list[at]!, title: name.slice(0, 120) }
  write(next)
  return true
}

export function getLocalPlaylist(id: string): LocalPlaylist | null {
  return listLocalPlaylists().find((p) => p.id === id) ?? null
}

export function removeLocalPlaylist(id: string): void {
  write(listLocalPlaylists().filter((p) => p.id !== id))
}

/** Som en spellista i modellen: källan är `local`, omslaget är första låtens. */
export function asPlaylist(p: LocalPlaylist): Playlist {
  const first = p.tracks.find((t) => t.coverId)
  return { id: p.id, sourceId: LOCAL_SOURCE_ID, title: p.title, songCount: p.tracks.length, ...(first ? { coverId: first.coverId, coverSourceId: first.sourceId } : {}) }
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  const off = onProfileChanged(() => { cache = null; cb() })
  return () => { listeners.delete(cb); off() }
}

export function useLocalPlaylists(): LocalPlaylist[] {
  return useSyncExternalStore(subscribe, listLocalPlaylists, listLocalPlaylists)
}
