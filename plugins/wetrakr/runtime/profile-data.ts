import type { WetrakrApi } from './api'
import type { WetrakrStats } from './stats'
import { idsOf } from './parse'
import { STATUS_LIST_IDS, type CatalogGroups, type ListItem } from './list-source'
import type { Text } from './strings'

/// Profilmodulens data. Varje källa laddas och faller för sig
/// (loading | ok | error) — ett fel blir aldrig en nolla eller en tom lista.
/// Kortet läser bara siffrorna och betygen; vyn resten.

export type Part<T> = { state: 'loading' } | { state: 'ok'; data: T } | { state: 'error' }

export interface Poster { mediaType: 'movie' | 'tv'; tmdbId: string; title: string; posterUrl: string | null; score?: number | null }
export interface FriendActivity extends Poster { who: string | null; at: number | null }
export interface StatusCount { listId: string; name: Text; count: number | null }

export interface ProfileSnapshot {
  totals: Part<WetrakrStats>
  friends: Part<FriendActivity[]>
  favorites: Part<Poster[]>
  ratings: Part<Poster[]>
  lists: Part<CatalogGroups>
  statuses: Part<StatusCount[]>
}

const POSTER_BASE = 'https://image.tmdb.org/t/p/w342'
const FRESH_MS = 10 * 60_000
const FRIENDS_MAX = 20

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const time = (v: unknown): number | null => {
  const ms = typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(ms) ? ms : null
}

/** "★ 7,5" → 7.5; märkning utan poäng → null. */
export function scoreOf(badge: string | null | undefined): number | null {
  const m = /★\s*(\d+(?:[.,]\d+)?)/.exec(badge ?? '')
  return m ? Number(m[1]!.replace(',', '.')) : null
}

/** Vännernas flöde: senaste händelsen per titel, med vännens namn och tid. */
export function parseFriendFeed(data: unknown): FriendActivity[] {
  const out: FriendActivity[] = []
  const seen = new Set<string>()
  for (const raw of arr(obj(data)?.items ?? data)) {
    const e = obj(raw)
    const target = str(e?.target)
    if (!e || (target !== 'movie' && target !== 'show')) continue
    const { tmdbId } = idsOf(e.ids)
    const title = str(e.title)
    if (!tmdbId || !title) continue
    const key = `${target}:${tmdbId}`
    if (seen.has(key)) continue
    seen.add(key)
    const info = obj(obj(e.user)?.info)
    const poster = str(e.poster_path)
    out.push({
      mediaType: target === 'movie' ? 'movie' : 'tv', tmdbId, title,
      posterUrl: poster ? `${POSTER_BASE}${poster}` : null,
      who: str(info?.display_name) ?? str(info?.username),
      at: time(e.created_at) ?? time(e.tracked_at) ?? time(e.updated_at),
    })
    if (out.length >= FRIENDS_MAX) break
  }
  return out
}

const toPoster = (item: ListItem): Poster => ({ mediaType: item.mediaType, tmdbId: item.tmdbId, title: item.title, posterUrl: item.posterUrl, score: scoreOf(item.badge) })

/** Två rader (filmer, serier) varvade, så båda syns i de första platserna. */
function interleave<T>(a: T[], b: T[]): T[] {
  const out: T[] = []
  for (let i = 0; i < Math.max(a.length, b.length); i += 1) {
    if (i < a.length) out.push(a[i]!)
    if (i < b.length) out.push(b[i]!)
  }
  return out
}

type Key = keyof ProfileSnapshot
const LOADING = { state: 'loading' } as const

export function createProfileData(deps: {
  hasAuth(): boolean
  now(): number
  stats: { load(opts?: { force?: boolean }): Promise<WetrakrStats | null> }
  list: {
    loadList(id: string): Promise<ListItem[]>
    isFailed(id: string): boolean
    catalogGroups(): Promise<CatalogGroups | null>
  }
  api: Pick<WetrakrApi, 'call'>
  /**
   * Affischen när WeTrakr inte skickar någon: appens cachade titeluppslag
   * (samma som hemraderna). null = ingen hittades — platshållaren står kvar.
   */
  posterFor?: (mediaType: 'movie' | 'tv', tmdbId: string) => Promise<string | null>
}) {
  const posterCache = new Map<string, Promise<string | null>>()
  async function withPosters<T extends Poster>(items: T[]): Promise<T[]> {
    const lookup = deps.posterFor
    if (!lookup) return items
    return Promise.all(items.map(async (item) => {
      if (item.posterUrl) return item
      const key = `${item.mediaType}:${item.tmdbId}`
      let job = posterCache.get(key)
      if (!job) {
        job = lookup(item.mediaType, item.tmdbId).catch(() => null)
        posterCache.set(key, job)
      }
      const url = await job
      return url ? { ...item, posterUrl: url } : item
    }))
  }

  let snap: ProfileSnapshot = { totals: LOADING, friends: LOADING, favorites: LOADING, ratings: LOADING, lists: LOADING, statuses: LOADING }
  const loadedAt = new Map<Key, number>()
  const running = new Set<Key>()
  const listeners = new Set<() => void>()
  let epoch = 0

  const set = <K extends Key>(key: K, part: ProfileSnapshot[K]) => {
    snap = { ...snap, [key]: part }
    for (const l of listeners) l()
  }

  function run<K extends Key>(key: K, job: () => Promise<ProfileSnapshot[K]>, force = false) {
    if (running.has(key)) return Promise.resolve()
    const last = loadedAt.get(key)
    if (!force && last != null && snap[key].state === 'ok' && deps.now() - last < FRESH_MS) return Promise.resolve()
    const startEpoch = epoch
    running.add(key)
    return job()
      .catch((): ProfileSnapshot[K] => ({ state: 'error' }) as ProfileSnapshot[K])
      .then((part) => {
        if (startEpoch !== epoch) return
        loadedAt.set(key, deps.now())
        set(key, part)
      })
      .finally(() => { if (startEpoch === epoch) running.delete(key) })
  }

  const ok = <T,>(data: T) => ({ state: 'ok' as const, data })
  const error = { state: 'error' as const }

  async function pair(a: string, b: string): Promise<Part<Poster[]>> {
    const [x, y] = await Promise.all([deps.list.loadList(a), deps.list.loadList(b)])
    if (deps.list.isFailed(a) || deps.list.isFailed(b)) return error
    return ok(await withPosters(interleave(x, y).map(toPoster)))
  }

  async function totals(force: boolean): Promise<Part<WetrakrStats>> {
    const stats = await deps.stats.load({ force })
    if (!stats || Object.values(stats).every((v) => v == null)) return error
    return ok(stats)
  }

  async function statuses(): Promise<Part<StatusCount[]>> {
    const counts = await Promise.all(STATUS_LIST_IDS.map(async ({ listId, status, target, name }) => {
      const r = await deps.api.call<unknown>('GET', `/sync/tracking/${status}/${target}`, { query: { limit: 1 } })
      const count = r.ok ? (r.pagination?.itemCount ?? (Array.isArray(r.data) && r.data.length === 0 ? 0 : null)) : null
      return { listId, name, count }
    }))
    return counts.every((c) => c.count == null) ? error : ok(counts)
  }

  return {
    snapshot: (): ProfileSnapshot => snap,
    subscribe(listener: () => void): () => void {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    /** Kortet: siffror och betyg. Vyn (`full`): allt. */
    load(opts: { full: boolean }): void {
      if (!deps.hasAuth()) return
      void run('totals', () => totals(false))
      void run('ratings', () => pair('ratings:movies', 'ratings:shows'))
      if (!opts.full) return
      void run('favorites', () => pair('favorites:movies', 'favorites:shows'))
      void run('lists', async () => { const g = await deps.list.catalogGroups(); return g ? ok(g) : error })
      void run('friends', async () => {
        const r = await deps.api.call<unknown>('GET', '/account/friends/feed', { query: { types_in: 'watched,watching,rating,favorite', limit: 60 } })
        return r.ok ? ok(await withPosters(parseFriendFeed(r.data))) : error
      })
      void run('statuses', statuses)
    },
    /** Försök igen: siffrorna förbi cachen. */
    retryTotals(): Promise<void> {
      set('totals', LOADING)
      return run('totals', () => totals(true), true)
    },
    /** Frånkoppling eller profilbyte: allt glöms, svar på väg skrivs inte. */
    reset(): void {
      epoch += 1
      running.clear()
      loadedAt.clear()
      snap = { totals: LOADING, friends: LOADING, favorites: LOADING, ratings: LOADING, lists: LOADING, statuses: LOADING }
      for (const l of listeners) l()
    },
  }
}

export type ProfileData = ReturnType<typeof createProfileData>
