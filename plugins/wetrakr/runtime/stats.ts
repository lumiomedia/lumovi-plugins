import type { WetrakrApi } from './api'
import { LIST_CACHE_PREFIX } from './list-source'

/// Siffrorna i WeTrakr-sektionen: tid tittad, sedda filmer/avsnitt, betyg,
/// favoriter och vänner. Fyra läsningar, en gång i timmen.

/** En siffra som inte kunde läsas är null — den visas som "—", aldrig som 0. */
export interface WetrakrStats {
  hours: number | null; movies: number | null; episodes: number | null; shows?: number | null
  ratings: number | null; favorites: number | null; friends: number | null
}

const KEY = `${LIST_CACHE_PREFIX}stats_v2`
const TTL = 60 * 60_000

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)

export function createStats(deps: {
  api: Pick<WetrakrApi, 'call' | 'pausedUntil'>
  hasAuth(): boolean
  /** Listcachens generation — ett svar som kom efter frånkoppling skrivs inte. */
  generation?(): number
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
  now(): number
}) {
  return {
    /** `force`: förbi den färska cachen (profilmodulens Försök igen). */
    async load(opts: { force?: boolean } = {}): Promise<WetrakrStats | null> {
      if (!deps.hasAuth()) return null
      const cached = deps.readJson<{ at: number; stats: WetrakrStats }>(KEY)
      if (!opts.force && cached && deps.now() - cached.at < TTL) return cached.stats
      const gen = deps.generation?.() ?? 0
      // Antalen ur tracking-räknarna: watched-time svarar bara med minuter och
      // timmar (kontrollerat 2026-12-01; referensens exempel visar antal som
      // inte kommer). Faller räknaren används ev. antal i tidssvaret.
      const [time, counters, ratings, favorites, friends] = await Promise.all([
        deps.api.call<unknown>('GET', '/account/stats/watched-time'),
        deps.api.call<unknown>('GET', '/sync/tracking/watched/counters'),
        deps.api.call<unknown>('GET', '/sync/ratings/counters'),
        deps.api.call<unknown>('GET', '/sync/favorites/counters'),
        deps.api.call<unknown>('GET', '/account/friends'),
      ])
      if ((deps.generation?.() ?? 0) !== gen) return null
      const t = time.ok ? obj(time.data) : null
      const c = counters.ok ? obj(counters.data) : null
      const minutes = num(t?.minutes)
      const fresh: WetrakrStats = {
        hours: minutes == null ? null : Math.round(minutes / 60),
        movies: num(c?.movies) ?? num(t?.movies_watched),
        episodes: num(c?.episodes) ?? num(t?.episodes_watched),
        shows: num(c?.shows),
        ratings: ratings.ok ? num(obj(ratings.data)?.all) : null,
        favorites: favorites.ok ? num(obj(favorites.data)?.all) : null,
        friends: friends.ok && Array.isArray(friends.data) ? friends.data.length : null,
      }
      // En siffra vars källa föll nu: den äldre cachens värde hellre än inget.
      const old = cached?.stats
      const stats = Object.fromEntries(Object.entries(fresh).map(([k, v]) => [k, v ?? old?.[k as keyof WetrakrStats] ?? null])) as unknown as WetrakrStats
      // Föll en källa cachas inte svaret en timme.
      if (time.ok && counters.ok && ratings.ok && favorites.ok && friends.ok) deps.writeJson(KEY, { at: deps.now(), stats })
      return stats
    },
  }
}

const WORDS: Record<string, { watched: string; movie: [string, string]; episode: [string, string]; rating: [string, string]; favorite: [string, string]; friend: [string, string] }> = {
  sv: { watched: 'h tittat', movie: ['film', 'filmer'], episode: ['avsnitt', 'avsnitt'], rating: ['betyg', 'betyg'], favorite: ['favorit', 'favoriter'], friend: ['vän', 'vänner'] },
  en: { watched: 'h watched', movie: ['movie', 'movies'], episode: ['episode', 'episodes'], rating: ['rating', 'ratings'], favorite: ['favorite', 'favorites'], friend: ['friend', 'friends'] },
  de: { watched: 'Std. geschaut', movie: ['Film', 'Filme'], episode: ['Folge', 'Folgen'], rating: ['Bewertung', 'Bewertungen'], favorite: ['Favorit', 'Favoriten'], friend: ['Freund', 'Freunde'] },
  fr: { watched: 'h regardées', movie: ['film', 'films'], episode: ['épisode', 'épisodes'], rating: ['note', 'notes'], favorite: ['favori', 'favoris'], friend: ['ami', 'amis'] },
  es: { watched: 'h vistas', movie: ['película', 'películas'], episode: ['episodio', 'episodios'], rating: ['valoración', 'valoraciones'], favorite: ['favorito', 'favoritos'], friend: ['amigo', 'amigos'] },
}
const LOCALES: Record<string, string> = { sv: 'sv-SE', en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES' }

/** "990 h tittat · 1 834 filmer · …" — WeTrakr-sektionens sifferrad. */
export function statsLine(stats: WetrakrStats, lang: string): string {
  const code = lang.slice(0, 2)
  const w = WORDS[code] ?? WORDS.en!
  const fmt = (value: number) => value.toLocaleString(LOCALES[code] ?? 'en-GB').replace(/\u202f|\u00a0/g, ' ')
  const count = (value: number | null, [one, many]: [string, string]) => (value == null ? null : `${fmt(value)} ${value === 1 ? one : many}`)
  return [
    stats.hours == null ? null : `${fmt(stats.hours)} ${w.watched}`,
    count(stats.movies, w.movie), count(stats.episodes, w.episode), count(stats.ratings, w.rating),
    count(stats.favorites, w.favorite), count(stats.friends, w.friend),
  ].filter(Boolean).join(' · ')
}
