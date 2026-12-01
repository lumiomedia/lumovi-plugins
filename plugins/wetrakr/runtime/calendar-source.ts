import type { WetrakrApi } from './api'
import { idsOf } from './parse'
import { LIST_CACHE_PREFIX } from './list-source'

/// Kalenderkällan: filmer användaren följer på WeTrakr (Planerad), med
/// DIGITAL release (`release_type=4`) i fönstret, i Lumovis region. De visas i
/// appens kalender, Kommer snart och schemapanelen.
///
/// `mode=following` ger bara användarens egna titlar i ett anrop per
/// kalendermånad — billigare än att läsa hela Planerad och slå upp varje films datum.
/// Redan sedda filmer hoppas över.

export interface CalendarMovie {
  tmdbId: string
  title: string
  posterUrl: string | null
  releaseDate: string
  releaseType: string | null
}

const TTL = 15 * 60_000
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342'
const DATE = /^\d{4}-\d{2}-\d{2}$/
const cacheKey = (start: string, end: string) => `${LIST_CACHE_PREFIX}cal_${start}_${end}`

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

const parseYmd = (ymd: string) => { const [y, m, d] = ymd.split('-').map(Number); return new Date(y!, m! - 1, d!) }
const ymd = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

/**
 * Fönstret i hela kalendermånader (högst 31 dagar, WeTrakrs gräns). Månaderna
 * är fasta, så kalendern, Kommer snart och schemapanelen delar samma bitar i
 * cachen i stället för att skriva en ny nyckel för varje fönster.
 */
export function splitWindow(from: string, to: string): Array<[string, string]> {
  const out: Array<[string, string]> = []
  const first = parseYmd(from)
  const end = parseYmd(to)
  let month = new Date(first.getFullYear(), first.getMonth(), 1)
  while (month <= end) {
    const last = new Date(month.getFullYear(), month.getMonth() + 1, 0)
    out.push([ymd(month), ymd(last)])
    month = new Date(month.getFullYear(), month.getMonth() + 1, 1)
  }
  return out
}

function parseDays(data: unknown): CalendarMovie[] {
  const days = obj(obj(data)?.days)
  if (!days) return []
  const out: CalendarMovie[] = []
  for (const [day, list] of Object.entries(days)) {
    if (!DATE.test(day) || !Array.isArray(list)) continue
    for (const raw of list) {
      const r = obj(raw)
      if (!r) continue
      const tracking = str(r.tracking_status) ?? str(obj(obj(r.user)?.tracking)?.status)
      if (tracking === 'watched') continue
      const { tmdbId } = idsOf(r.ids)
      const title = str(r.title)
      if (!tmdbId || !title) continue
      const poster = str(r.poster_path)
      const type = r.release_type
      out.push({
        tmdbId,
        title,
        posterUrl: poster ? `${POSTER_BASE}${poster}` : null,
        releaseDate: day,
        releaseType: typeof type === 'number' || typeof type === 'string' ? String(type) : '4',
      })
    }
  }
  return out.sort((a, b) => a.releaseDate.localeCompare(b.releaseDate) || a.title.localeCompare(b.title))
}

type Cached = { fetchedAt: number; region: string; movies: CalendarMovie[] }

export function createCalendarSource(deps: {
  api: Pick<WetrakrApi, 'call' | 'pausedUntil'>
  hasAuth(): boolean
  region(): Promise<string>
  scope(): string | null
  /** Listcachens generation — ökar vid frånkoppling; ett svar från före den skrivs inte. */
  generation?(): number
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
  now(): number
  log(message: string): void
}) {
  const inflight = new Map<string, Promise<CalendarMovie[] | null>>()

  /** En bit av fönstret: null = profilen byttes under anropet. Kastar vid fel. */
  function fetchChunk(start: string, end: string, region: string, scope: string | null): Promise<CalendarMovie[] | null> {
    const key = `${scope ?? ''}|${start}|${end}|${region}`
    const running = inflight.get(key)
    if (running) return running
    const gen = deps.generation?.() ?? 0
    const job = (async () => {
      const result = await deps.api.call<unknown>('GET', '/calendar/movies', { query: { start, end, mode: 'following', release_type: '4', region } })
      if (deps.scope() !== scope || (deps.generation?.() ?? 0) !== gen) return null
      if (!result.ok) throw new Error(`kalender ${start}–${end}: ${result.error}`)
      const movies = parseDays(result.data)
      deps.writeJson(cacheKey(start, end), { fetchedAt: deps.now(), region, movies } satisfies Cached)
      return movies
    })().finally(() => { inflight.delete(key) })
    inflight.set(key, job)
    return job
  }

  async function chunk(start: string, end: string, region: string, scope: string | null): Promise<CalendarMovie[]> {
    if (deps.scope() !== scope) return []
    const cached = deps.readJson<Cached>(cacheKey(start, end))
    if (cached && cached.region === region) {
      if (deps.now() - cached.fetchedAt >= TTL) {
        void fetchChunk(start, end, region, scope).catch((error: unknown) => deps.log(error instanceof Error ? error.message : String(error)))
      }
      return cached.movies
    }
    return (await fetchChunk(start, end, region, scope)) ?? []
  }

  return {
    async loadMovies(from: string, to: string): Promise<CalendarMovie[]> {
      if (!deps.hasAuth() || !DATE.test(from) || !DATE.test(to) || from > to) return []
      // Profilen låses när frågan ställs: ett byte medan regionen läses eller
      // anropet pågår ger inga filmer och skriver inget i den nya profilen.
      const scope = deps.scope()
      const region = await deps.region()
      // En månad som inte gick att läsa tar inte bort de andra; föll alla kastar
      // vi, så att appen försöker igen om en stund.
      const settled = await Promise.allSettled(splitWindow(from, to).map(([start, end]) => chunk(start, end, region, scope)))
      const parts = settled.flatMap((r) => (r.status === 'fulfilled' ? [r.value] : []))
      if (parts.length === 0 && settled.length > 0) throw (settled[0] as PromiseRejectedResult).reason
      return parts.flat().filter((movie) => movie.releaseDate >= from && movie.releaseDate <= to)
    },
  }
}
