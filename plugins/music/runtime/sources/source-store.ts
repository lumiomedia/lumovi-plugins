import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, onProfileChanged, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { MusicSource } from '../model'
import { createSubsonicClient, type SubsonicClient } from './subsonic'

/**
 * Musikkällorna, per profil. Här ligger bara namn, adress, användare och
 * värdens id för inloggningen — aldrig lösenord eller token (se
 * host-credentials.ts): profillagringen synkas till molnet.
 */
export const SOURCES_KEY = 'music_sources_v1'

const listeners = new Set<() => void>()
let cache: { raw: string | null; list: MusicSource[] } | null = null

function isSource(v: unknown): v is MusicSource {
  if (!v || typeof v !== 'object') return false
  const s = v as Record<string, unknown>
  return typeof s.id === 'string' && s.kind === 'subsonic' && typeof s.url === 'string'
    && typeof s.user === 'string' && typeof s.credentialId === 'string' && s.credentialId !== ''
    && typeof s.label === 'string' && !('password' in s)
}

export function listSources(): MusicSource[] {
  const raw = getScopedStorageItem(SOURCES_KEY)
  if (cache && cache.raw === raw) return cache.list
  let list: MusicSource[] = []
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    // En trasig post tar inte de andra med sig (nästa sparning skriver bara
    // de giltiga). En post med lösenord i klartext är aldrig giltig.
    list = Array.isArray(parsed) ? parsed.filter(isSource) : []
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

/** Ändrade källor — också när profilen byts (lagringen är profilens). */
export function onSourcesChanged(cb: () => void): () => void {
  listeners.add(cb)
  const offProfile = onProfileChanged(() => { clients.clear(); cb() })
  return () => { listeners.delete(cb); offProfile() }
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
  const key = `${src.url}\n${src.user}\n${src.credentialId}`
  const hit = clients.get(src.id)
  if (hit && hit.key === key) return hit.client
  const client = createSubsonicClient(src)
  clients.set(src.id, { key, client })
  return client
}
