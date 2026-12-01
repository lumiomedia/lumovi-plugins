import type { WetrakrApi } from './api'
import { LIST_CACHE_PREFIX } from './list-source'

/// Siffrorna i WeTrakr-sektionen: tid tittad, sedda filmer/avsnitt, betyg,
/// favoriter och vänner. Fyra läsningar, en gång i timmen.

export interface WetrakrStats { hours: number; movies: number; episodes: number; ratings: number; favorites: number; friends: number }

const KEY = `${LIST_CACHE_PREFIX}stats_v2`
const TTL = 60 * 60_000

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const n = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0)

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
    async load(): Promise<WetrakrStats | null> {
      if (!deps.hasAuth()) return null
      const cached = deps.readJson<{ at: number; stats: WetrakrStats }>(KEY)
      if (cached && deps.now() - cached.at < TTL) return cached.stats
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
      if (!time.ok) return cached?.stats ?? null
      const t = obj(time.data)
      const stats: WetrakrStats = {
        hours: Math.round(n(t?.minutes) / 60),
        movies: counters.ok ? n(obj(counters.data)?.movies) : n(t?.movies_watched),
        episodes: counters.ok ? n(obj(counters.data)?.episodes) : n(t?.episodes_watched),
        ratings: ratings.ok ? n(obj(ratings.data)?.all) : 0,
        favorites: favorites.ok ? n(obj(favorites.data)?.all) : 0,
        friends: friends.ok && Array.isArray(friends.data) ? friends.data.length : 0,
      }
      // Föll en räknare visas nollan nu, men cachas inte en timme.
      if (counters.ok && ratings.ok && favorites.ok && friends.ok) deps.writeJson(KEY, { at: deps.now(), stats })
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
  const count = (value: number, [one, many]: [string, string]) => `${fmt(value)} ${value === 1 ? one : many}`
  return [
    `${fmt(stats.hours)} ${w.watched}`,
    count(stats.movies, w.movie), count(stats.episodes, w.episode), count(stats.ratings, w.rating),
    count(stats.favorites, w.favorite), count(stats.friends, w.friend),
  ].join(' · ')
}
