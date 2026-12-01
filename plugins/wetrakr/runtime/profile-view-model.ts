import type { FriendActivity, Poster, ProfileSnapshot } from './profile-data'
import type { WetrakrStats } from './stats'
import { fill, pick, S, type Text } from './strings'

/// Profilmodulens lägen och siffror, utan React (testas här; komponenten ritar).
/// Regeln från handoffen: ett värde som inte kunde läsas visas som "—",
/// aldrig som 0, och en sektion vars källa föll döljs.

const LOCALES: Record<string, string> = { sv: 'sv-SE', en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES' }
const localeOf = (lang: string) => LOCALES[lang.slice(0, 2)] ?? 'en-GB'
const DASH = '—'
const WEEK_MS = 7 * 86_400_000

export function fmt(value: number, lang: string): string {
  return value.toLocaleString(localeOf(lang)).replace(/ | /g, ' ')
}

export interface TotalCell {
  key: keyof WetrakrStats
  label: Text
  /** null: laddar. */
  value: string | null
  sub: string | null
  missing: boolean
}

const VIEW_CELLS: Array<{ key: keyof WetrakrStats; label: Text }> = [
  { key: 'hours', label: S.profHours },
  { key: 'movies', label: S.profMovies },
  { key: 'episodes', label: S.profEpisodes },
  { key: 'ratings', label: S.profRatings },
  { key: 'favorites', label: S.profFavorites },
  { key: 'friends', label: S.profFriends },
]

function subLine(key: keyof WetrakrStats, stats: WetrakrStats, lang: string): string | null {
  if (key === 'hours' && stats.hours != null) return fill(pick(S.profDays, lang), { n: fmt(Math.round(stats.hours / 24), lang) })
  if (key === 'episodes' && stats.shows != null) return fill(pick(S.profAcrossSeries, lang), { n: fmt(stats.shows, lang) })
  if (key === 'friends') return pick(S.profReadOnly, lang)
  return null
}

function cells(snap: ProfileSnapshot, lang: string, spec: Array<{ key: keyof WetrakrStats; label: Text }>, withSub: boolean): TotalCell[] {
  const t = snap.totals
  return spec.map(({ key, label }) => {
    if (t.state === 'loading') return { key, label, value: null, sub: null, missing: false }
    const v = t.state === 'ok' ? t.data[key] : null
    if (v == null) return { key, label, value: DASH, sub: withSub ? pick(S.profNotLoaded, lang) : null, missing: true }
    return { key, label, value: fmt(v, lang), sub: withSub && t.state === 'ok' ? subLine(key, t.data, lang) : null, missing: false }
  })
}

export function totalCells(snap: ProfileSnapshot, lang: string): TotalCell[] {
  return cells(snap, lang, VIEW_CELLS, true)
}

const hasItems = <T,>(part: { state: string; data?: T[] }) => part.state === 'ok' && (part.data?.length ?? 0) > 0

/** Allt som har svarat är tomt (och inget föll): kontot har ingen aktivitet än. */
function isEmpty(snap: ProfileSnapshot): boolean {
  const t = snap.totals
  if (t.state !== 'ok') return false
  const activity = [t.data.hours, t.data.movies, t.data.episodes, t.data.ratings, t.data.favorites].some((v) => (v ?? 0) > 0)
  if (activity) return false
  if (hasItems(snap.ratings) || hasItems(snap.favorites) || hasItems(snap.friends)) return false
  const lists = snap.lists
  if (lists.state === 'ok' && lists.data.own.length + lists.data.liked.length + lists.data.followed.length > 0) return false
  if (snap.statuses.state === 'ok' && snap.statuses.data.some((s) => (s.count ?? 0) > 0)) return false
  return true
}

export type CardModel =
  | { state: 'loading' }
  | { state: 'empty' }
  | { state: 'ok'; totals: TotalCell[]; totalsFailed: boolean; posters: Poster[] }

export function cardModel(snap: ProfileSnapshot, lang: string): CardModel {
  if (snap.totals.state === 'loading') return { state: 'loading' }
  if (snap.ratings.state !== 'loading' && isEmpty(snap)) return { state: 'empty' }
  const totals = cells(snap, lang, [
    { key: 'hours', label: S.profCardHours }, { key: 'movies', label: S.profCardMovies }, { key: 'episodes', label: S.profCardEpisodes },
  ], false)
  const posters = snap.ratings.state === 'ok' ? snap.ratings.data.slice(0, 5) : []
  return { state: 'ok', totals, totalsFailed: snap.totals.state === 'error', posters }
}

export type ModuleState = 'loading' | 'empty' | 'partial' | 'ok'

export function moduleState(snap: ProfileSnapshot): ModuleState {
  const parts = Object.values(snap)
  if (parts.every((p) => p.state === 'loading')) return 'loading'
  if (snap.totals.state === 'error') return 'partial'
  if (parts.every((p) => p.state !== 'loading') && isEmpty(snap)) return 'empty'
  return 'ok'
}

/** Vännernas strip: senaste sju dagarna (en post utan tid står kvar). */
export function recentFriends(items: FriendActivity[], now: number): FriendActivity[] {
  return items.filter((f) => f.at == null || now - f.at <= WEEK_MS)
}

export function relTime(at: number | null, now: number, lang: string): string | null {
  if (at == null) return null
  const rtf = new Intl.RelativeTimeFormat(localeOf(lang), { numeric: 'always' })
  const min = Math.max(1, Math.round((now - at) / 60_000))
  if (min < 60) return rtf.format(-min, 'minute')
  const h = Math.round(min / 60)
  if (h < 24) return rtf.format(-h, 'hour')
  return rtf.format(-Math.round(h / 24), 'day')
}
