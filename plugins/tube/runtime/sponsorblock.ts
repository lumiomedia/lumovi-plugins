import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'

/**
 * SPONSORBLOCK (Y1, spec §2.4): crowdsourcade segment i en video — sponsor,
 * egenreklam, intro, outro m.fl. — som går att hoppa över.
 *
 * INTEGRITET: frågan ställs med de fyra första tecknen av video-id:ts
 * SHA-256, inte med id:t. Servern svarar med alla videor som delar prefixet,
 * och urvalet görs här. Vilken video som spelas lämnar alltså inte enheten.
 *
 * LICENS: SponsorBlocks data är CC BY-NC-SA 4.0. Ägarbeslut 2026-12-13:
 * gratis för alla med attribution, aldrig bakom Plus.
 */
export const SB_CATEGORIES = ['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'filler', 'music_offtopic'] as const
export type SbCategory = typeof SB_CATEGORIES[number]
/** hoppa över själv / visa en knapp / bara markera på tidslinjen / av. */
export type SbAction = 'skip' | 'ask' | 'show' | 'off'

export interface SbSegment {
  startSec: number
  endSec: number
  category: SbCategory
  uuid: string
}

export const DEFAULT_ACTIONS: Record<SbCategory, SbAction> = {
  sponsor: 'skip',
  selfpromo: 'ask',
  interaction: 'ask',
  intro: 'show',
  outro: 'show',
  preview: 'off',
  filler: 'off',
  music_offtopic: 'show',
}

const API = 'https://sponsor.ajay.app/api/skipSegments'
const ACTIONS_KEY = 'tube_sponsorblock_actions_v1'
const TIMEOUT_MS = 6_000
/** Så här nära segmentets slut är ett hopp inte värt avbrottet. */
const TAIL_SEC = 0.5

// ---- SHA-256 (ren JS): crypto.subtle finns bara i säkra sammanhang, och
// appen nås också över LAN utan TLS.
const K = (() => {
  const out: number[] = []
  const frac = (x: number) => ((x - Math.floor(x)) * 2 ** 32) >>> 0
  for (let n = 2; out.length < 64; n++) {
    let prime = true
    for (let d = 2; d * d <= n; d++) if (n % d === 0) { prime = false; break }
    if (prime) out.push(frac(Math.cbrt(n)))
  }
  return out
})()
const rotr = (x: number, n: number) => (x >>> n) | (x << (32 - n))

export function sha256Hex(input: string): string {
  const bytes = new TextEncoder().encode(input)
  const padded = new Uint8Array(((bytes.length + 8) >> 6) * 64 + 64)
  padded.set(bytes)
  padded[bytes.length] = 0x80
  const view = new DataView(padded.buffer)
  view.setUint32(padded.length - 8, Math.floor((bytes.length * 8) / 2 ** 32), false)
  view.setUint32(padded.length - 4, (bytes.length * 8) >>> 0, false)
  const h = [0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19]
  const w = new Uint32Array(64)
  for (let off = 0; off < padded.length; off += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(off + i * 4, false)
    for (let i = 16; i < 64; i++) {
      const s0 = rotr(w[i - 15]!, 7) ^ rotr(w[i - 15]!, 18) ^ (w[i - 15]! >>> 3)
      const s1 = rotr(w[i - 2]!, 17) ^ rotr(w[i - 2]!, 19) ^ (w[i - 2]! >>> 10)
      w[i] = (w[i - 16]! + s0 + w[i - 7]! + s1) >>> 0
    }
    let [a, b, c, d, e, f, g, hh] = h as [number, number, number, number, number, number, number, number]
    for (let i = 0; i < 64; i++) {
      const s1 = rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)
      const ch = (e & f) ^ (~e & g)
      const t1 = (hh + s1 + ch + K[i]! + w[i]!) >>> 0
      const s0 = rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const t2 = (s0 + maj) >>> 0
      hh = g; g = f; f = e; e = (d + t1) >>> 0; d = c; c = b; b = a; a = (t1 + t2) >>> 0
    }
    h[0] = (h[0]! + a) >>> 0; h[1] = (h[1]! + b) >>> 0; h[2] = (h[2]! + c) >>> 0; h[3] = (h[3]! + d) >>> 0
    h[4] = (h[4]! + e) >>> 0; h[5] = (h[5]! + f) >>> 0; h[6] = (h[6]! + g) >>> 0; h[7] = (h[7]! + hh) >>> 0
  }
  return h.map((x) => x.toString(16).padStart(8, '0')).join('')
}

const isCategory = (v: unknown): v is SbCategory => typeof v === 'string' && (SB_CATEGORIES as readonly string[]).includes(v)

/** Segmenten för en video. Kastar aldrig: ett fel är "inga segment". */
export async function fetchSegments(videoId: string, deps: { fetch?: typeof fetch } = {}): Promise<SbSegment[]> {
  const doFetch = deps.fetch ?? ((...args: Parameters<typeof fetch>) => fetch(...args))
  const url = `${API}/${sha256Hex(videoId).slice(0, 4)}?categories=${encodeURIComponent(JSON.stringify(SB_CATEGORIES))}`
  const abort = new AbortController()
  const timer = setTimeout(() => abort.abort(), TIMEOUT_MS)
  try {
    const res = await doFetch(url, { signal: abort.signal })
    if (!res.ok) return []
    const body: unknown = await res.json()
    if (!Array.isArray(body)) return []
    const mine = body.find((v): v is { videoID: string; segments: unknown[] } => !!v && typeof v === 'object' && (v as { videoID?: unknown }).videoID === videoId && Array.isArray((v as { segments?: unknown }).segments))
    if (!mine) return []
    const out: SbSegment[] = []
    for (const raw of mine.segments) {
      const s = raw as { segment?: unknown; category?: unknown; UUID?: unknown; actionType?: unknown }
      // Bara hopp: "mute" och kapitelmarkörer hör inte hit.
      if (!s || (s.actionType !== undefined && s.actionType !== 'skip') || !isCategory(s.category)) continue
      const [start, end] = Array.isArray(s.segment) ? s.segment : []
      if (typeof start !== 'number' || typeof end !== 'number' || !(end > start)) continue
      out.push({ startSec: start, endSec: end, category: s.category, uuid: typeof s.UUID === 'string' ? s.UUID : `${s.category}-${start}` })
    }
    return out.sort((a, b) => a.startSec - b.startSec)
  } catch {
    return []
  } finally {
    clearTimeout(timer)
  }
}

export function getActions(): Record<SbCategory, SbAction> {
  let stored: Partial<Record<SbCategory, SbAction>> = {}
  try { stored = JSON.parse(getScopedStorageItem(ACTIONS_KEY) ?? '{}') as typeof stored } catch { stored = {} }
  const out = { ...DEFAULT_ACTIONS }
  for (const c of SB_CATEGORIES) {
    const v = stored[c]
    if (v === 'skip' || v === 'ask' || v === 'show' || v === 'off') out[c] = v
  }
  return out
}

export function setAction(category: SbCategory, action: SbAction): void {
  const next = { ...getActions(), [category]: action }
  try { setScopedStorageItem(ACTIONS_KEY, JSON.stringify(next)) } catch { /* fullt */ }
}

const inside = (s: SbSegment, pos: number) => pos >= s.startSec && pos < s.endSec

/**
 * Segmentet som ska hoppas över nu: positionen står i ett "skip"-segment som
 * inte redan hoppats över (`done`), och det är mer än en halv sekund kvar av
 * det. Den som själv spolar tillbaka in i segmentet får titta på det.
 */
export function segmentToSkip(segments: SbSegment[], actions: Record<SbCategory, SbAction>, positionSec: number, done: ReadonlySet<string>): SbSegment | null {
  for (const s of segments) {
    if (actions[s.category] === 'skip' && !done.has(s.uuid) && inside(s, positionSec) && s.endSec - positionSec > TAIL_SEC) return s
  }
  return null
}

/** Segmentet som "Hoppa över"-knappen gäller ("skip" och "ask"); `null` för "show"/"off". */
export function segmentUnder(segments: SbSegment[], actions: Record<SbCategory, SbAction>, positionSec: number): SbSegment | null {
  for (const s of segments) {
    const a = actions[s.category]
    if ((a === 'skip' || a === 'ask') && inside(s, positionSec)) return s
  }
  return null
}
