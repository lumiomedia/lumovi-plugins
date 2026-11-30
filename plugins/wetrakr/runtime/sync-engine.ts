import type { Prefs } from '../../_shared/tracker-kit/prefs'
import type { WetrakrApi } from './api'
import { idsOf, parseActivities, parseHistoryPage, parseJournal, parsePlanningPage, type HistoryRow, type JournalEntry, type PlanningRow } from './parse'
import { buildTrackingBody, type TrackingItem } from './payloads'
import type { ApiResult, LocalEntry, RemoteEntry } from './types'

export const SNAPSHOT_KEY = 'wetrakr_sync_snapshot'
export const FAILURE_KEY = 'wetrakr_sync_failure'
const SNAPSHOT_VERSION = 1
/** En full baslinje per dygn fångar det andra källor (Trakt, SIMKL) markerat lokalt. */
const FULL_EVERY_MS = 24 * 3_600_000
const PUSH_BATCH = 100
const HISTORY_PAGE = 5000
const PLANNING_PAGE = 100
const MAX_PAGES = 200
const BACKOFF_BASE_MS = 30 * 60_000
const BACKOFF_MAX_MS = 12 * 3_600_000

export interface WatchlistPlanLike {
  pushAdds: RemoteEntry[]
  pushRemoves: RemoteEntry[]
  localAdds: RemoteEntry[]
  localRemoveIds: string[]
  nextIds: string[]
}

/** Samma värd som SIMKL-motorn (host.ts kopplar in SDK:n; testerna fejkar). */
export interface SyncHost {
  getShows(): LocalEntry[]
  getMovies(): LocalEntry[]
  addShows(entries: RemoteEntry[]): void
  removeShow(tmdbId: string): void
  addMovies(entries: RemoteEntry[]): void
  removeMovie(tmdbId: string): void
  getWatchedEpisodes(): Array<{ tmdbId: string; season: number; episode: number; watchedAt?: string }>
  getWatchedMovies(): Array<{ tmdbId?: string | null; imdbId?: string | null; watchedAt: string }>
  markEpisodesWatched(episodes: Array<{ tmdbId: string; season: number; episode: number; watchedAt: string | null }>): void
  markMoviesWatched(movies: Array<{ tmdbId: string | null; imdbId: string | null; watchedAt: string | null }>): void
  planWatchlistSync(local: LocalEntry[], remote: RemoteEntry[], snapshotIds: string[] | null, conflictRule: 'merge', options?: { keepLocal?: boolean }): WatchlistPlanLike
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
  waitForStartIdle(): Promise<void>
  log(message: string): void
  now(): number
  accountKey(): string | null
  scopeId(): string | null
}

export interface WtSnapshot {
  version: 1
  accountKey: string
  stamps: { watched: string | null; planning: string | null; removed: string | null }
  /** `from_date` för nästa journalläsning. */
  journalFrom: string | null
  /** Avmarkerat i Lumovi (nyckel → när). Markeras inte sett igen förrän en NYARE play dyker upp. */
  unmarked: Record<string, string>
  watchlist: { shows: string[]; movies: string[] }
  /** WeTrakrs serie-id → TMDb-id. Journalen anger avsnitt bara med seriens WeTrakr-id. */
  showMap: Record<string, string>
  syncedKinds: { watched: boolean; watchlist: boolean }
  fullAt: number
  syncedAt: number
}

export type SyncOutcome =
  | { status: 'skipped'; reason: string }
  | { status: 'unchanged' }
  | { status: 'done'; changes: number }
  | { status: 'failed'; error: string; authFailed: boolean }

export interface SyncDeps {
  host: SyncHost
  api: WetrakrApi
  prefs: Prefs
  hasAuth(): boolean
}

class SyncAbort extends Error {
  constructor(readonly result: Extract<ApiResult<unknown>, { ok: false }>) { super(result.error) }
}
class ScopeChanged extends Error {}

function must<T>(result: ApiResult<T>): T {
  if (!result.ok) throw new SyncAbort(result)
  return result.data
}

export const episodeKey = (showTmdb: string, season: number, episode: number) => `e:${showTmdb}:${season}:${episode}`
export const movieKeys = (m: { tmdbId?: string | null; imdbId?: string | null }) =>
  [m.tmdbId ? `m:tmdb:${m.tmdbId}` : null, m.imdbId ? `m:imdb:${m.imdbId}` : null].filter((k): k is string => k != null)
const newer = (a: string | null, b: string) => a != null && Date.parse(a) > Date.parse(b)
const sameSet = (a: string[], b: string[]) => a.length === b.length && a.every((x) => b.includes(x))

const running = new Set<string>()

/// Synken med WeTrakr (spec "Synk"): `last_activities` först; oförändrat →
/// klart efter ett anrop. Baslinje (första gången, en gång per dygn, Synka nu,
/// eller när journalen gått ut): hela historiken och bevakningslistan. Annars
/// bara journalen sedan förra gången. WeTrakrs hela sett-lista sparas ALDRIG
/// lokalt — den kan bli hundratals kB, och Android-lagringen har ett tak.
export async function runWetrakrSync(deps: SyncDeps, opts: { pushWatched: boolean; reason: string; full?: boolean }): Promise<SyncOutcome> {
  const { host, api, prefs } = deps
  const skip = (reason: string): SyncOutcome => {
    host.log(`synk (${opts.reason}): avstår — ${reason}`)
    return { status: 'skipped', reason }
  }
  await host.waitForStartIdle()
  const scope = host.scopeId() ?? ''
  if (running.has(scope)) return skip('en körning pågår redan')
  const wantWatched = prefs.isOn('watched')
  const wantWatchlist = prefs.isOn('watchlist')
  if (!wantWatched && !wantWatchlist) return skip('inga reglage påslagna')
  if (!deps.hasAuth()) return skip('inte ansluten')
  if (api.pausedUntil() > host.now()) return skip('WeTrakr har bett oss vänta (429)')
  const accountKey = host.accountKey()
  if (!accountKey) return skip('kontot är inte bekräftat än')
  const failure = host.readJson<{ count: number; at: number }>(FAILURE_KEY)
  if (failure && !opts.full) {
    const wait = Math.min(BACKOFF_BASE_MS * 2 ** (failure.count - 1), BACKOFF_MAX_MS)
    if (host.now() - failure.at < wait) return skip(`${failure.count} misslyckade körningar i rad — väntar`)
  }
  const guard = () => { if ((host.scopeId() ?? '') !== scope) throw new ScopeChanged() }

  running.add(scope)
  try {
    const acts = parseActivities(must(await api.call('GET', '/sync/last_activities')))
    guard()
    const stored = host.readJson<WtSnapshot>(SNAPSHOT_KEY)
    const snapshot = stored && stored.version === SNAPSHOT_VERSION && stored.accountKey === accountKey ? stored : null
    if (stored && !snapshot) host.log('synk: snapshoten hör till ett annat konto eller en äldre version — baslinje')

    const localShows = host.getShows()
    const localMovies = host.getMovies()
    const newlyOn = (kind: 'watched' | 'watchlist') => !snapshot || !snapshot.syncedKinds[kind]
    let baseline = !snapshot || !snapshot.journalFrom || opts.full === true
      || host.now() - snapshot.fullAt > FULL_EVERY_MS
      || (wantWatched && newlyOn('watched')) || (wantWatchlist && newlyOn('watchlist'))
    const remoteMoved = !snapshot
      || snapshot.stamps.watched !== acts.watched || snapshot.stamps.planning !== acts.planning || snapshot.stamps.removed !== acts.removed
    const localListChanged = wantWatchlist && snapshot != null
      && (!sameSet(localShows.map((e) => e.tmdbId), snapshot.watchlist.shows) || !sameSet(localMovies.map((e) => e.tmdbId), snapshot.watchlist.movies))
    if (!baseline && !remoteMoved && !localListChanged) {
      host.log(`synk (${opts.reason}): inget nytt — ett anrop`)
      return { status: 'unchanged' }
    }

    const unmarked: Record<string, string> = { ...(snapshot?.unmarked ?? {}) }
    const showMap: Record<string, string> = { ...(snapshot?.showMap ?? {}) }
    let journalFrom = snapshot?.journalFrom ?? null
    let changes = 0

    /** Ska en fjärrplay markera titeln sedd lokalt? Inte om användaren avmarkerat den efter playen. */
    const acceptPlay = (key: string, watchedAt: string | null): boolean => {
      const since = unmarked[key]
      if (!since) return true
      if (newer(watchedAt, since)) { delete unmarked[key]; return true }
      return false
    }

    // ---- Journalen (deltan) -------------------------------------------------
    let journal: JournalEntry[] | null = null
    if (!baseline && remoteMoved) {
      const read = await readJournal(api, journalFrom!)
      if (read === 'expired') {
        host.log('synk: journalen har gått ut — baslinje')
        baseline = true
      } else {
        journal = read.entries
        journalFrom = read.next ?? journalFrom
      }
    }
    guard()

    let watchlistIds = snapshot?.watchlist ?? { shows: [], movies: [] }

    if (baseline) {
      if (wantWatched) {
        const rows = [...await readHistory(api, 'movies'), ...await readHistory(api, 'episodes')]
        guard()
        for (const r of rows) if (r.kind === 'episode' && r.showWtId != null && r.tmdbId) showMap[String(r.showWtId)] = r.tmdbId
        changes += applyWatchedBaseline(host, rows, acceptPlay)
        if (opts.pushWatched) changes += await pushMissingWatched(api, host, rows, guard)
      }
      if (wantWatchlist) {
        const remote = [...await readPlanning(api, 'movies'), ...await readPlanning(api, 'shows')]
        guard()
        const out = await syncWatchlist(api, host, localShows, localMovies, remote, snapshot ? watchlistIds : null, guard)
        changes += out.changes
        watchlistIds = out.ids
      }
      journalFrom = acts.journalVisibleUntil ?? new Date(host.now()).toISOString()
    } else {
      if (journal && journal.length) changes += await applyJournal(api, host, journal, { wantWatched, wantWatchlist, showMap, acceptPlay, guard })
      if (localListChanged) {
        const remote = [...await readPlanning(api, 'movies'), ...await readPlanning(api, 'shows')]
        guard()
        const out = await syncWatchlist(api, host, host.getShows(), host.getMovies(), remote, watchlistIds, guard)
        changes += out.changes
        watchlistIds = out.ids
      } else if (wantWatchlist) {
        watchlistIds = { shows: host.getShows().map((e) => e.tmdbId), movies: host.getMovies().map((e) => e.tmdbId) }
      }
    }

    guard()
    const next: WtSnapshot = {
      version: SNAPSHOT_VERSION,
      accountKey,
      stamps: { watched: acts.watched, planning: acts.planning, removed: acts.removed },
      journalFrom,
      unmarked,
      watchlist: watchlistIds,
      showMap,
      syncedKinds: { watched: wantWatched || (snapshot?.syncedKinds.watched ?? false), watchlist: wantWatchlist || (snapshot?.syncedKinds.watchlist ?? false) },
      fullAt: baseline ? host.now() : snapshot?.fullAt ?? host.now(),
      syncedAt: host.now(),
    }
    host.writeJson(SNAPSHOT_KEY, next)
    host.writeJson(FAILURE_KEY, null)
    host.log(`synk (${opts.reason}): ${baseline ? 'baslinje' : 'journal'}, ${changes} ändringar`)
    return { status: 'done', changes }
  } catch (error) {
    if (error instanceof ScopeChanged) return skip('profilen byttes under körningen')
    const result = error instanceof SyncAbort ? error.result : null
    const message = error instanceof Error ? error.message : String(error)
    const previous = host.readJson<{ count: number; at: number }>(FAILURE_KEY)
    host.writeJson(FAILURE_KEY, { count: (previous?.count ?? 0) + 1, at: host.now() })
    host.log(`synk (${opts.reason}): misslyckades — ${result ? `${result.status} ` : ''}${message}`)
    return { status: 'failed', error: message, authFailed: result?.status === 401 }
  } finally {
    running.delete(scope)
  }
}

async function readJournal(api: WetrakrApi, from: string): Promise<'expired' | { entries: JournalEntry[]; next: string | null }> {
  const entries: JournalEntry[] = []
  let visibleUntil: string | null = null
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await api.call<unknown>('GET', '/sync/journal', { query: { from_date: from, category: 'watched,planning', limit: 1000, page } })
    if (!result.ok && (result.data as { error?: string } | undefined)?.error === 'JOURNAL_EXPIRED') return 'expired'
    const parsed = parseJournal(must(result))
    if (parsed.expired) return 'expired'
    entries.push(...parsed.entries)
    visibleUntil = parsed.visibleUntil ?? visibleUntil
    const count = result.ok ? result.pagination?.pageCount ?? 1 : 1
    if (page >= count || parsed.entries.length === 0) break
  }
  const newest = entries.reduce<string | null>((best, e) => (!best || Date.parse(e.at) > Date.parse(best) ? e.at : best), null)
  return { entries, next: newest ?? visibleUntil }
}

async function readPaged<T>(api: WetrakrApi, path: string, limit: number, parse: (data: unknown) => T[], compact: boolean): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await api.call<unknown>('GET', path, { query: { page, limit, ...(compact ? { compact: true } : {}) } })
    const rows = parse(must(result))
    out.push(...rows)
    const count = result.ok ? result.pagination?.pageCount ?? 1 : 1
    if (page >= count || rows.length === 0) break
  }
  return out
}

const readHistory = (api: WetrakrApi, target: 'movies' | 'episodes') => readPaged<HistoryRow>(api, `/sync/tracking/watched/history/${target}`, HISTORY_PAGE, parseHistoryPage, true)
const readPlanning = (api: WetrakrApi, target: 'movies' | 'shows') => readPaged<PlanningRow>(api, `/sync/tracking/planning/${target}`, PLANNING_PAGE, parsePlanningPage, false)

/** Fjärrens sett som saknas lokalt, en skrivning per sort (som SIMKL: en per titel frös en Shield). */
function applyWatchedBaseline(host: SyncHost, rows: HistoryRow[], acceptPlay: (key: string, at: string | null) => boolean): number {
  const latest = new Map<string, HistoryRow>()
  for (const r of rows) {
    if (!r.tmdbId && !r.imdbId) continue
    const key = r.kind === 'episode' ? (r.tmdbId && r.season != null && r.episode != null ? episodeKey(r.tmdbId, r.season, r.episode) : null) : movieKeys(r)[0]!
    if (!key) continue
    const prev = latest.get(key)
    if (!prev || newer(r.watchedAt, prev.watchedAt ?? '1970-01-01T00:00:00Z')) latest.set(key, r)
  }
  const localKeys = new Set<string>([
    ...host.getWatchedEpisodes().map((e) => episodeKey(e.tmdbId, e.season, e.episode)),
    ...host.getWatchedMovies().flatMap((m) => movieKeys(m)),
  ])
  const episodes: Array<{ tmdbId: string; season: number; episode: number; watchedAt: string | null }> = []
  const movies: Array<{ tmdbId: string | null; imdbId: string | null; watchedAt: string | null }> = []
  for (const [key, r] of latest) {
    if (r.kind === 'episode' ? localKeys.has(key) : movieKeys(r).some((k) => localKeys.has(k))) continue
    if (!acceptPlay(key, r.watchedAt)) continue
    if (r.kind === 'episode') episodes.push({ tmdbId: r.tmdbId!, season: r.season!, episode: r.episode!, watchedAt: r.watchedAt })
    else movies.push({ tmdbId: r.tmdbId, imdbId: r.imdbId, watchedAt: r.watchedAt })
  }
  if (episodes.length) host.markEpisodesWatched(episodes)
  if (movies.length) host.markMoviesWatched(movies)
  return episodes.length + movies.length
}

/** Lokala sett som WeTrakr saknar, i omgångar om högst 100 poster. */
async function pushMissingWatched(api: WetrakrApi, host: SyncHost, rows: HistoryRow[], guard: () => void): Promise<number> {
  const remote = new Set<string>()
  for (const r of rows) {
    if (r.kind === 'episode' && r.tmdbId && r.season != null && r.episode != null) remote.add(episodeKey(r.tmdbId, r.season, r.episode))
    else if (r.kind === 'movie') for (const k of movieKeys(r)) remote.add(k)
  }
  const items: TrackingItem[] = []
  let withoutId = 0
  for (const m of host.getWatchedMovies()) {
    const keys = movieKeys(m)
    if (!keys.length) { withoutId += 1; continue }
    if (keys.some((k) => remote.has(k))) continue
    if (!m.tmdbId) { withoutId += 1; continue }
    items.push({ kind: 'movie', tmdbId: m.tmdbId, imdbId: m.imdbId ?? null, status: 'watched', trackedAt: m.watchedAt || null })
  }
  for (const e of host.getWatchedEpisodes()) {
    if (remote.has(episodeKey(e.tmdbId, e.season, e.episode))) continue
    items.push({ kind: 'episode', tmdbId: e.tmdbId, season: e.season, episode: e.episode, status: 'watched', trackedAt: e.watchedAt ?? null })
  }
  if (withoutId) host.log(`synk: ${withoutId} sedda titlar utan id hoppas över`)
  for (let i = 0; i < items.length; i += PUSH_BATCH) {
    guard()
    must(await api.call('POST', '/sync/tracking', { body: buildTrackingBody(items.slice(i, i + PUSH_BATCH)) }))
  }
  if (items.length) host.log(`synk: ${items.length} sedda skickade till WeTrakr`)
  return items.length
}

async function syncWatchlist(
  api: WetrakrApi, host: SyncHost, localShows: LocalEntry[], localMovies: LocalEntry[], remote: PlanningRow[],
  snapshotIds: { shows: string[]; movies: string[] } | null, guard: () => void,
): Promise<{ changes: number; ids: { shows: string[]; movies: string[] } }> {
  const toEntry = (r: PlanningRow): RemoteEntry => ({ tmdbId: r.tmdbId!, imdbId: r.imdbId, title: r.title, posterUrl: null })
  const remoteShows = remote.filter((r) => r.kind === 'show' && r.tmdbId).map(toEntry)
  const remoteMovies = remote.filter((r) => r.kind === 'movie' && r.tmdbId).map(toEntry)
  const showPlan = host.planWatchlistSync(localShows, remoteShows, snapshotIds?.shows ?? null, 'merge')
  const moviePlan = host.planWatchlistSync(localMovies, remoteMovies, snapshotIds?.movies ?? null, 'merge')
  const send = async (path: '/sync/tracking' | '/sync/tracking/remove', kind: 'movie' | 'show', entries: RemoteEntry[]) => {
    if (!entries.length) return
    guard()
    must(await api.call('POST', path, { body: buildTrackingBody(entries.map((e) => ({ kind, tmdbId: e.tmdbId, imdbId: e.imdbId, status: 'planning' as const }))) }))
  }
  await send('/sync/tracking', 'movie', moviePlan.pushAdds)
  await send('/sync/tracking', 'show', showPlan.pushAdds)
  await send('/sync/tracking/remove', 'movie', moviePlan.pushRemoves)
  await send('/sync/tracking/remove', 'show', showPlan.pushRemoves)
  guard()
  if (showPlan.localAdds.length) host.addShows(showPlan.localAdds)
  for (const id of showPlan.localRemoveIds) host.removeShow(id)
  if (moviePlan.localAdds.length) host.addMovies(moviePlan.localAdds)
  for (const id of moviePlan.localRemoveIds) host.removeMovie(id)
  const changes = [showPlan, moviePlan].reduce((n, p) => n + p.pushAdds.length + p.pushRemoves.length + p.localAdds.length + p.localRemoveIds.length, 0)
  return { changes, ids: { shows: showPlan.nextIds, movies: moviePlan.nextIds } }
}

async function applyJournal(
  api: WetrakrApi, host: SyncHost, entries: JournalEntry[],
  ctx: { wantWatched: boolean; wantWatchlist: boolean; showMap: Record<string, string>; acceptPlay: (key: string, at: string | null) => boolean; guard: () => void },
): Promise<number> {
  const episodes: Array<{ tmdbId: string; season: number; episode: number; watchedAt: string | null }> = []
  const movies: Array<{ tmdbId: string | null; imdbId: string | null; watchedAt: string | null }> = []
  const addShows: RemoteEntry[] = []
  const addMovies: RemoteEntry[] = []
  const removeShows: string[] = []
  const removeMovies: string[] = []
  let changes = 0

  const showTmdb = async (wtId: number): Promise<string | null> => {
    const known = ctx.showMap[String(wtId)]
    if (known) return known
    const result = await api.call<unknown>('GET', `/shows/${wtId}`)
    const tmdb = result.ok ? idsOf((result.data as { ids?: unknown } | null)?.ids).tmdbId : null
    if (tmdb) ctx.showMap[String(wtId)] = tmdb
    else host.log(`synk: serie ${wtId} saknar TMDb-id — avsnittet hoppas över`)
    return tmdb
  }

  for (const e of entries) {
    if (e.category === 'watched' && e.status !== 'removed' && ctx.wantWatched) {
      if (e.type === 'movie' && (e.tmdbId || e.imdbId)) {
        const key = movieKeys(e)[0]!
        if (ctx.acceptPlay(key, e.watchedAt)) movies.push({ tmdbId: e.tmdbId, imdbId: e.imdbId, watchedAt: e.watchedAt })
      } else if (e.type === 'episode' && e.showWtId != null && e.season != null && e.episode != null) {
        const tmdb = await showTmdb(e.showWtId)
        if (tmdb && ctx.acceptPlay(episodeKey(tmdb, e.season, e.episode), e.watchedAt)) episodes.push({ tmdbId: tmdb, season: e.season, episode: e.episode, watchedAt: e.watchedAt })
      }
    } else if (e.category === 'planning' && ctx.wantWatchlist && e.tmdbId && (e.type === 'movie' || e.type === 'show')) {
      const entry: RemoteEntry = { tmdbId: e.tmdbId, imdbId: e.imdbId, title: '', posterUrl: null }
      if (e.status === 'removed') (e.type === 'movie' ? removeMovies : removeShows).push(e.tmdbId)
      else (e.type === 'movie' ? addMovies : addShows).push(entry)
    }
  }
  ctx.guard()
  const localEpisodes = new Set(host.getWatchedEpisodes().map((x) => episodeKey(x.tmdbId, x.season, x.episode)))
  const localMovies = new Set(host.getWatchedMovies().flatMap((m) => movieKeys(m)))
  const newEpisodes = episodes.filter((x) => !localEpisodes.has(episodeKey(x.tmdbId, x.season, x.episode)))
  const newMovies = movies.filter((m) => !movieKeys(m).some((k) => localMovies.has(k)))
  if (newEpisodes.length) host.markEpisodesWatched(newEpisodes)
  if (newMovies.length) host.markMoviesWatched(newMovies)
  changes += newEpisodes.length + newMovies.length
  const haveShows = new Set(host.getShows().map((x) => x.tmdbId))
  const haveMovies = new Set(host.getMovies().map((x) => x.tmdbId))
  const shows = addShows.filter((x) => !haveShows.has(x.tmdbId))
  const films = addMovies.filter((x) => !haveMovies.has(x.tmdbId))
  if (shows.length) host.addShows(shows)
  if (films.length) host.addMovies(films)
  for (const id of removeShows) if (haveShows.has(id)) { host.removeShow(id); changes += 1 }
  for (const id of removeMovies) if (haveMovies.has(id)) { host.removeMovie(id); changes += 1 }
  return changes + shows.length + films.length
}
