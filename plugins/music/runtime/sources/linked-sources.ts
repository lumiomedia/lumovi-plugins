import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { MusicSource } from '../model'

/**
 * KOPPLADE KÄLLOR — musik från servrar appen redan är inloggad på.
 *
 * Jellyfin-, Emby- och Plex-pluginen sparar sin inloggning i profilens lagring
 * (nycklarna nedan). Musiken LÄSER dem, skriver aldrig: inloggning, utloggning
 * och serverbyte sköts av respektive plugin, och musiken följer med.
 *
 * Källan som visas och sparas i köer bär ingen token. Token läses med
 * `linkedCredentials` först när en klient byggs, och hamnar aldrig i fel,
 * loggar eller toasts.
 *
 * EN KOPPLAD KÄLLA ÄR AVSLAGEN FÖR MUSIKEN TILLS ANVÄNDAREN SLÅR PÅ DEN
 * (`LINKED_ON_KEY`). Den står i inställningslistan så fort man är inloggad,
 * men blir musikkälla först efter ett aktivt val (Jerry 2026-12-17: "har man
 * Plex, Emby etc ska det inte default vara en källa på musik"). Förut var de
 * påslagna från början och kunde slås av (`music_linked_off_v1`, används inte
 * längre).
 */

export type LinkedKind = 'jellyfin' | 'emby' | 'plex'

export const LINKED_KINDS: readonly LinkedKind[] = ['jellyfin', 'emby', 'plex']
export const LINKED_ON_KEY = 'music_linked_on_v2'

/** Fönsterhändelserna media-pluginen skickar när inloggningen ändras. */
export const LINKED_CHANGE_EVENTS = [
  'lumio-jellyfin-settings-changed',
  'lumio-emby-settings-changed',
  'lumio-plex-auth-changed',
  'lumio-plex-settings-changed',
] as const

/** Skickas när musikens egna av/på-val för en kopplad källa ändras. */
export const LINKED_TOGGLE_EVENT = 'lumio-music-linked-changed'

export interface LinkedCredentials {
  /** API-roten anropen går till (Emby: `apiBase`). */
  base: string
  userId: string
  token: string
  /** Pluginets enhets-id (Plex: klientidentiteten), om det finns. */
  deviceId: string | null
}

export interface LinkedEntry {
  source: MusicSource
  enabled: boolean
}

type Json = Record<string, unknown>

function readJson(key: string): Json | null {
  const raw = getScopedStorageItem(key)
  if (!raw) return null
  try {
    const v: unknown = JSON.parse(raw)
    return v && typeof v === 'object' ? (v as Json) : null
  } catch {
    return null
  }
}

const s = (v: unknown): string => (typeof v === 'string' ? v.trim() : '')
const DEFAULT_LABEL: Record<LinkedKind, string> = { jellyfin: 'Jellyfin', emby: 'Emby', plex: 'Plex' }

interface Read { creds: LinkedCredentials; label: string; url: string; user: string }

function read(kind: LinkedKind): Read | null {
  if (kind === 'plex') {
    const settings = readJson('plex_settings')
    const auth = readJson('plex_auth')
    const base = s(settings?.serverUri).replace(/\/+$/, '')
    const token = s(settings?.serverAccessToken)
    if (!base || !token) return null
    return {
      creds: { base, userId: '', token, deviceId: getScopedStorageItem('plex_client_identifier') || null },
      label: s(settings?.serverName) || DEFAULT_LABEL.plex,
      url: base,
      user: s(auth?.username) || s(auth?.title),
    }
  }
  const settings = readJson(kind === 'jellyfin' ? 'jellyfin_settings' : 'emby_settings')
  const serverUrl = s(settings?.serverUrl).replace(/\/+$/, '')
  const base = kind === 'emby' ? (s(settings?.apiBase) || serverUrl).replace(/\/+$/, '') : serverUrl
  const userId = s(settings?.userId)
  const token = s(settings?.accessToken)
  if (!base || !userId || !token) return null
  return {
    creds: { base, userId, token, deviceId: getScopedStorageItem(kind === 'jellyfin' ? 'jellyfin_device_id' : 'emby_device_id') || null },
    label: s(settings?.serverName) || DEFAULT_LABEL[kind],
    url: serverUrl || base,
    user: s(settings?.userName),
  }
}

function onList(): LinkedKind[] {
  try {
    const v: unknown = JSON.parse(getScopedStorageItem(LINKED_ON_KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((k): k is LinkedKind => LINKED_KINDS.includes(k as LinkedKind)) : []
  } catch {
    return []
  }
}

/** Alla inloggade media-servrar, också de som är avslagna för musiken. */
export function listLinkedSources(): LinkedEntry[] {
  const on = onList()
  const out: LinkedEntry[] = []
  for (const kind of LINKED_KINDS) {
    const r = read(kind)
    if (!r) continue
    out.push({ source: { id: kind, kind, label: r.label, url: r.url, user: r.user }, enabled: on.includes(kind) })
  }
  return out
}

let snapshot: { sig: string; list: LinkedEntry[] } | null = null

/** Samma som `listLinkedSources`, men samma referens så länge inget ändrats (för React). */
export function linkedSourcesSnapshot(): LinkedEntry[] {
  const sig = linkedStorageSignature()
  if (snapshot && snapshot.sig === sig) return snapshot.list
  snapshot = { sig, list: listLinkedSources() }
  return snapshot.list
}

/** Inloggningen för en kopplad källa, eller `null` när den inte finns (längre). */
export function linkedCredentials(kind: LinkedKind): LinkedCredentials | null {
  return read(kind)?.creds ?? null
}

/** Nyckeln allt som påverkar de kopplade källorna läses ur — för cachning. */
export function linkedStorageSignature(): string {
  return [
    LINKED_ON_KEY, 'jellyfin_settings', 'emby_settings', 'plex_settings', 'plex_auth',
  ].map((k) => getScopedStorageItem(k) ?? '').join('\u0001')
}

export function isLinkedKind(kind: string): kind is LinkedKind {
  return LINKED_KINDS.includes(kind as LinkedKind)
}

/** Slå på/av en kopplad källa för musiken. Påverkar inte media-pluginet. */
export function setLinkedEnabled(kind: LinkedKind, enabled: boolean): void {
  const on = onList().filter((k) => k !== kind)
  setScopedStorageItem(LINKED_ON_KEY, JSON.stringify(enabled ? [...on, kind] : on))
  if (typeof window !== 'undefined') window.dispatchEvent(new Event(LINKED_TOGGLE_EVENT))
}
