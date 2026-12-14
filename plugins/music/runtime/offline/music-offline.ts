import { useSyncExternalStore } from 'react'
import type { Track } from '../model'
import { clientFor, listSources } from '../sources/source-store'

/**
 * Offlinemusik: appens nedladdare (`/api/offline`, offline_downloads.rs) med
 * posterna märkta `kind: 'music'`. Värden hämtar via sina egna vägar
 * (musikproxyn, WebDAV-strömmen), så inga inloggningsuppgifter sparas i
 * indexet. Filmernas Nedladdat-vy hoppar över musikposterna.
 */

export interface OfflineCollection {
  kind: 'album' | 'playlist'
  id: string
  sourceId: string
  title: string
  artist?: string
  coverId?: string
}

interface MusicMeta {
  kind: 'music'
  title: string
  artist: string
  album: string
  albumId?: string
  sourceId: string
  trackId: string
  track?: number
  durationSec?: number
  coverId?: string
  suffix?: string
  /** Plats i spellistan (spellistor har ingen spårordning). */
  position: number
  collection: OfflineCollection
}

interface Item {
  id: string
  key: string
  file: string
  status: 'queued' | 'downloading' | 'paused' | 'done' | 'error'
  meta: MusicMeta
}

const HOST_CHANGED_EVENT = 'lumio-offline-downloads-changed'

let offlineFetch: typeof fetch | null = null
export function _setOfflineFetchForTest(f: typeof fetch | null): void { offlineFetch = f; items = []; notify() }
const doFetch = (url: string, init?: RequestInit) => (offlineFetch ?? fetch)(url, init)

let items: Item[] = []
const listeners = new Set<() => void>()
let version = 0
function notify(): void { version += 1; for (const l of listeners) l() }

export const offlineKey = (t: Pick<Track, 'sourceId' | 'id'>): string => `music:${t.sourceId}:${t.id}`
const collectionKey = (c: Pick<OfflineCollection, 'kind' | 'sourceId' | 'id'>): string => `${c.kind}\n${c.sourceId}\n${c.id}`

function isMusicItem(v: unknown): v is Item {
  const i = v as Item | null
  return !!i && typeof i.id === 'string' && typeof i.file === 'string' && i.meta?.kind === 'music' && typeof i.meta.trackId === 'string' && !!i.meta.collection
}

/** Läser om indexet. Ett fel lämnar den senast kända listan. */
export async function refreshMusicOffline(): Promise<void> {
  try {
    const res = await doFetch('/api/offline', { cache: 'no-store' })
    if (!res.ok) return
    const body = (await res.json()) as { items?: unknown[] }
    items = (body.items ?? []).filter(isMusicItem)
    notify()
  } catch {
    // Utan värd: inget att visa.
  }
}

export type DownloadResult = { started: number; error: 'disk_full' | 'error' | null }

/** Lägger samlingens låtar i nedladdningskön (de redan nedladdade hoppas över av värden). */
export async function downloadCollection(tracks: Track[], collection: OfflineCollection): Promise<DownloadResult> {
  let started = 0
  const sources = listSources()
  for (const [position, t] of tracks.entries()) {
    const src = sources.find((s) => s.id === t.sourceId)
    if (!src) continue
    const url = clientFor(src).streamUrl(t.id, t.stream)
    if (!url) continue
    const meta: MusicMeta = { kind: 'music', title: t.title, artist: t.artist, album: t.album, sourceId: t.sourceId, trackId: t.id, position, collection }
    if (t.albumId) meta.albumId = t.albumId
    if (t.track !== undefined) meta.track = t.track
    if (t.durationSec !== undefined) meta.durationSec = t.durationSec
    if (t.coverId) meta.coverId = t.coverId
    if (t.suffix) meta.suffix = t.suffix
    let res: Response
    try {
      res = await doFetch('/api/offline', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ key: offlineKey(t), url, fileName: t.suffix ? `${t.title}.${t.suffix}` : t.title, meta }),
      })
    } catch {
      return { started, error: 'error' }
    }
    if (res.status === 507) return { started, error: 'disk_full' }
    if (!res.ok) return { started, error: 'error' }
    started += 1
  }
  if (started > 0) {
    if (typeof window !== 'undefined') window.dispatchEvent(new Event(HOST_CHANGED_EVENT))
    await refreshMusicOffline()
  }
  return { started, error: null }
}

export async function removeCollection(collection: OfflineCollection): Promise<void> {
  const key = collectionKey(collection)
  for (const i of items.filter((x) => collectionKey(x.meta.collection) === key)) {
    try { await doFetch(`/api/offline?id=${encodeURIComponent(i.id)}`, { method: 'DELETE' }) } catch { /* nästa */ }
  }
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(HOST_CHANGED_EVENT))
  await refreshMusicOffline()
}

/** Låtens lokala fil, när den är färdig. */
export function offlineUrlFor(t: Pick<Track, 'sourceId' | 'id'>): string | null {
  const key = offlineKey(t)
  const hit = items.find((i) => i.key === key && i.status === 'done')
  return hit ? `/api/offline/file/${encodeURIComponent(hit.file)}` : null
}

export function collectionState(collection: OfflineCollection, total: number): { done: number; active: number; total: number } {
  const key = collectionKey(collection)
  const mine = items.filter((i) => collectionKey(i.meta.collection) === key)
  return {
    done: mine.filter((i) => i.status === 'done').length,
    active: mine.filter((i) => i.status === 'queued' || i.status === 'downloading').length,
    total,
  }
}

/** Hyllan "Nedladdat": en rad per samling med minst en färdig låt. */
export function listOfflineCollections(): Array<{ collection: OfflineCollection; count: number }> {
  const out = new Map<string, { collection: OfflineCollection; count: number }>()
  for (const i of items) {
    if (i.status !== 'done') continue
    const key = collectionKey(i.meta.collection)
    const hit = out.get(key)
    if (hit) hit.count += 1
    else out.set(key, { collection: i.meta.collection, count: 1 })
  }
  return [...out.values()]
}

/** Samlingens färdiga låtar, byggda ur metadatan (fungerar utan servern). */
export function offlineTracksOf(collection: OfflineCollection): Track[] {
  const key = collectionKey(collection)
  return items
    .filter((i) => i.status === 'done' && collectionKey(i.meta.collection) === key)
    .sort((a, b) => collection.kind === 'album'
      ? (a.meta.track ?? 0) - (b.meta.track ?? 0) || a.meta.position - b.meta.position
      : a.meta.position - b.meta.position)
    .map((i) => {
      const m = i.meta
      const t: Track = { id: m.trackId, sourceId: m.sourceId, title: m.title, artist: m.artist, album: m.album }
      if (m.albumId) t.albumId = m.albumId
      if (m.track !== undefined) t.track = m.track
      if (m.durationSec !== undefined) t.durationSec = m.durationSec
      if (m.coverId) t.coverId = m.coverId
      if (m.suffix) t.suffix = m.suffix
      return t
    })
}

let polling: ReturnType<typeof setInterval> | null = null
function subscribe(l: () => void): () => void {
  listeners.add(l)
  if (listeners.size === 1) {
    void refreshMusicOffline()
    const onHost = () => { void refreshMusicOffline() }
    if (typeof window !== 'undefined') window.addEventListener(HOST_CHANGED_EVENT, onHost)
    // Medan något laddas ner: läs om varannan sekund för förloppet.
    polling = setInterval(() => { if (items.some((i) => i.status === 'queued' || i.status === 'downloading')) void refreshMusicOffline() }, 2000)
    unsubscribeHost = () => { if (typeof window !== 'undefined') window.removeEventListener(HOST_CHANGED_EVENT, onHost) }
  }
  return () => {
    listeners.delete(l)
    if (listeners.size === 0) {
      if (polling) clearInterval(polling)
      polling = null
      unsubscribeHost?.()
      unsubscribeHost = null
    }
  }
}
let unsubscribeHost: (() => void) | null = null

/** Ritar om när indexet ändras. */
export function useMusicOffline(): number {
  return useSyncExternalStore(subscribe, () => version, () => version)
}
