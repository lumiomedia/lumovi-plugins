import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { MusicSource } from '../model'
import { createSubsonicClient, type SubsonicClient } from './subsonic'

/**
 * Musikkällorna, per profil (värdens profillagring, som SIMKL:s token).
 * Lösenordet ligger här i klartext på samma sätt som pluginens övriga
 * inloggningar; det lämnar aldrig pluginet annat än som md5-token.
 */
export const SOURCES_KEY = 'music_sources_v1'

const listeners = new Set<() => void>()
let cache: { raw: string | null; list: MusicSource[] } | null = null

function isSource(v: unknown): v is MusicSource {
  if (!v || typeof v !== 'object') return false
  const s = v as Record<string, unknown>
  return typeof s.id === 'string' && s.kind === 'subsonic' && typeof s.url === 'string'
    && typeof s.user === 'string' && typeof s.password === 'string' && typeof s.label === 'string'
}

export function listSources(): MusicSource[] {
  const raw = getScopedStorageItem(SOURCES_KEY)
  if (cache && cache.raw === raw) return cache.list
  let list: MusicSource[] = []
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    list = Array.isArray(parsed) && parsed.every(isSource) ? parsed : []
  } catch {
    list = []
  }
  cache = { raw, list }
  return list
}

function write(list: MusicSource[]): void {
  setScopedStorageItem(SOURCES_KEY, JSON.stringify(list))
  for (const l of listeners) l()
}

function newId(): string {
  return `src-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function saveSource(input: Omit<MusicSource, 'id'> & { id?: string }): MusicSource {
  const list = listSources()
  const saved: MusicSource = { ...input, id: input.id ?? newId() } as MusicSource
  const i = list.findIndex((s) => s.id === saved.id)
  write(i >= 0 ? list.map((s, j) => (j === i ? saved : s)) : [...list, saved])
  return saved
}

export function removeSource(id: string): void {
  write(listSources().filter((s) => s.id !== id))
}

export function onSourcesChanged(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export function useSources(): MusicSource[] {
  return useSyncExternalStore(onSourcesChanged, listSources, listSources)
}

const clients = new Map<string, { key: string; client: SubsonicClient }>()
let clientFactory: ((src: MusicSource) => SubsonicClient) | null = null

/** Tester: byt klienten mot en falsk (null = den riktiga). */
export function _setClientFactoryForTest(f: ((src: MusicSource) => SubsonicClient) | null): void {
  clientFactory = f
  clients.clear()
}

/** En klient per källa; byts när adress, användare eller lösenord ändras. */
export function clientFor(src: MusicSource): SubsonicClient {
  if (clientFactory) return clientFactory(src)
  const key = `${src.url}\n${src.user}\n${src.password}`
  const hit = clients.get(src.id)
  if (hit && hit.key === key) return hit.client
  const client = createSubsonicClient(src)
  clients.set(src.id, { key, client })
  return client
}
