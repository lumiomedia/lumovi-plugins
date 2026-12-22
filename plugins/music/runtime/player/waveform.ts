import type { Track } from '../model'
import { isStreamSettled, streamFor } from './engine'

/**
 * VÅGFORMEN i Spelas nu och mini-spelaren (skärm 10, 13). Låten hämtas och
 * avkodas en gång i webbläsaren; ur ljudet räknas en topp per stapel. Bara i
 * minnet (inget sparas i profilens lagring, som synkas). Mycket stora filer
 * och långa låtar hoppas över: då blir det jämna staplar.
 */
const MAX_BYTES = 80_000_000
const MAX_DURATION_SEC = 15 * 60
const MAX_CACHED = 60
const FLOOR = 0.08

export interface WaveformDeps {
  fetch: typeof fetch
  decode(buf: ArrayBuffer): Promise<Float32Array[]>
  url(t: Track): string | null
  /** `true` när spelaren har hela sitt ljud buffrat; `false` = gav upp, hämta inte. Saknas den hämtas låten direkt. */
  whenQuiet?(): Promise<boolean>
}

/*
  VÅGFORMEN VÄNTAR PÅ UPPSPELNINGEN (Jerry 2026-12-22: play på servern gav
  tystnad). Vågformen hämtar hela filen en gång till; på en långsam värd tog
  den hämtningen all fart och låten började först 31 s senare (mätt mot
  webbhotellet, mp3 på 8,7 MB). Första rättningen väntade bara tills
  webbläsaren vilade från buffringen — då tog vågformen linan mitt i låten
  och uppspelningen bröts. Nu hämtas den först när spelaren har HELA låten;
  hinner den aldrig dit (långsam lina, mycket stor fil) blir det jämna staplar.
*/
const QUIET_FIRST_MS = 400
const QUIET_POLL_MS = 1000
const QUIET_MAX_MS = 10 * 60_000

function whenPlayerQuiet(): Promise<boolean> {
  return new Promise((resolve) => {
    const started = Date.now()
    const check = () => {
      if (isStreamSettled()) resolve(true)
      else if (Date.now() - started > QUIET_MAX_MS) resolve(false)
      else setTimeout(check, QUIET_POLL_MS)
    }
    setTimeout(check, QUIET_FIRST_MS)
  })
}

async function decodeInBrowser(buf: ArrayBuffer): Promise<Float32Array[]> {
  const Ctx = (window as unknown as { AudioContext?: typeof AudioContext; webkitAudioContext?: typeof AudioContext }).AudioContext
    ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
  if (!Ctx) throw new Error('No audio decoding here')
  const ctx = new Ctx()
  try {
    const audio = await ctx.decodeAudioData(buf)
    return Array.from({ length: audio.numberOfChannels }, (_, i) => audio.getChannelData(i))
  } finally {
    void ctx.close().catch(() => {})
  }
}

const realDeps: WaveformDeps = { fetch: (...a) => fetch(...a), decode: decodeInBrowser, url: (t) => streamFor(t), whenQuiet: whenPlayerQuiet }
let deps: WaveformDeps = realDeps
const cache = new Map<string, number[] | null>()
const pending = new Map<string, Promise<number[] | null>>()

/** En topp per hink, största = 1, tystnad behåller en liten stapel. Tomt ljud: jämna staplar. */
export function peaksFrom(channels: Float32Array[], buckets: number): number[] {
  const len = channels[0]?.length ?? 0
  if (len === 0 || buckets <= 0) return Array.from({ length: Math.max(0, buckets) }, () => 0.5)
  const raw: number[] = []
  const per = len / buckets
  for (let b = 0; b < buckets; b++) {
    const from = Math.floor(b * per)
    const to = Math.max(from + 1, Math.floor((b + 1) * per))
    // Ett urval av proven räcker för en topp och håller långa låtar snabba.
    const step = Math.max(1, Math.floor((to - from) / 2000))
    let peak = 0
    for (const ch of channels) for (let i = from; i < to && i < len; i += step) { const v = Math.abs(ch[i]!); if (v > peak) peak = v }
    raw.push(peak)
  }
  const max = Math.max(...raw)
  if (max <= 0) return raw.map(() => 0.5)
  return raw.map((v) => Math.round(Math.max(FLOOR, v / max) * 100) / 100)
}

/** Staplarna för låten, eller null (jämna staplar). Samma låt hämtas bara en gång. */
export function loadWaveform(t: Track, buckets: number): Promise<number[] | null> {
  const key = `${t.sourceId}:${t.id}:${buckets}`
  if (cache.has(key)) return Promise.resolve(cache.get(key) ?? null)
  const running = pending.get(key)
  if (running) return running
  // Gav spelaren upp väntan sparas inget: nästa gång låten visas provas det igen.
  let gaveUp = false
  const job = (async () => {
    if ((t.durationSec ?? 0) > MAX_DURATION_SEC) return null
    if ((t.sizeBytes ?? 0) > MAX_BYTES) return null
    const url = deps.url(t)
    if (!url) return null
    try {
      if (deps.whenQuiet && !(await deps.whenQuiet())) { gaveUp = true; return null }
      const res = await deps.fetch(url)
      if (!res.ok) return null
      if (Number(res.headers.get('content-length') ?? 0) > MAX_BYTES) return null
      return peaksFrom(await deps.decode(await res.arrayBuffer()), buckets)
    } catch {
      return null
    }
  })().then((bars) => {
    pending.delete(key)
    if (gaveUp) return bars
    cache.set(key, bars)
    if (cache.size > MAX_CACHED) cache.delete(cache.keys().next().value as string)
    return bars
  })
  pending.set(key, job)
  return job
}

export function _setWaveformDepsForTest(d: WaveformDeps | null): void { deps = d ?? realDeps }
export function _resetWaveformsForTest(): void { cache.clear(); pending.clear() }
