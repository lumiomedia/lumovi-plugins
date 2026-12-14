import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, onProfileChanged, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { MusicSource } from '../model'
import { createSubsonicClient, type SubsonicClient } from './subsonic'
import { LINKED_CHANGE_EVENTS, LINKED_TOGGLE_EVENT, isLinkedKind, linkedCredentials, linkedSourcesSnapshot, linkedStorageSignature, listLinkedSources, type LinkedEntry } from './linked-sources'
import { createMediaServerClient } from './media-server'
import { createPlexClient } from './plex'
import { createWebdavClient } from './webdav'
import { createLocalClient } from './local'
import { SourceError } from '../model'

/**
 * Musikkällorna, per profil. Här ligger bara namn, adress och användare —
 * aldrig lösenord, token eller något inloggnings-id: profillagringen synkas
 * till molnet. Inloggningen ligger hos värden under källans id, per enhet
 * (host-credentials.ts).
 */
export const SOURCES_KEY = 'music_sources_v1'

const listeners = new Set<() => void>()
let cache: { raw: string | null; linked: string; list: MusicSource[] } | null = null

function isSource(v: unknown): v is MusicSource {
  if (!v || typeof v !== 'object') return false
  const s = v as Record<string, unknown>
  return typeof s.id === 'string' && (s.kind === 'subsonic' || s.kind === 'webdav' || s.kind === 'local') && typeof s.url === 'string'
    && typeof s.user === 'string' && typeof s.label === 'string' && !('password' in s)
}

/** Musikens egna källor (sparade här), utan de kopplade. */
export function listOwnSources(): MusicSource[] {
  const raw = getScopedStorageItem(SOURCES_KEY)
  let list: MusicSource[] = []
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    // En trasig post tar inte de andra med sig (nästa sparning skriver bara
    // de giltiga). En post med lösenord i klartext är aldrig giltig.
    list = Array.isArray(parsed) ? parsed.filter(isSource) : []
  } catch {
    list = []
  }
  return list
}

/**
 * Alla musikkällor: de egna först, sedan påslagna kopplade (Jellyfin, Emby,
 * Plex). Samma lista (samma referens) så länge inget ändrats.
 */
export function listSources(): MusicSource[] {
  const raw = getScopedStorageItem(SOURCES_KEY)
  const linked = linkedStorageSignature()
  if (cache && cache.raw === raw && cache.linked === linked) return cache.list
  const list = [...listOwnSources(), ...listLinkedSources().filter((l) => l.enabled).map((l) => l.source)]
  cache = { raw, linked, list }
  return list
}

function write(list: MusicSource[]): void {
  setScopedStorageItem(SOURCES_KEY, JSON.stringify(list))
  for (const l of listeners) l()
}

/** Bara de kända fälten skrivs (inget som råkat följa med synkas). */
function clean(s: MusicSource): MusicSource {
  return { id: s.id, kind: s.kind, label: s.label, url: s.url, user: s.user }
}

export function newSourceId(): string {
  return `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function saveSource(input: Omit<MusicSource, 'id'> & { id?: string }): MusicSource {
  const list = listOwnSources().map(clean)
  const saved: MusicSource = clean({ ...input, id: input.id ?? newSourceId() } as MusicSource)
  const i = list.findIndex((s) => s.id === saved.id)
  write(i >= 0 ? list.map((s, j) => (j === i ? saved : s)) : [...list, saved])
  return saved
}

export function removeSource(id: string): void {
  write(listOwnSources().filter((s) => s.id !== id))
}

/** Ändrade källor — också när profilen byts (lagringen är profilens). */
export function onSourcesChanged(cb: () => void): () => void {
  listeners.add(cb)
  const offProfile = onProfileChanged(() => { clients.clear(); cb() })
  // Inloggning i Jellyfin/Emby/Plex, eller av/på för en kopplad källa.
  const events = [...LINKED_CHANGE_EVENTS, LINKED_TOGGLE_EVENT]
  const onLinked = () => cb()
  if (typeof window !== 'undefined') for (const e of events) window.addEventListener(e, onLinked)
  return () => {
    listeners.delete(cb); offProfile()
    if (typeof window !== 'undefined') for (const e of events) window.removeEventListener(e, onLinked)
  }
}

export function useSources(): MusicSource[] {
  return useSyncExternalStore(onSourcesChanged, listSources, listSources)
}

/** Inloggade media-servrar, också avslagna (för inställningarna). */
export function useLinkedSources(): LinkedEntry[] {
  return useSyncExternalStore(onSourcesChanged, linkedSourcesSnapshot, linkedSourcesSnapshot)
}

const clients = new Map<string, { key: string; client: SubsonicClient }>()
let clientFactory: ((src: MusicSource) => SubsonicClient) | null = null

/** Tester: byt klienten mot en falsk (null = den riktiga). */
export function _setClientFactoryForTest(f: ((src: MusicSource) => SubsonicClient) | null): void {
  clientFactory = f
  clients.clear()
}

/**
 * En klient för en kopplad källa vars inloggning inte finns längre (utloggad
 * i Jellyfin/Emby/Plex efter att kön byggdes): allt blir ett inloggningsfel,
 * radio blir tom, och ingen ström — inget kastar när klienten byggs.
 */
function signedOutClient(): SubsonicClient {
  const fail = async (): Promise<never> => { throw new SourceError('auth', 'The media server login is missing') }
  return {
    ping: fail, newestAlbums: fail, recentAlbums: fail, album: fail, playlists: fail, playlist: fail, search: fail,
    streamUrl: () => '', coverUrl: () => '', lyrics: async () => null,
    similar: async () => [], topSongs: async () => [], randomSongs: async () => [],
    scrobble: async () => undefined,
  }
}

/** En klient per källa; byts när adress, användare, lösenord eller token ändras. */
export function clientFor(src: MusicSource): SubsonicClient {
  if (clientFactory) return clientFactory(src)
  const creds = isLinkedKind(src.kind) ? linkedCredentials(src.kind) : null
  const key = creds ? `${src.kind}\n${creds.base}\n${creds.userId}\n${creds.token}` : `${src.kind}\n${src.url}\n${src.user}`
  const hit = clients.get(src.id)
  if (hit && hit.key === key) return hit.client
  let client: SubsonicClient
  if (src.kind === 'subsonic') client = createSubsonicClient(src)
  else if (src.kind === 'webdav') client = createWebdavClient(src)
  else if (src.kind === 'local') client = createLocalClient(src)
  else if (!creds) return signedOutClient()
  else if (src.kind === 'plex') client = createPlexClient(src, creds)
  else client = createMediaServerClient(src, creds)
  clients.set(src.id, { key, client })
  return client
}
