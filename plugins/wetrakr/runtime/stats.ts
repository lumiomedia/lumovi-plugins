import type { WetrakrApi } from './api'
import { LIST_CACHE_PREFIX } from './list-source'

/// Siffrorna i WeTrakr-sektionen: tid tittad, sedda filmer/avsnitt, betyg,
/// favoriter och vänner. Fyra läsningar, en gång i timmen.

export interface WetrakrStats { hours: number; movies: number; episodes: number; ratings: number; favorites: number; friends: number }

const KEY = `${LIST_CACHE_PREFIX}stats`
const TTL = 60 * 60_000

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

export function createStats(deps: {
  api: Pick<WetrakrApi, 'call' | 'pausedUntil'>
  hasAuth(): boolean
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
  now(): number
}) {
  return {
    async load(): Promise<WetrakrStats | null> {
      if (!deps.hasAuth()) return null
      const cached = deps.readJson<{ at: number; stats: WetrakrStats }>(KEY)
      if (cached && deps.now() - cached.at < TTL) return cached.stats
      const [time, ratings, favorites, friends] = await Promise.all([
        deps.api.call<unknown>('GET', '/account/stats/watched-time'),
        deps.api.call<unknown>('GET', '/sync/ratings/counters'),
        deps.api.call<unknown>('GET', '/sync/favorites/counters'),
        deps.api.call<unknown>('GET', '/account/friends'),
      ])
      if (!time.ok) return cached?.stats ?? null
      const t = obj(time.data)
      const stats: WetrakrStats = {
        hours: Math.round(n(t?.minutes) / 60),
        movies: n(t?.movies_watched),
        episodes: n(t?.episodes_watched),
        ratings: ratings.ok ? n(obj(ratings.data)?.all) : 0,
        favorites: favorites.ok ? n(obj(favorites.data)?.all) : 0,
        friends: friends.ok && Array.isArray(friends.data) ? friends.data.length : 0,
      }
      deps.writeJson(KEY, { at: deps.now(), stats })
      return stats
    },
  }
}
