import type { ScrobbleEvent, WtIds } from './types'

const tmdbNum = (id: string | null | undefined): number | null => (id && /^\d+$/.test(id) ? Number(id) : null)
const imdbOk = (id: string | null | undefined): string | null => (id && /^tt\d+$/.test(id) ? id : null)

export function toIds(tmdbId: string | null | undefined, imdbId?: string | null): WtIds | null {
  const ids: WtIds = {}
  const tmdb = tmdbNum(tmdbId)
  const imdb = imdbOk(imdbId)
  if (tmdb != null) ids.tmdb = tmdb
  if (imdb) ids.imdb = imdb
  return ids.tmdb != null || ids.imdb ? ids : null
}

/** Scrobble-kroppen (samma form som andra spelare skickar). Null = titeln går inte att identifiera. */
export function buildScrobbleBody(e: ScrobbleEvent, appVersion: string): object | null {
  const ids = toIds(e.tmdbId, e.imdbId)
  if (!ids) return null
  const progress = Math.min(100, Math.max(0, Math.round(e.progress * 10) / 10))
  if (e.mediaType === 'movie') return { movie: { ids }, progress, app_version: appVersion }
  if (e.season == null || e.episode == null) return null
  return { show: { ids }, episode: { season: e.season, number: e.episode }, progress, app_version: appVersion }
}

export type TrackingItem =
  | { kind: 'movie'; tmdbId: string; imdbId?: string | null; status: 'watched' | 'planning'; trackedAt?: string | null }
  | { kind: 'show'; tmdbId: string; imdbId?: string | null; status: 'planning' }
  | { kind: 'episode'; tmdbId: string; season: number; episode: number; status: 'watched'; trackedAt?: string | null }

const when = (trackedAt: string | null | undefined) => (trackedAt ? { tracked_at: trackedAt } : { tracked_at_unknown: true })

/// Kroppen till `POST /sync/tracking` och `/sync/tracking/remove`. Avsnitt i
/// nästlad form per serie och säsong; `allow_rewatch: false` när något är
/// watched, så att en omsändning aldrig blåser upp användarens räknare.
export function buildTrackingBody(items: TrackingItem[]): { allow_rewatch?: false; movies: object[]; shows: object[] } {
  return build(items, true)
}

/// Kroppen till `/sync/tracking/remove` vid en avmarkering: utan datum tar
/// WeTrakr bort den SENASTE playen (aldrig alla), och utan allow_rewatch.
/// Med `exactPlay` bär posterna sitt `tracked_at`, och WeTrakr tar då bort
/// just den playen (en som bryggan själv lade till) — finns ingen sådan tas
/// ingenting bort.
export function buildRemoveBody(items: TrackingItem[], opts: { exactPlay?: boolean } = {}): { movies: object[]; shows: object[] } {
  return build(items, false, opts.exactPlay === true)
}

function build(items: TrackingItem[], dated: boolean, exact = false): { allow_rewatch?: false; movies: object[]; shows: object[] } {
  const movies: object[] = []
  const shows: object[] = []
  const seriesIndex = new Map<number, { ids: WtIds; seasons: Array<{ number: number; episodes: object[] }> }>()
  let anyWatched = false
  for (const item of items) {
    const ids = toIds(item.tmdbId, 'imdbId' in item ? item.imdbId : null)
    if (!ids) continue
    if (item.kind === 'movie') {
      if (item.status === 'watched') anyWatched = true
      movies.push({ ids, status: item.status, ...(item.status === 'watched' && dated ? when(item.trackedAt) : {}), ...(exact && item.status === 'watched' && item.trackedAt ? { tracked_at: item.trackedAt } : {}) })
    } else if (item.kind === 'show') {
      shows.push({ ids, status: item.status })
    } else {
      anyWatched = true
      let series = seriesIndex.get(ids.tmdb ?? -1)
      if (!series) {
        series = { ids, seasons: [] }
        seriesIndex.set(ids.tmdb ?? -1, series)
        shows.push(series)
      }
      let season = series.seasons.find((s) => s.number === item.season)
      if (!season) {
        season = { number: item.season, episodes: [] }
        series.seasons.push(season)
      }
      season.episodes.push({ number: item.episode, status: 'watched', ...(dated ? when(item.trackedAt) : {}), ...(exact && item.trackedAt ? { tracked_at: item.trackedAt } : {}) })
    }
  }
  return anyWatched && dated ? { allow_rewatch: false, movies, shows } : { movies, shows }
}
