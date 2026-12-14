import type { Album, Track } from '../model'
import type { PlayStat } from './play-stats'

/**
 * MIXAR, STÄMNINGAR OCH TIDSMASKINEN (skärm 8). Allt byggs i appen ur
 * biblioteket: ett slumpat urval från källorna (`pool`) och spelräknaren.
 * Samma dag ger samma mixar ("Nya varje dag"); nästa dag blandas de om.
 */
export type MixId = 'evening' | 'morning' | 'focus' | 'discover' | 'rediscover'
export interface Mix { id: MixId; tracks: Track[] }

const MIX_SIZE = 30
const MIN_MIX = 8
const DAY_MS = 86_400_000

const CALM = /ambient|classical|klassisk|instrumental|piano|jazz|soundtrack|score|lo-?fi|chill|post-rock|new age|acoustic|akustisk|folk/i
const UPBEAT = /pop|dance|disco|funk|soul|indie|rock|electro|house|hip.?hop|rap|r&b|latin|reggae/i
const FOCUS = /ambient|classical|klassisk|instrumental|piano|soundtrack|score|lo-?fi|post-rock|new age|minimal|downtempo/i

export interface Mood { id: 'calm' | 'energy' | 'party' | 'acoustic'; genres: RegExp }
export const MOODS: Mood[] = [
  { id: 'calm', genres: /ambient|chill|lo-?fi|downtempo|new age|classical|klassisk|piano|soundtrack/i },
  { id: 'energy', genres: /rock|metal|punk|electro|techno|drum|dubstep|hard|trance/i },
  { id: 'party', genres: /dance|disco|house|pop|funk|hip.?hop|rap|r&b|latin|reggaeton/i },
  { id: 'acoustic', genres: /acoustic|akustisk|folk|singer|country|americana|blues|bluegrass|visor?/i },
]

const keyOf = (t: { sourceId: string; id: string }) => `${t.sourceId}:${t.id}`
const dayOf = (now: number) => Math.floor((now - new Date(now).getTimezoneOffset() * 60_000) / DAY_MS)

function hash(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) }
  return h >>> 0
}

/** Samma frö ger samma ordning (mulberry32). */
export function seededShuffle<T>(list: T[], seed: string): T[] {
  let a = hash(seed)
  const rnd = () => {
    a = (a + 0x6d2b79f5) | 0
    let x = Math.imul(a ^ (a >>> 15), 1 | a)
    x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296
  }
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1))
    ;[out[i], out[j]] = [out[j]!, out[i]!]
  }
  return out
}

/** Slå ihop listor i ordning, utan dubbletter, högst `size`. */
function take(size: number, ...lists: Track[][]): Track[] {
  const seen = new Set<string>()
  const out: Track[] = []
  for (const list of lists) for (const t of list) {
    if (out.length >= size) return out
    const k = keyOf(t)
    if (seen.has(k)) continue
    seen.add(k)
    out.push(t)
  }
  return out
}

export function buildMixes({ pool, stats, now }: { pool: Track[]; stats: PlayStat[]; now: number }): Mix[] {
  const unique = take(Number.MAX_SAFE_INTEGER, pool)
  if (unique.length < MIN_MIX) return []
  const day = String(dayOf(now))
  const shuffled = (id: string, list: Track[]) => seededShuffle(list, `${day}:${id}`)
  const genre = (re: RegExp) => unique.filter((t) => t.genre && re.test(t.genre))
  const played = new Set(stats.map((s) => keyOf(s.t)))
  const byCount = (pick: (s: PlayStat) => number) => [...stats].filter((s) => pick(s) > 0).sort((a, b) => pick(b) - pick(a)).map((s) => s.t)

  const mixes: Mix[] = [
    { id: 'evening', tracks: take(MIX_SIZE, byCount((s) => s.evening).slice(0, 12), shuffled('evening', genre(CALM)), shuffled('evening-fill', unique)) },
    { id: 'morning', tracks: take(MIX_SIZE, byCount((s) => s.morning).slice(0, 12), shuffled('morning', genre(UPBEAT)), shuffled('morning-fill', unique)) },
    { id: 'focus', tracks: take(MIX_SIZE, shuffled('focus', genre(FOCUS)), shuffled('focus-fill', unique.filter((t) => !t.genre || !UPBEAT.test(t.genre)))) },
    { id: 'discover', tracks: take(MIX_SIZE, shuffled('discover', unique.filter((t) => !played.has(keyOf(t))))) },
    {
      id: 'rediscover',
      // Älskade för ungefär ett halvår sedan (4–9 månader), inte spelade sedan dess.
      tracks: take(MIX_SIZE, [...stats].filter((s) => now - s.last >= 120 * DAY_MS && now - s.last <= 270 * DAY_MS).sort((a, b) => b.n - a.n).map((s) => s.t)),
    },
  ]
  return mixes.filter((m) => m.tracks.length >= MIN_MIX)
}

/** Låtarna för en stämningsradio, blandade för dagen. Tom när inget i urvalet passar. */
export function moodTracks(mood: Mood, pool: Track[], now: number): Track[] {
  return seededShuffle(take(Number.MAX_SAFE_INTEGER, pool.filter((t) => t.genre && mood.genres.test(t.genre))), `${dayOf(now)}:${mood.id}`).slice(0, 50)
}

/** Åren i biblioteket (urvalet och albumen), nyast först. */
export function yearsIn(pool: Track[], albums: Album[]): number[] {
  const years = new Set<number>()
  for (const x of [...pool, ...albums]) if (x.year && x.year > 1900 && x.year < 2100) years.add(x.year)
  return [...years].sort((a, b) => b - a)
}
