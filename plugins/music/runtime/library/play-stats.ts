import type { Track } from '../model'
import type { ScrobbleTarget } from '../scrobble/scrobbler'
import { jsonStore } from './store-util'

/**
 * SPELRÄKNAREN (skärm 10 "Spelad 14 gånger", och underlaget till mixarna).
 * En låt räknas när scrobblern säger att den är spelad (hälften eller 4 min
 * hörd) — samma regel, och inkognito räknas inte. Per låt: antal, första och
 * senaste gången, och hur ofta på kvällen (18–24) och morgonen (5–11).
 */
export const PLAY_STATS_KEY = 'music_play_stats_v1'
const MAX_ENTRIES = 1500

export interface PlayStat { t: Track; n: number; first: number; last: number; evening: number; morning: number }
type Stats = { v: 1; list: PlayStat[] }
const EMPTY: Stats = { v: 1, list: [] }
const valid = (v: unknown): v is Stats => !!v && typeof v === 'object' && Array.isArray((v as Stats).list)
const store = jsonStore<Stats>(PLAY_STATS_KEY, EMPTY, valid)

const keyOf = (t: { sourceId: string; id: string }) => `${t.sourceId}:${t.id}`

export function recordPlay(track: Track, at: number = Date.now()): void {
  const { stream: _stream, ...t } = track
  const hour = new Date(at).getHours()
  const list = store.read().list
  const k = keyOf(t)
  const prev = list.find((s) => keyOf(s.t) === k)
  const next: PlayStat = prev
    ? { ...prev, t, n: prev.n + 1, last: at, evening: prev.evening + (hour >= 18 ? 1 : 0), morning: prev.morning + (hour >= 5 && hour < 11 ? 1 : 0) }
    : { t, n: 1, first: at, last: at, evening: hour >= 18 ? 1 : 0, morning: hour >= 5 && hour < 11 ? 1 : 0 }
  const rest = list.filter((s) => keyOf(s.t) !== k)
  const all = [next, ...rest]
  if (all.length > MAX_ENTRIES) all.sort((a, b) => b.last - a.last).length = MAX_ENTRIES
  store.write({ v: 1, list: all })
}

export function listPlayStats(): PlayStat[] { return store.read().list }

/** Appens räkning eller källans, den som är högst (källan kan ha räknat på andra enheter). */
export function playCountOf(t: Track): number {
  const k = keyOf(t)
  const mine = store.read().list.find((s) => keyOf(s.t) === k)?.n ?? 0
  return Math.max(mine, t.playCount ?? 0)
}

export const usePlayStats = store.use

/** Mål till scrobblern: "spelad" räknas, "spelas nu" gör inget. */
export const statsTarget: ScrobbleTarget = {
  id: 'stats',
  async nowPlaying() {},
  async played(track, startedAtMs) { recordPlay(track, startedAtMs) },
}
