import type { Prefs } from '../../_shared/tracker-kit/prefs'
import type { WetrakrApi } from './api'
import { idsOf, parseActivities, parseHistoryPage, parseJournal, parsePlanningPage, type HistoryRow, type JournalEntry, type PlanningRow } from './parse'
import { buildTrackingBody, type TrackingItem } from './payloads'
import type { ApiResult, LocalEntry, RemoteEntry } from './types'

export const SNAPSHOT_KEY = 'wetrakr_sync_snapshot'
export const FAILURE_KEY = 'wetrakr_sync_failure'
/// Avmarkeringar (nyckel → när), skrivna av BRYGGAN när användaren avmarkerar.
/// Egen nyckel, inte i snapshoten: synken kan köra i minuter, och en snapshot
/// som läses i början och skrivs i slutet hade skrivit över en avmarkering som
/// gjordes under tiden. Motorn tar bara bort poster den själv läst.
export const UNMARKED_KEY = 'wetrakr_unmarked'
/** Journalen läses om med så här mycket överlapp; redan tillämpade rader hoppas över. */
const JOURNAL_OVERLAP_MS = 5_000
const REMOVED_KEEP_MS = 90 * 86_400_000
const JOURNAL_CATEGORIES = 'watched,planning,watching,waiting,paused,dropped'
const SHOW_FOLLOW_CATEGORIES = new Set(['planning', 'watching', 'waiting', 'paused'])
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
  /** Rader (entry_id) vid markören som redan tillämpats — journalen läses om med överlapp. */
  journalSeen: string[]
  /** Plays som raderats på wetrakr.com (nyckel → när): skickas inte tillbaka av baslinjen. */
  remoteRemoved: Record<string, string>
  watchlist: { shows: string[]; movies: string[] }
  /** WeTrakrs serie-id → TMDb-id. Journalen anger avsnitt bara med seriens WeTrakr-id. */
  showMap: Record<string, string>
  syncedKinds: { watched: boolean; watchlist: boolean }
  fullAt: number
  syncedAt: number
}

export type SyncOutcome =
  | { status: 'skipped'; reason: string }
  | { status: 'unchanged'; playingStamp?: string | null }
  | { status: 'done'; changes: number; playingStamp?: string | null }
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
      // Ett avslaget reglage glöms även när inget annat ändrats, så att nästa
      // påslag blir en ny sammanslagning och inte jämförs mot en gammal lista.
      if (snapshot && ((!wantWatched && snapshot.syncedKinds.watched) || (!wantWatchlist && snapshot.syncedKinds.watchlist))) {
        host.writeJson(SNAPSHOT_KEY, { ...snapshot, syncedKinds: { watched: wantWatched, watchlist: wantWatchlist } })
      }
      host.log(`synk (${opts.reason}): inget nytt — ett anrop`)
      return { status: 'unchanged', playingStamp: acts.playing }
    }

    const unmarkedAtStart = host.readJson<Record<string, string>>(UNMARKED_KEY) ?? {}
    const cleared = new Set<string>()
    const showMap: Record<string, string> = { ...(snapshot?.showMap ?? {}) }
    const remoteRemoved: Record<string, string> = Object.fromEntries(Object.entries(snapshot?.remoteRemoved ?? {}).filter(([, at]) => host.now() - Date.parse(at) < REMOVED_KEEP_MS))
    let journalFrom = snapshot?.journalFrom ?? null
    let journalSeen = snapshot?.journalSeen ?? []
    let changes = 0

    /** Ska en fjärrplay markera titeln sedd lokalt? Inte om användaren avmarkerat den efter playen. */
    const acceptPlay = (key: string, watchedAt: string | null): boolean => {
      const since = unmarkedAtStart[key]
      if (!since || cleared.has(key)) return true
      if (newer(watchedAt, since)) { cleared.add(key); return true }
      return false
    }

    // ---- Journalen (deltan) -------------------------------------------------
    let journal: JournalEntry[] | null = null
    if (!baseline && remoteMoved) {
      const read = await readJournal(api, journalFrom!, new Set(journalSeen))
      if (read === 'expired') {
        host.log('synk: journalen har gått ut — baslinje')
        baseline = true
      } else {
        journal = read.entries
        journalFrom = read.next ?? journalFrom
        journalSeen = read.seenAtMark
      }
    }
    guard()

    let watchlistIds = snapshot?.watchlist ?? { shows: [], movies: [] }

    if (baseline) {
      if (wantWatched) {
        const rows = [...await readHistory(api, 'movies'), ...await readHistory(api, 'episodes')]
        guard()
        for (const r of rows) if (r.kind === 'episode' && r.showWtId != null && r.tmdbId) showMap[String(r.showWtId)] = r.tmdbId
        // Avsnitt vars serie saknar TMDb-id i historiken: slå upp serien (en gång,
        // sedan i kartan). Annars skickades samma avsnitt om vid varje baslinje.
        const resolveShow = createShowResolver(api, host, showMap)
        for (const r of rows) {
          if (r.kind === 'episode' && !r.tmdbId && r.showWtId != null) r.tmdbId = await resolveShow(r.showWtId)
        }
        guard()
        // En avmarkering vars titel inte längre har någon play hos WeTrakr behövs inte mer.
        const remoteKeys = new Set(rows.flatMap((r) => (r.kind === 'episode'
          ? (r.tmdbId && r.season != null && r.episode != null ? [episodeKey(r.tmdbId, r.season, r.episode)] : [])
          : movieKeys(r))))
        for (const key of Object.keys(unmarkedAtStart)) if (!remoteKeys.has(key)) cleared.add(key)
        changes += applyWatchedBaseline(host, rows, acceptPlay)
        if (opts.pushWatched) changes += await pushMissingWatched(api, host, rows, guard, remoteRemoved)
      }
      if (wantWatchlist) {
        const remote = await readRemoteLists(api)
        guard()
        // Nyss påslagen (eller första gången): sammanslagning utan borttagningar.
        const out = await syncWatchlist(api, host, localShows, localMovies, remote, snapshot?.syncedKinds.watchlist ? watchlistIds : null, guard)
        changes += out.changes
        watchlistIds = out.ids
      }
      journalFrom = acts.journalVisibleUntil ?? acts.all ?? journalFrom ?? new Date(host.now()).toISOString()
      journalSeen = []
    } else {
      if (journal && journal.length) changes += await applyJournal(api, host, journal, { wantWatched, wantWatchlist, showMap, remoteRemoved, acceptPlay, guard })
      if (localListChanged) {
        const remote = await readRemoteLists(api)
        guard()
        const out = await syncWatchlist(api, host, host.getShows(), host.getMovies(), remote, watchlistIds, guard)
        changes += out.changes
        watchlistIds = out.ids
      } else if (wantWatchlist) {
        watchlistIds = { shows: host.getShows().map((e) => e.tmdbId), movies: host.getMovies().map((e) => e.tmdbId) }
      }
    }

    guard()
    // En stämpel nyare än vad journalen visar än är en ändring att läsa NÄSTA
    // gång, inte en att markera som sedd (referensen, last_activities).
    const visible = acts.journalVisibleUntil
    const seen = (stamp: string | null, previous: string | null | undefined) =>
      stamp && visible && Date.parse(stamp) > Date.parse(visible) ? previous ?? null : stamp
    const next: WtSnapshot = {
      version: SNAPSHOT_VERSION,
      accountKey,
      stamps: {
        watched: seen(acts.watched, snapshot?.stamps.watched),
        planning: seen(acts.planning, snapshot?.stamps.planning),
        removed: seen(acts.removed, snapshot?.stamps.removed),
      },
      journalFrom,
      journalSeen,
      remoteRemoved,
      watchlist: watchlistIds,
      showMap,
      // Ett avslaget reglage glöms: slås det på igen blir det en ny sammanslagning.
      syncedKinds: { watched: wantWatched, watchlist: wantWatchlist },
      fullAt: baseline ? host.now() : snapshot?.fullAt ?? host.now(),
      syncedAt: host.now(),
    }
    host.writeJson(SNAPSHOT_KEY, next)
    host.writeJson(FAILURE_KEY, null)
    if (cleared.size) {
      // Läs om: bryggan kan ha skrivit nya avmarkeringar under körningen.
      const fresh = { ...(host.readJson<Record<string, string>>(UNMARKED_KEY) ?? {}) }
      for (const key of cleared) if (fresh[key] === unmarkedAtStart[key]) delete fresh[key]
      host.writeJson(UNMARKED_KEY, fresh)
    }
    host.log(`synk (${opts.reason}): ${baseline ? 'baslinje' : 'journal'}, ${changes} ändringar`)
    return { status: 'done', changes, playingStamp: acts.playing }
  } catch (error) {
    if (error instanceof ScopeChanged) return skip('profilen byttes under körningen')
    const result = error instanceof SyncAbort ? error.result : null
    const message = error instanceof Error ? error.message : String(error)
    if ((host.scopeId() ?? '') === scope) {
      const previous = host.readJson<{ count: number; at: number }>(FAILURE_KEY)
      host.writeJson(FAILURE_KEY, { count: (previous?.count ?? 0) + 1, at: host.now() })
    }
    host.log(`synk (${opts.reason}): misslyckades — ${result ? `${result.status} ` : ''}${message}`)
    return { status: 'failed', error: message, authFailed: result?.status === 401 }
  } finally {
    running.delete(scope)
  }
}

/// Seriens TMDb-id ur WeTrakrs serie-id: kartan först, annars GET /shows/{id}
/// en gång. Ett tillfälligt fel avbryter körningen; bara ett svar utan id (eller
/// 404) räknas som "finns inte" — och bara för den här körningen.
function createShowResolver(api: WetrakrApi, host: SyncHost, showMap: Record<string, string>) {
  const missing = new Set<number>()
  return async (wtId: number): Promise<string | null> => {
    const known = showMap[String(wtId)]
    if (known) return known
    if (missing.has(wtId)) return null
    const result = await api.call<unknown>('GET', `/shows/${wtId}`)
    if (!result.ok && result.status !== 404) must(result)
    const tmdb = result.ok ? idsOf((result.data as { ids?: unknown } | null)?.ids).tmdbId : null
    if (tmdb) showMap[String(wtId)] = tmdb
    else {
      missing.add(wtId)
      host.log(`synk: serie ${wtId} saknar TMDb-id — avsnittet hoppas över`)
    }
    return tmdb
  }
}

async function readJournal(api: WetrakrApi, from: string, seen: Set<string>): Promise<'expired' | { entries: JournalEntry[]; next: string | null; seenAtMark: string[] }> {
  const all: JournalEntry[] = []
  let visibleUntil: string | null = null
  const overlapFrom = new Date(Date.parse(from) - JOURNAL_OVERLAP_MS).toISOString()
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await api.call<unknown>('GET', '/sync/journal', { query: { from_date: Number.isFinite(Date.parse(from)) ? overlapFrom : from, category: JOURNAL_CATEGORIES, limit: 1000, page } })
    if (!result.ok && (result.data as { error?: string } | undefined)?.error === 'JOURNAL_EXPIRED') return 'expired'
    const parsed = parseJournal(must(result))
    if (parsed.expired) return 'expired'
    all.push(...parsed.entries)
    visibleUntil = parsed.visibleUntil ?? visibleUntil
    const count = result.ok ? result.pagination?.pageCount ?? 1 : 1
    if (page >= count || parsed.entries.length === 0) break
  }
  const entries = all.filter((e) => !seen.has(e.entryId))
  const newest = all.reduce<string | null>((best, e) => (!best || Date.parse(e.at) > Date.parse(best) ? e.at : best), null)
  if (!newest) return { entries, next: visibleUntil && Number.isFinite(Date.parse(visibleUntil)) && Date.parse(visibleUntil) > Date.parse(from) ? visibleUntil : from, seenAtMark: [...seen] }
  // Raderna inom överlappet före den nya markören: de läses igen nästa gång och ska då hoppas över.
  const window = Date.parse(newest) - JOURNAL_OVERLAP_MS
  const seenAtMark = all.filter((e) => Date.parse(e.at) >= window).map((e) => e.entryId)
  return { entries, next: newest, seenAtMark }
}

async function readPaged<T>(api: WetrakrApi, path: string, limit: number, parse: (data: unknown) => T[]): Promise<T[]> {
  const out: T[] = []
  for (let page = 1; page <= MAX_PAGES; page += 1) {
    const result = await api.call<unknown>('GET', path, { query: { page, limit } })
    const rows = parse(must(result))
    out.push(...rows)
    const count = result.ok ? result.pagination?.pageCount ?? 1 : 1
    if (page >= count || rows.length === 0) break
  }
  return out
}

/// Kompakta sidor går BARA med markören `after` (= X-Pagination-Next); `page`
/// tillsammans med `compact=true` svarar 400 CURSOR_REQUIRED.
async function readCompact<T>(api: WetrakrApi, path: string, limit: number, parse: (data: unknown) => T[]): Promise<T[]> {
  const out: T[] = []
  let after: string | undefined
  for (let n = 0; n < MAX_PAGES; n += 1) {
    const result = await api.call<unknown>('GET', path, { query: { compact: true, limit, ...(after ? { after } : {}) } })
    const rows = parse(must(result))
    out.push(...rows)
    after = result.ok ? result.pagination?.next : undefined
    if (!after || rows.length === 0) break
  }
  return out
}

const readHistory = (api: WetrakrApi, target: 'movies' | 'episodes') => readCompact<HistoryRow>(api, `/sync/tracking/watched/history/${target}`, HISTORY_PAGE, parseHistoryPage)
/** Lägen där en serie räknas som FÖLJD i Lumovi (följlistan och kalendern). */
const FOLLOW_STATUSES = ['planning', 'watching', 'waiting', 'hold'] as const
/** Lägen som bara säger att WeTrakr redan känner serien — dit skickas inget Planerad. */
const KNOWN_ONLY_STATUSES = ['dropped', 'watched'] as const

const readList = async (api: WetrakrApi, status: string, target: 'movies' | 'shows') =>
  (await readPaged<PlanningRow>(api, `/sync/tracking/${status}/${target}`, PLANNING_PAGE, parsePlanningPage)).map((r) => ({ ...r, status }))

export interface RemoteLists { movies: PlanningRow[]; showsFollow: PlanningRow[]; showsKnown: Set<string> }

/// Bevakningslistan hos WeTrakr. Filmer: Planerad. Serier: allt som räknas som
/// följt — en serie lämnar Planerad för Tittar på vid första avsnittet, och det
/// är ingen avföljning (samma lärdom som Trakt, watchlist-merge.ts keepLocal).
async function readRemoteLists(api: WetrakrApi): Promise<RemoteLists> {
  const movies = await readList(api, 'planning', 'movies')
  const showsFollow: PlanningRow[] = []
  for (const st of FOLLOW_STATUSES) showsFollow.push(...await readList(api, st, 'shows'))
  const showsKnown = new Set(showsFollow.map((r) => r.tmdbId).filter((id): id is string => id != null))
  for (const st of KNOWN_ONLY_STATUSES) for (const r of await readList(api, st, 'shows')) if (r.tmdbId) showsKnown.add(r.tmdbId)
  return { movies, showsFollow, showsKnown }
}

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
async function pushMissingWatched(api: WetrakrApi, host: SyncHost, rows: HistoryRow[], guard: () => void, removed: Record<string, string>): Promise<number> {
  const remote = new Set<string>(Object.keys(removed))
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
  api: WetrakrApi, host: SyncHost, localShows: LocalEntry[], localMovies: LocalEntry[], remote: RemoteLists,
  snapshotIds: { shows: string[]; movies: string[] } | null, guard: () => void,
): Promise<{ changes: number; ids: { shows: string[]; movies: string[] } }> {
  const toEntry = (r: PlanningRow): RemoteEntry => ({ tmdbId: r.tmdbId!, imdbId: r.imdbId, title: r.title, posterUrl: null })
  const unique = (rows: PlanningRow[]) => [...new Map(rows.filter((r) => r.tmdbId).map((r) => [r.tmdbId!, r])).values()]
  const followRows = unique(remote.showsFollow)
  const statusOf = new Map(followRows.map((r) => [r.tmdbId!, r.status]))
  // Serier: keepLocal — en serie som saknas hos WeTrakr tas aldrig bort lokalt.
  const showPlan = host.planWatchlistSync(localShows, followRows.map(toEntry), snapshotIds?.shows ?? null, 'merge', { keepLocal: true })
  const moviePlan = host.planWatchlistSync(localMovies, unique(remote.movies).map(toEntry), snapshotIds?.movies ?? null, 'merge')
  // Aldrig Planerad för en serie WeTrakr redan har i ett annat läge (Klar,
  // Avbruten …): det hade flyttat den. Och avföljning tar bara bort den ur Planerad.
  const showAdds = showPlan.pushAdds.filter((e) => !remote.showsKnown.has(e.tmdbId))
  const showRemoves = showPlan.pushRemoves.filter((e) => statusOf.get(e.tmdbId) === 'planning')
  // En lokalt sedd film läggs inte i Planerad hos WeTrakr.
  const watchedMovies = new Set(host.getWatchedMovies().map((m) => m.tmdbId).filter(Boolean))
  const movieAdds = moviePlan.pushAdds.filter((e) => !watchedMovies.has(e.tmdbId))
  const send = async (path: '/sync/tracking' | '/sync/tracking/remove', kind: 'movie' | 'show', entries: RemoteEntry[]) => {
    if (!entries.length) return
    guard()
    must(await api.call('POST', path, { body: buildTrackingBody(entries.map((e) => ({ kind, tmdbId: e.tmdbId, imdbId: e.imdbId, status: 'planning' as const }))) }))
  }
  await send('/sync/tracking', 'movie', movieAdds)
  await send('/sync/tracking', 'show', showAdds)
  await send('/sync/tracking/remove', 'movie', moviePlan.pushRemoves)
  await send('/sync/tracking/remove', 'show', showRemoves)
  guard()
  if (showPlan.localAdds.length) host.addShows(showPlan.localAdds)
  if (moviePlan.localAdds.length) host.addMovies(moviePlan.localAdds)
  for (const id of moviePlan.localRemoveIds) host.removeMovie(id)
  const changes = movieAdds.length + showAdds.length + moviePlan.pushRemoves.length + showRemoves.length
    + showPlan.localAdds.length + moviePlan.localAdds.length + moviePlan.localRemoveIds.length
  return { changes, ids: { shows: showPlan.nextIds, movies: moviePlan.nextIds } }
}

async function applyJournal(
  api: WetrakrApi, host: SyncHost, entries: JournalEntry[],
  ctx: { wantWatched: boolean; wantWatchlist: boolean; showMap: Record<string, string>; remoteRemoved: Record<string, string>; acceptPlay: (key: string, at: string | null) => boolean; guard: () => void },
): Promise<number> {
  const showTmdb = createShowResolver(api, host, ctx.showMap)

  // Slutläget per titel, i journalens ordning: sista raden vinner.
  type Watched = { kind: 'movie'; tmdbId: string | null; imdbId: string | null; watchedAt: string | null } | { kind: 'episode'; tmdbId: string; season: number; episode: number; watchedAt: string | null }
  const watched = new Map<string, { add: boolean; item: Watched; at: string }>()
  const planning = new Map<string, { add: boolean; kind: 'movie' | 'show'; entry: RemoteEntry }>()
  /** Filmer som setts i den här omgången — oavsett reglaget för sett (se planning nedan). */
  const watchedMovieIds = new Set<string>()
  for (const e of [...entries].sort((a, b) => Date.parse(a.at) - Date.parse(b.at))) {
    if (e.category === 'watched' && e.type === 'movie' && e.status !== 'removed' && e.tmdbId) watchedMovieIds.add(e.tmdbId)
    if (e.category === 'watched' && ctx.wantWatched) {
      let key: string | null = null
      let item: Watched | null = null
      if (e.type === 'movie' && (e.tmdbId || e.imdbId)) {
        key = movieKeys(e)[0]!
        item = { kind: 'movie', tmdbId: e.tmdbId, imdbId: e.imdbId, watchedAt: e.watchedAt }
      } else if (e.type === 'episode' && e.showWtId != null && e.season != null && e.episode != null) {
        const tmdb = await showTmdb(e.showWtId)
        if (tmdb) {
          key = episodeKey(tmdb, e.season, e.episode)
          item = { kind: 'episode', tmdbId: tmdb, season: e.season, episode: e.episode, watchedAt: e.watchedAt }
        }
      }
      if (key && item) watched.set(key, { add: e.status !== 'removed', item, at: e.at })
    } else if (ctx.wantWatchlist && e.tmdbId && e.type === 'show') {
      // Serier: ett följläge in = följd; Avbruten in = avföljd. Att LÄMNA ett
      // läge (Planerad → Tittar på vid första avsnittet) är ingen avföljning.
      const entry = { tmdbId: e.tmdbId, imdbId: e.imdbId, title: e.title, posterUrl: null }
      if (e.status !== 'removed' && SHOW_FOLLOW_CATEGORIES.has(e.category)) planning.set(`show:${e.tmdbId}`, { add: true, kind: 'show', entry })
      else if (e.status !== 'removed' && e.category === 'dropped') planning.set(`show:${e.tmdbId}`, { add: false, kind: 'show', entry })
    } else if (ctx.wantWatchlist && e.tmdbId && e.type === 'movie' && e.category === 'planning') {
      planning.set(`movie:${e.tmdbId}`, { add: e.status !== 'removed', kind: 'movie', entry: { tmdbId: e.tmdbId, imdbId: e.imdbId, title: e.title, posterUrl: null } })
    }
  }
  ctx.guard()

  const localEpisodes = new Set(host.getWatchedEpisodes().map((x) => episodeKey(x.tmdbId, x.season, x.episode)))
  const localMovies = new Set(host.getWatchedMovies().flatMap((m) => movieKeys(m)))
  const episodes: Array<{ tmdbId: string; season: number; episode: number; watchedAt: string | null }> = []
  const movies: Array<{ tmdbId: string | null; imdbId: string | null; watchedAt: string | null }> = []
  for (const [key, { add, item, at }] of watched) {
    if (!add) {
      // Raderad på wetrakr.com: står kvar lokalt (tillägg åt båda hållen), men
      // baslinjen får inte skicka tillbaka den.
      ctx.remoteRemoved[key] = at
      continue
    }
    delete ctx.remoteRemoved[key]
    if (!ctx.acceptPlay(key, item.watchedAt)) continue
    if (item.kind === 'episode') {
      if (!localEpisodes.has(key)) episodes.push({ tmdbId: item.tmdbId, season: item.season, episode: item.episode, watchedAt: item.watchedAt })
    } else if (!movieKeys(item).some((k) => localMovies.has(k))) {
      movies.push({ tmdbId: item.tmdbId, imdbId: item.imdbId, watchedAt: item.watchedAt })
    }
  }
  if (episodes.length) host.markEpisodesWatched(episodes)
  if (movies.length) host.markMoviesWatched(movies)
  let changes = episodes.length + movies.length

  const haveShows = new Set(host.getShows().map((x) => x.tmdbId))
  const haveMovies = new Set(host.getMovies().map((x) => x.tmdbId))
  const addShows: RemoteEntry[] = []
  const addMovies: RemoteEntry[] = []
  // En film som lämnade Planerad för att den setts ligger kvar i Lumovis lista.
  for (const { add, kind, entry } of planning.values()) {
    if (!add && kind === 'movie' && watchedMovieIds.has(entry.tmdbId)) continue
    const have = kind === 'movie' ? haveMovies : haveShows
    if (add && !have.has(entry.tmdbId)) (kind === 'movie' ? addMovies : addShows).push(entry)
    else if (!add && have.has(entry.tmdbId)) {
      if (kind === 'movie') host.removeMovie(entry.tmdbId)
      else host.removeShow(entry.tmdbId)
      changes += 1
    }
  }
  if (addShows.length) host.addShows(addShows)
  if (addMovies.length) host.addMovies(addMovies)
  return changes + addShows.length + addMovies.length
}
