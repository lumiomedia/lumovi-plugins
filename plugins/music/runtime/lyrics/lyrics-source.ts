import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { Track } from '../model'
import { isIncognito } from '../incognito'
import { parseLrc, plainLines, type LyricLine } from './lrc'

/**
 * LÅTTEXTER (M2, spec §3.3). Kedjan: serverns egna texter (OpenSubsonic
 * `getLyricsBySongId`) → LRCLIB (öppen data, ingen nyckel) → osynkad text.
 *
 * LRCLIB får låtens titel, artist, album och längd — inget konto, ingen
 * identitet, men det ÄR vad man lyssnar på. Därför en egen avstängare
 * (`setOnlineLyrics`), och en låt utan titel eller artist slås aldrig upp.
 */
export type Lyrics =
  | { kind: 'synced'; lines: LyricLine[]; source: 'server' | 'lrclib' }
  | { kind: 'plain'; lines: string[]; source: 'server' | 'lrclib' }
  | { kind: 'none' }

/** Vad källans server har: synkade rader, osynkade rader, eller ingetdera. */
export interface ServerLyrics {
  synced: LyricLine[] | null
  plain: string[] | null
}

export interface LyricsDeps {
  /** Källans egna texter; `null` när servern saknar dem eller inte kan frågan. */
  server: () => Promise<ServerLyrics | null>
  fetch?: typeof fetch
}

const LRCLIB_GET = 'https://lrclib.net/api/get'
const LRCLIB_TIMEOUT_MS = 8_000
const ONLINE_KEY = 'music_lyrics_online_v1'
const CACHE_KEY = 'music_lyrics_cache_v1'
const NUDGE_KEY = 'music_lyrics_nudge_v1'
/** Sparade texter (≈2–4 kB styck) och justeringar: de senaste. */
const CACHE_MAX = 60
const NUDGE_MAX = 200
const NUDGE_LIMIT_SEC = 10

const keyOf = (t: Pick<Track, 'sourceId' | 'id'>) => `${t.sourceId}:${t.id}`

// Träffar ligger i minnet och i lagringen; missar bara i minnet, så en låt
// som saknade text i går provas igen nästa gång appen startar.
const memory = new Map<string, Lyrics>()

function readJson<T>(key: string, fallback: T): T {
  try {
    const raw = getScopedStorageItem(key)
    return raw ? (JSON.parse(raw) as T) : fallback
  } catch {
    return fallback
  }
}

type Stored = Array<[string, Exclude<Lyrics, { kind: 'none' }>]>

function remember(key: string, lyrics: Lyrics): void {
  memory.set(key, lyrics)
  if (lyrics.kind === 'none') return
  const rest = readJson<Stored>(CACHE_KEY, []).filter(([k]) => k !== key)
  try { setScopedStorageItem(CACHE_KEY, JSON.stringify([[key, lyrics], ...rest].slice(0, CACHE_MAX))) } catch { /* fullt: bara minnet */ }
}

function recall(key: string): Lyrics | undefined {
  const hit = memory.get(key)
  if (hit) return hit
  const stored = readJson<Stored>(CACHE_KEY, []).find(([k]) => k === key)?.[1]
  if (stored) memory.set(key, stored)
  return stored
}

export function isOnlineLyricsOn(): boolean {
  return getScopedStorageItem(ONLINE_KEY) !== '0'
}
export function setOnlineLyrics(on: boolean): void {
  setScopedStorageItem(ONLINE_KEY, on ? '1' : '0')
}

async function fromLrclib(track: Track, doFetch: typeof fetch): Promise<Lyrics> {
  const q = new URLSearchParams({ track_name: track.title, artist_name: track.artist })
  if (track.album) q.set('album_name', track.album)
  if (track.durationSec) q.set('duration', String(Math.round(track.durationSec)))
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), LRCLIB_TIMEOUT_MS)
  try {
    const res = await doFetch(`${LRCLIB_GET}?${q.toString()}`, { signal: abort.signal })
    if (!res.ok) return { kind: 'none' }
    const body = (await res.json()) as { syncedLyrics?: unknown; plainLyrics?: unknown; instrumental?: unknown }
    if (body.instrumental === true) return { kind: 'none' }
    if (typeof body.syncedLyrics === 'string') {
      const lines = parseLrc(body.syncedLyrics)
      if (lines.length > 0) return { kind: 'synced', lines, source: 'lrclib' }
    }
    if (typeof body.plainLyrics === 'string') {
      const lines = plainLines(body.plainLyrics)
      if (lines.length > 0) return { kind: 'plain', lines, source: 'lrclib' }
    }
    return { kind: 'none' }
  } catch {
    return { kind: 'none' }
  } finally {
    clearTimeout(timer)
  }
}

/** Texten för en låt. Kastar aldrig: ett fel är "ingen text". */
export async function loadLyrics(track: Track, deps: LyricsDeps): Promise<Lyrics> {
  const key = keyOf(track)
  const known = recall(key)
  if (known) return known
  let server: ServerLyrics | null = null
  try { server = await deps.server() } catch { server = null }
  let found: Lyrics = { kind: 'none' }
  if (server?.synced && server.synced.length > 0) {
    found = { kind: 'synced', lines: server.synced, source: 'server' }
  } else {
    // Inkognito: inget om vad som spelas lämnar enheten.
    const incognito = isIncognito()
    const online = !incognito && isOnlineLyricsOn() && track.title.trim() !== '' && track.artist.trim() !== ''
    if (online) found = await fromLrclib(track, deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args)))
    // Serverns osynkade text slår en miss, men inte LRCLIB:s synkade.
    if (found.kind !== 'synced' && server?.plain && server.plain.length > 0) found = { kind: 'plain', lines: server.plain, source: 'server' }
  }
  // En miss i inkognito sparas inte: utanför läget ska låten få sitt uppslag.
  if (!(found.kind === 'none' && isIncognito())) remember(key, found)
  return found
}

/** Lyssnarens egen justering för låten, i sekunder (positivt = texten senare). */
export function getLyricsNudge(track: Pick<Track, 'sourceId' | 'id'>): number {
  return readJson<Array<[string, number]>>(NUDGE_KEY, []).find(([k]) => k === keyOf(track))?.[1] ?? 0
}
export function setLyricsNudge(track: Pick<Track, 'sourceId' | 'id'>, sec: number): void {
  const key = keyOf(track)
  const value = Math.max(-NUDGE_LIMIT_SEC, Math.min(NUDGE_LIMIT_SEC, Math.round(sec * 10) / 10))
  const rest = readJson<Array<[string, number]>>(NUDGE_KEY, []).filter(([k]) => k !== key)
  const next = value === 0 ? rest : [[key, value] as [string, number], ...rest].slice(0, NUDGE_MAX)
  try { setScopedStorageItem(NUDGE_KEY, JSON.stringify(next)) } catch { /* fullt */ }
}

/** Tester: töm minnet (och lagringen, om inte `keepStorage`). */
export function _resetLyricsForTest(options: { keepStorage?: boolean } = {}): void {
  memory.clear()
  if (!options.keepStorage) { try { setScopedStorageItem(CACHE_KEY, '[]'); setScopedStorageItem(NUDGE_KEY, '[]') } catch { /* ingen lagring */ } }
}
