import { beforeEach, describe, expect, it } from 'vitest'
import type { WetrakrApi, Method, CallOptions } from './api'
import type { LocalEntry, RemoteEntry } from './types'
import { FAILURE_KEY, SNAPSHOT_KEY, UNMARKED_KEY, runWetrakrSync, type SyncHost, type WtSnapshot } from './sync-engine'

const T0 = Date.parse('2026-11-30T12:00:00Z')

type Route = (opts: CallOptions) => { status: number; data: unknown; pagination?: Record<string, number> }

function makeApi(routes: Record<string, Route>) {
  const calls: Array<{ method: Method; path: string; opts: CallOptions }> = []
  const api: WetrakrApi = {
    pausedUntil: () => 0,
    async call(method, path, opts = {}) {
      calls.push({ method, path, opts })
      const route = routes[`${method} ${path}`]
      if (!route) return { ok: false, status: 404, error: `no route ${method} ${path}` }
      const r = route(opts)
      return r.status < 400 ? { ok: true, status: r.status, data: r.data as never, pagination: r.pagination ?? null } : { ok: false, status: r.status, error: String((r.data as { error?: string })?.error ?? r.status), data: r.data }
    },
  }
  return { api, calls }
}

function makeHost(init: { episodes?: Array<{ tmdbId: string; season: number; episode: number; watchedAt?: string }>; movies?: Array<{ tmdbId?: string | null; imdbId?: string | null; watchedAt: string }>; shows?: LocalEntry[]; watchlistMovies?: LocalEntry[] } = {}) {
  const store = new Map<string, unknown>()
  const state = {
    episodes: [...(init.episodes ?? [])],
    movies: [...(init.movies ?? [])],
    shows: [...(init.shows ?? [])],
    watchlistMovies: [...(init.watchlistMovies ?? [])],
    marked: { episodes: [] as unknown[], movies: [] as unknown[] },
    scope: 'p1',
    logs: [] as string[],
  }
  const host: SyncHost = {
    getShows: () => state.shows,
    getMovies: () => state.watchlistMovies,
    addShows: (e: RemoteEntry[]) => { state.shows.push(...e) },
    removeShow: (id) => { state.shows = state.shows.filter((s) => s.tmdbId !== id) },
    addMovies: (e: RemoteEntry[]) => { state.watchlistMovies.push(...e) },
    removeMovie: (id) => { state.watchlistMovies = state.watchlistMovies.filter((s) => s.tmdbId !== id) },
    getWatchedEpisodes: () => state.episodes,
    getWatchedMovies: () => state.movies,
    markEpisodesWatched: (eps) => { state.marked.episodes.push(...eps); for (const e of eps) state.episodes.push({ tmdbId: e.tmdbId, season: e.season, episode: e.episode, watchedAt: e.watchedAt ?? undefined }) },
    markMoviesWatched: (ms) => { state.marked.movies.push(...ms); for (const m of ms) state.movies.push({ tmdbId: m.tmdbId, imdbId: m.imdbId, watchedAt: m.watchedAt ?? '' }) },
    planWatchlistSync: (local, remote, snap) => {
      const l = new Set(local.map((e) => e.tmdbId)); const r = new Set(remote.map((e) => e.tmdbId)); const s = snap ? new Set(snap) : null
      return {
        pushAdds: local.filter((e) => !r.has(e.tmdbId) && (!s || !s.has(e.tmdbId))) as RemoteEntry[],
        pushRemoves: s ? remote.filter((e) => !l.has(e.tmdbId) && s.has(e.tmdbId)) : [],
        localAdds: remote.filter((e) => !l.has(e.tmdbId) && (!s || !s.has(e.tmdbId))),
        localRemoveIds: s ? local.filter((e) => !r.has(e.tmdbId) && s.has(e.tmdbId)).map((e) => e.tmdbId) : [],
        nextIds: [...new Set([...local.map((e) => e.tmdbId), ...remote.map((e) => e.tmdbId)])],
      }
    },
    readJson: <T,>(k: string) => (store.has(k) ? (store.get(k) as T) : null),
    writeJson: (k, v) => { store.set(k, JSON.parse(JSON.stringify(v))) },
    waitForStartIdle: async () => {},
    log: (m) => { state.logs.push(m) },
    now: () => T0,
    accountKey: () => '44',
    scopeId: () => state.scope,
  }
  return { host, state, store }
}

const prefs = (on: { watched?: boolean; watchlist?: boolean } = {}) => ({ isOn: (k: string) => (k === 'watched' ? on.watched ?? true : k === 'watchlist' ? on.watchlist ?? true : false), setOn: () => {} })

const ACTS = (over: Record<string, unknown> = {}) => ({
  all: '2026-11-30T11:00:00.000Z', journal_visible_until: '2026-11-30T11:59:55.000Z',
  movies: { last_tracking_watched_at: '2026-11-29T10:00:00.000Z', last_tracking_planning_at: '2026-11-29T10:00:00.000Z' },
  episodes: { last_tracking_watched_at: '2026-11-29T10:00:00.000Z' },
  ...over,
})

function baselineRoutes(extra: Record<string, Route> = {}): Record<string, Route> {
  return {
    'GET /sync/last_activities': () => ({ status: 200, data: ACTS() }),
    'GET /sync/tracking/watched/history/movies': (o) => (o.query?.page !== undefined ? { status: 400, data: { error: 'CURSOR_REQUIRED' } } : !o.query?.after
      ? { status: 200, data: [{ type: 'movie', id: 126, ids: { tmdb: 155 }, watched_at: '2026-10-01T20:00:00.000Z' }], pagination: { next: 'c2' } as never }
      : { status: 200, data: [] }),
    'GET /sync/tracking/watched/history/episodes': (o) => (o.query?.page !== undefined ? { status: 400, data: { error: 'CURSOR_REQUIRED' } } : {
      status: 200,
      data: !o.query?.after ? [
        { type: 'episode', id: 1, show_id: 900, show_ids: { tmdb: 1399 }, season_number: 1, number: 1, watched_at: '2026-10-02T20:00:00.000Z' },
        { type: 'episode', id: 2, show_id: 900, show_ids: { tmdb: 1399 }, season_number: 1, number: 2, watched_at: '2026-10-03T20:00:00.000Z' },
      ] : [],
    }),
    'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [{ type: 'movie', id: 7, ids: { tmdb: 27205 }, title: 'Inception' }], pagination: { page: 1, pageCount: 1 } }),
    'GET /sync/tracking/planning/shows': () => ({ status: 200, data: [], pagination: { page: 1, pageCount: 1 } }),
    ...Object.fromEntries(['watching', 'waiting', 'hold', 'dropped', 'watched'].map((st) => [`GET /sync/tracking/${st}/shows`, () => ({ status: 200, data: [] })])),
    'POST /sync/tracking': () => ({ status: 200, data: {} }),
    'POST /sync/tracking/remove': () => ({ status: 200, data: {} }),
    ...extra,
  }
}

const snapshotOf = (store: Map<string, unknown>) => store.get(SNAPSHOT_KEY) as WtSnapshot

describe('runWetrakrSync', () => {
  let h: ReturnType<typeof makeHost>
  beforeEach(() => { h = makeHost({ episodes: [{ tmdbId: '1399', season: 1, episode: 1 }, { tmdbId: '1399', season: 2, episode: 5, watchedAt: '2026-09-09T20:00:00.000Z' }], movies: [{ tmdbId: '603', watchedAt: '2026-08-08T20:00:00.000Z' }, { tmdbId: null, imdbId: null, watchedAt: '2026-08-08T20:00:00.000Z' }] }) })

  it('första synken: läser historiken och bevakningslistan, markerar lokalt det som saknas och skickar upp det WeTrakr saknar', async () => {
    const { api, calls } = makeApi(baselineRoutes())
    const out = await runWetrakrSync({ host: h.host, api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'test' })
    expect(out.status).toBe('done')
    expect(h.state.marked.movies).toEqual([{ tmdbId: '155', imdbId: null, watchedAt: '2026-10-01T20:00:00.000Z' }])
    expect(h.state.marked.episodes).toEqual([{ tmdbId: '1399', season: 1, episode: 2, watchedAt: '2026-10-03T20:00:00.000Z' }])
    const push = calls.find((c) => c.method === 'POST' && c.path === '/sync/tracking' && JSON.stringify(c.opts.body).includes('watched'))!
    expect(push.opts.body).toEqual({
      allow_rewatch: false,
      movies: [{ ids: { tmdb: 603 }, status: 'watched', tracked_at: '2026-08-08T20:00:00.000Z' }],
      shows: [{ ids: { tmdb: 1399 }, seasons: [{ number: 2, episodes: [{ number: 5, status: 'watched', tracked_at: '2026-09-09T20:00:00.000Z' }] }] }],
    })
    expect(h.state.watchlistMovies.map((m) => m.tmdbId)).toEqual(['27205'])
    const snap = snapshotOf(h.store)
    expect(snap.journalFrom).toBe('2026-11-30T11:59:55.000Z')
    expect(snap.showMap).toEqual({ '900': '1399' })
    expect(h.state.logs.some((l) => l.includes('utan id'))).toBe(true)
  })

  it('oförändrade stämplar: bara ETT anrop', async () => {
    const first = makeApi(baselineRoutes())
    await runWetrakrSync({ host: h.host, api: first.api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    const second = makeApi(baselineRoutes())
    const out = await runWetrakrSync({ host: h.host, api: second.api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'b' })
    expect(out).toMatchObject({ status: 'unchanged' })
    expect(second.calls.map((c) => c.path)).toEqual(['/sync/last_activities'])
  })

  async function afterBaseline(journal: Route, extra: Record<string, Route> = {}) {
    await runWetrakrSync({ host: h.host, api: makeApi(baselineRoutes()).api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    const moved = makeApi(baselineRoutes({
      'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ movies: { last_tracking_watched_at: '2026-11-30T11:30:00.000Z', last_tracking_planning_at: '2026-11-30T11:30:00.000Z' } }) }),
      'GET /sync/journal': journal,
      ...extra,
    }))
    const out = await runWetrakrSync({ host: h.host, api: moved.api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'b' })
    return { out, calls: moved.calls }
  }

  it('senare synk läser journalen: sett och bevakningslista tillämpas, avsnitt via seriens karta', async () => {
    const { out, calls } = await afterBaseline(() => ({ status: 200, data: { visible_until: '2026-11-30T11:59:58.000Z', journal: [
      { entry_id: 'j1', category: 'watched', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 1, ids: { tmdb: 680 }, watched_at: '2026-11-30T11:00:00.000Z' },
      { entry_id: 'j2', category: 'watched', status: 'added', action_at: '2026-11-30T11:21:00.000Z', type: 'episode', id: 3, ids: { tmdb: 99 }, media_id: 900, season_number: 3, number: 1, watched_at: '2026-11-30T11:05:00.000Z' },
      { entry_id: 'j3', category: 'planning', status: 'removed', action_at: '2026-11-30T11:22:00.000Z', type: 'movie', id: 7, ids: { tmdb: 27205 } },
    ] } }))
    expect(out.status).toBe('done')
    const journalCall = calls.find((c) => c.path === '/sync/journal')!
    expect(journalCall.opts.query).toMatchObject({ from_date: '2026-11-30T11:59:50.000Z', category: 'watched,planning,watching,waiting,paused,dropped', limit: 1000 })
    expect(calls.some((c) => c.path.startsWith('/sync/tracking/watched/history'))).toBe(false)
    expect(h.state.marked.movies).toContainEqual({ tmdbId: '680', imdbId: null, watchedAt: '2026-11-30T11:00:00.000Z' })
    expect(h.state.marked.episodes).toContainEqual({ tmdbId: '1399', season: 3, episode: 1, watchedAt: '2026-11-30T11:05:00.000Z' })
    expect(h.state.watchlistMovies).toEqual([])
    expect(snapshotOf(h.store).journalFrom).toBe('2026-11-30T11:22:00.000Z')
  })

  it('okänd serie i journalen slås upp en gång och sparas i kartan', async () => {
    const { calls } = await afterBaseline(() => ({ status: 200, data: { visible_until: 'x', journal: [
      { entry_id: 'j1', category: 'watched', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'episode', id: 3, ids: {}, media_id: 555, season_number: 1, number: 4, watched_at: null },
    ] } }), { 'GET /shows/555': () => ({ status: 200, data: { id: 555, ids: { tmdb: { id: 1396 } } } }) })
    expect(calls.filter((c) => c.path === '/shows/555')).toHaveLength(1)
    expect(h.state.marked.episodes).toContainEqual({ tmdbId: '1396', season: 1, episode: 4, watchedAt: null })
    expect(snapshotOf(h.store).showMap['555']).toBe('1396')
  })

  it('JOURNAL_EXPIRED ger en ny baslinje i samma synk', async () => {
    const { out, calls } = await afterBaseline(() => ({ status: 410, data: { error: 'JOURNAL_EXPIRED' } }))
    expect(out.status).toBe('done')
    expect(calls.some((c) => c.path === '/sync/tracking/watched/history/movies')).toBe(true)
  })

  it('avmarkerad titel markeras inte sedd igen av en äldre play, men av en nyare', async () => {
    await runWetrakrSync({ host: h.host, api: makeApi(baselineRoutes()).api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    h.store.set(UNMARKED_KEY, { 'm:tmdb:680': '2026-11-30T11:10:00.000Z', 'e:1399:4:1': '2026-11-30T11:10:00.000Z' })
    const moved = makeApi(baselineRoutes({
      'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ movies: { last_tracking_watched_at: '2026-11-30T11:30:00.000Z' } }) }),
      'GET /sync/journal': () => ({ status: 200, data: { visible_until: 'x', journal: [
        { entry_id: 'old', category: 'watched', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 1, ids: { tmdb: 680 }, watched_at: '2026-11-30T11:00:00.000Z' },
        { entry_id: 'new', category: 'watched', status: 'added', action_at: '2026-11-30T11:21:00.000Z', type: 'episode', id: 3, ids: {}, media_id: 900, season_number: 4, number: 1, watched_at: '2026-11-30T11:15:00.000Z' },
      ] } }),
    }))
    await runWetrakrSync({ host: h.host, api: moved.api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'b' })
    expect(h.state.marked.movies.some((m) => (m as { tmdbId: string }).tmdbId === '680')).toBe(false)
    expect(h.state.marked.episodes).toContainEqual({ tmdbId: '1399', season: 4, episode: 1, watchedAt: '2026-11-30T11:15:00.000Z' })
    const unmarked = h.store.get(UNMARKED_KEY) as Record<string, string>
    expect(unmarked['m:tmdb:680']).toBe('2026-11-30T11:10:00.000Z')
    expect(unmarked['e:1399:4:1']).toBeUndefined()
  })

  it('bevakningslistan: lokala tillägg och borttag skickas som planning; avstängd = orörd', async () => {
    const withList = makeHost({ watchlistMovies: [{ tmdbId: '550', title: 'Fight Club' }], shows: [{ tmdbId: '1396', title: 'Breaking Bad' }] })
    const { api, calls } = makeApi(baselineRoutes())
    await runWetrakrSync({ host: withList.host, api, prefs: prefs({ watched: false }), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    const adds = calls.filter((c) => c.path === '/sync/tracking').map((c) => c.opts.body)
    expect(adds).toContainEqual({ movies: [{ ids: { tmdb: 550 }, status: 'planning' }], shows: [] })
    expect(adds).toContainEqual({ movies: [], shows: [{ ids: { tmdb: 1396 }, status: 'planning' }] })

    const off = makeHost({ watchlistMovies: [{ tmdbId: '550', title: 'Fight Club' }] })
    const offApi = makeApi(baselineRoutes())
    await runWetrakrSync({ host: off.host, api: offApi.api, prefs: prefs({ watchlist: false }), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    expect(offApi.calls.some((c) => c.path.startsWith('/sync/tracking/planning'))).toBe(false)
    expect(off.state.watchlistMovies.map((m) => m.tmdbId)).toEqual(['550'])
  })

  it('401 som förnyelsen inte löser: authFailed, snapshoten orörd, fel räknas', async () => {
    const { api } = makeApi({ 'GET /sync/last_activities': () => ({ status: 401, data: {} }) })
    const out = await runWetrakrSync({ host: h.host, api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    expect(out).toMatchObject({ status: 'failed', authFailed: true })
    expect(h.store.has(SNAPSHOT_KEY)).toBe(false)
    expect(h.store.get(FAILURE_KEY)).toMatchObject({ count: 1 })
  })

  it('profilbyte mitt i synken: avbryter utan att skriva snapshot', async () => {
    const routes = baselineRoutes()
    const original = routes['GET /sync/tracking/watched/history/movies']!
    routes['GET /sync/tracking/watched/history/movies'] = (o) => { h.state.scope = 'p2'; return original(o) }
    const { api } = makeApi(routes)
    const out = await runWetrakrSync({ host: h.host, api, prefs: prefs(), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    expect(out.status).toBe('skipped')
    expect(h.store.has(SNAPSHOT_KEY)).toBe(false)
    expect(h.state.marked.movies).toEqual([])
  })

  it('stora uppladdningar delas i omgångar om högst 100 poster', async () => {
    const many = makeHost({ movies: Array.from({ length: 230 }, (_, i) => ({ tmdbId: String(1000 + i), watchedAt: '2026-01-01T00:00:00.000Z' })) })
    const { api, calls } = makeApi(baselineRoutes())
    await runWetrakrSync({ host: many.host, api, prefs: prefs({ watchlist: false }), hasAuth: () => true }, { pushWatched: true, reason: 'a' })
    const sizes = calls.filter((c) => c.path === '/sync/tracking').map((c) => (c.opts.body as { movies: unknown[] }).movies.length)
    expect(sizes).toEqual([100, 100, 30])
  })
})

describe('granskningens fynd', () => {
  let h: ReturnType<typeof makeHost>
  beforeEach(() => { h = makeHost({ movies: [{ tmdbId: '603', watchedAt: '2026-08-08T20:00:00.000Z' }] }) })
  const run = (api: WetrakrApi, on: { watched?: boolean; watchlist?: boolean } = {}, full = false) =>
    runWetrakrSync({ host: h.host, api, prefs: prefs(on), hasAuth: () => true }, { pushWatched: true, reason: 't', full })
  const moved = (extra: Record<string, Route> = {}, acts = ACTS({ movies: { last_tracking_watched_at: '2026-11-30T11:30:00.000Z', last_tracking_planning_at: '2026-11-30T11:30:00.000Z' } })) =>
    makeApi(baselineRoutes({ 'GET /sync/last_activities': () => ({ status: 200, data: acts }), ...extra }))

  it('C1: kompakta historiksidor följs med markören after, aldrig page', async () => {
    const { api, calls } = makeApi(baselineRoutes())
    expect((await run(api)).status).toBe('done')
    const hist = calls.filter((c) => c.path === '/sync/tracking/watched/history/movies')
    expect(hist.map((c) => c.opts.query?.after)).toEqual([undefined, 'c2'])
    expect(hist.every((c) => c.opts.query?.page === undefined && c.opts.query?.compact === true)).toBe(true)
  })

  it('C3: en avmarkering som görs MEDAN synken kör skrivs inte över', async () => {
    const routes = baselineRoutes()
    const orig = routes['GET /sync/tracking/planning/movies']!
    // 155 avmarkerades före sin play hos WeTrakr → motorn rensar den. Under tiden avmarkerar användaren 999.
    h.store.set(UNMARKED_KEY, { 'm:tmdb:155': '2026-09-01T00:00:00.000Z' })
    routes['GET /sync/tracking/planning/movies'] = (o) => { h.store.set(UNMARKED_KEY, { ...(h.store.get(UNMARKED_KEY) as object), 'm:tmdb:999': '2026-11-30T11:59:00.000Z' }); return orig(o) }
    await run(makeApi(routes).api)
    expect(h.store.get(UNMARKED_KEY)).toEqual({ 'm:tmdb:999': '2026-11-30T11:59:00.000Z' })
  })

  it('I4: journalen tillämpas i ordning — sista raden per titel vinner', async () => {
    h = makeHost({ watchlistMovies: [{ tmdbId: '1', title: 'A' }] })
    await run(makeApi(baselineRoutes({ 'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [{ type: 'movie', id: 1, ids: { tmdb: 1 } }] }) })).api)
    await run(moved({ 'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [{ type: 'movie', id: 1, ids: { tmdb: 1 } }] }), 'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T11:59:58.000Z', journal: [
      { entry_id: 'r1', category: 'planning', status: 'removed', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 1, ids: { tmdb: 1 } },
      { entry_id: 'a1', category: 'planning', status: 'added', action_at: '2026-11-30T11:21:00.000Z', type: 'movie', id: 1, ids: { tmdb: 1 } },
      { entry_id: 'a2', category: 'planning', status: 'added', action_at: '2026-11-30T11:22:00.000Z', type: 'movie', id: 2, ids: { tmdb: 2 } },
      { entry_id: 'r2', category: 'planning', status: 'removed', action_at: '2026-11-30T11:23:00.000Z', type: 'movie', id: 2, ids: { tmdb: 2 } },
    ] } }) }).api)
    expect(h.state.watchlistMovies.map((m) => m.tmdbId)).toEqual(['1'])
  })

  it('I5: en stämpel nyare än journalens synlighetsgräns räknas inte som sedd', async () => {
    await run(makeApi(baselineRoutes()).api)
    const acts = ACTS({ journal_visible_until: '2026-11-30T11:29:58.000Z', movies: { last_tracking_watched_at: '2026-11-30T11:30:00.000Z' } })
    const journal: Route = () => ({ status: 200, data: { visible_until: '2026-11-30T11:29:58.000Z', journal: [] } })
    await run(moved({ 'GET /sync/journal': journal }, acts).api)
    const again = moved({ 'GET /sync/journal': journal }, acts)
    expect((await run(again.api)).status).not.toBe('unchanged')
    expect(again.calls.some((c) => c.path === '/sync/journal')).toBe(true)
  })

  it('I6: ett tillfälligt fel på GET /shows/{id} avbryter utan att flytta markören', async () => {
    await run(makeApi(baselineRoutes()).api)
    const before = snapshotOf(h.store).journalFrom
    const out = await run(moved({ 'GET /shows/777': () => ({ status: 503, data: {} }), 'GET /sync/journal': () => ({ status: 200, data: { visible_until: 'x', journal: [
      { entry_id: 'e', category: 'watched', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'episode', id: 3, ids: {}, media_id: 777, season_number: 1, number: 1, watched_at: null },
    ] } }) }).api)
    expect(out.status).toBe('failed')
    expect(snapshotOf(h.store).journalFrom).toBe(before)
  })

  it('I7: en play som raderats på wetrakr.com skickas inte tillbaka vid nästa baslinje', async () => {
    await run(makeApi(baselineRoutes()).api)
    await run(moved({ 'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T11:59:58.000Z', journal: [
      { entry_id: 'x', category: 'watched', status: 'removed', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 9, ids: { tmdb: 603 } },
    ] } }) }).api)
    const daily = makeApi(baselineRoutes())
    await run(daily.api, {}, true)
    const pushed = daily.calls.filter((c) => c.path === '/sync/tracking').map((c) => JSON.stringify(c.opts.body)).join()
    expect(pushed).not.toContain('603')
  })

  it('M1: bevakningslistan av och på igen ger en ny sammanslagning utan borttagningar', async () => {
    h = makeHost({ watchlistMovies: [{ tmdbId: '1', title: 'A' }] })
    await run(makeApi(baselineRoutes({ 'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [{ type: 'movie', id: 1, ids: { tmdb: 1 } }] }) })).api)
    await run(makeApi(baselineRoutes()).api, { watchlist: false })
    h.state.watchlistMovies = []
    const back = makeApi(baselineRoutes({ 'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [{ type: 'movie', id: 1, ids: { tmdb: 1 } }] }) }))
    await run(back.api)
    expect(back.calls.some((c) => c.path === '/sync/tracking/remove')).toBe(false)
    expect(h.state.watchlistMovies.map((m) => m.tmdbId)).toEqual(['1'])
  })

  it('M2: journalen läses om med överlapp och redan tillämpade rader hoppas över', async () => {
    await run(makeApi(baselineRoutes()).api)
    const row = { entry_id: 's1', category: 'watched', status: 'added', action_at: '2026-11-30T12:10:00.000Z', type: 'movie', id: 5, ids: { tmdb: 5 }, watched_at: '2026-11-30T12:00:00.000Z' }
    await run(moved({ 'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T12:10:01.000Z', journal: [row] } }) }).api)
    expect(snapshotOf(h.store).journalFrom).toBe('2026-11-30T12:10:00.000Z')
    const marked = h.state.marked.movies.length
    const second = moved({ 'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T12:10:09.000Z', journal: [row] } }) }, ACTS({ movies: { last_tracking_watched_at: '2026-11-30T12:10:05.000Z' } }))
    await run(second.api)
    expect(second.calls.find((c) => c.path === '/sync/journal')!.opts.query?.from_date).toBe('2026-11-30T12:09:55.000Z')
    expect(h.state.marked.movies.length).toBe(marked)
  })
})

describe('slutgranskningen: följda serier (C1)', () => {
  let h: ReturnType<typeof makeHost>
  const run = (api: WetrakrApi) => runWetrakrSync({ host: h.host, api, prefs: prefs({ watched: false }), hasAuth: () => true }, { pushWatched: true, reason: 't' })
  const shows = (byStatus: Record<string, Array<{ id: number; tmdb: number }>>): Record<string, Route> => Object.fromEntries(
    ['planning', 'watching', 'waiting', 'hold', 'dropped', 'watched'].map((st) => [`GET /sync/tracking/${st}/shows`, () => ({ status: 200, data: (byStatus[st] ?? []).map((s) => ({ type: 'show', id: s.id, ids: { tmdb: s.tmdb }, title: `S${s.tmdb}` })) })]),
  )

  it('en serie som gått från Planerad till Tittar på hos WeTrakr ligger kvar lokalt och skickas inte tillbaka som Planerad', async () => {
    h = makeHost({ shows: [{ tmdbId: '95396', title: 'Severance' }] })
    await run(makeApi(baselineRoutes(shows({ planning: [{ id: 1, tmdb: 95396 }] }))).api)
    const second = makeApi(baselineRoutes(shows({ watching: [{ id: 1, tmdb: 95396 }] })))
    await runWetrakrSync({ host: h.host, api: second.api, prefs: prefs({ watched: false }), hasAuth: () => true }, { pushWatched: true, reason: 't', full: true })
    expect(h.state.shows.map((s) => s.tmdbId)).toEqual(['95396'])
    expect(second.calls.some((c) => c.path === '/sync/tracking' || c.path === '/sync/tracking/remove')).toBe(false)
  })

  it('första synken: följda serier som WeTrakr redan har i ett annat läge skickas inte som Planerad; okända gör det', async () => {
    h = makeHost({ shows: [{ tmdbId: '1', title: 'A' }, { tmdbId: '2', title: 'B' }, { tmdbId: '3', title: 'C' }] })
    const { api, calls } = makeApi(baselineRoutes(shows({ watching: [{ id: 10, tmdb: 1 }], watched: [{ id: 20, tmdb: 2 }] })))
    await run(api)
    const pushed = calls.filter((c) => c.path === '/sync/tracking').map((c) => c.opts.body)
    expect(pushed).toEqual([{ movies: [], shows: [{ ids: { tmdb: 3 }, status: 'planning' }] }])
    expect(h.state.shows.map((s) => s.tmdbId).sort()).toEqual(['1', '2', '3'])
  })

  it('journalen: Planerad borttagen + avsnitt sett behåller serien; Avbruten tar bort den', async () => {
    h = makeHost({ shows: [{ tmdbId: '95396', title: 'Severance' }, { tmdbId: '1396', title: 'BB' }] })
    await run(makeApi(baselineRoutes(shows({ planning: [{ id: 1, tmdb: 95396 }, { id: 2, tmdb: 1396 }] }))).api)
    const moved = makeApi(baselineRoutes({
      ...shows({ watching: [{ id: 1, tmdb: 95396 }] }),
      'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ shows: { last_tracking_planning_at: '2026-11-30T11:30:00.000Z', last_tracking_watching_at: '2026-11-30T11:30:00.000Z' } }) }),
      'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T11:59:58.000Z', journal: [
        { entry_id: 'p', category: 'planning', status: 'removed', action_at: '2026-11-30T11:20:00.000Z', type: 'show', id: 1, ids: { tmdb: 95396 } },
        { entry_id: 'w', category: 'watching', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'show', id: 1, ids: { tmdb: 95396 } },
        { entry_id: 'd', category: 'dropped', status: 'added', action_at: '2026-11-30T11:21:00.000Z', type: 'show', id: 2, ids: { tmdb: 1396 } },
      ] } }),
    }))
    await run(moved.api)
    expect(h.state.shows.map((s) => s.tmdbId)).toEqual(['95396'])
    expect(moved.calls.find((c) => c.path === '/sync/journal')!.opts.query?.category).toContain('dropped')
  })

  it('journalen: en film som lämnar Planerad för att den setts ligger kvar i filmlistan', async () => {
    h = makeHost({ watchlistMovies: [{ tmdbId: '155', title: 'TDK' }] })
    await run(makeApi(baselineRoutes({ 'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [{ type: 'movie', id: 126, ids: { tmdb: 155 } }] }) })).api)
    await run(makeApi(baselineRoutes({
      'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [] }),
      'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ movies: { last_tracking_planning_at: '2026-11-30T11:30:00.000Z' } }) }),
      'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T11:59:58.000Z', journal: [
        { entry_id: 'p', category: 'planning', status: 'removed', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 126, ids: { tmdb: 155 } },
        { entry_id: 'w', category: 'watched', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 126, ids: { tmdb: 155 }, watched_at: '2026-11-30T11:00:00.000Z' },
      ] } }),
    })).api)
    expect(h.state.watchlistMovies.map((m) => m.tmdbId)).toEqual(['155'])
  })

  it('M5: titlar från journalen följer med till bevakningslistan', async () => {
    h = makeHost()
    const noMovies = { 'GET /sync/tracking/planning/movies': () => ({ status: 200, data: [] }) }
    await run(makeApi(baselineRoutes({ ...shows({}), ...noMovies })).api)
    await run(makeApi(baselineRoutes({
      ...shows({}),
      ...noMovies,
      'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ movies: { last_tracking_planning_at: '2026-11-30T11:30:00.000Z' } }) }),
      'GET /sync/journal': () => ({ status: 200, data: { visible_until: '2026-11-30T11:59:58.000Z', journal: [
        { entry_id: 'a', category: 'planning', status: 'added', action_at: '2026-11-30T11:20:00.000Z', type: 'movie', id: 7, title: 'Inception', ids: { tmdb: 27205 } },
      ] } }),
    })).api)
    expect(h.state.watchlistMovies).toContainEqual(expect.objectContaining({ tmdbId: '27205', title: 'Inception' }))
  })
})

describe('rättelser efter slutgranskningen (punkt 6, 10, 11)', () => {
  let h: ReturnType<typeof makeHost>
  const run = (api: WetrakrApi, full = false) => runWetrakrSync({ host: h.host, api, prefs: prefs({ watchlist: false }), hasAuth: () => true }, { pushWatched: true, reason: 't', full })

  it('punkt 6: synken lämnar playing-stämpeln vidare (Fortsätt titta behöver inget eget anrop)', async () => {
    h = makeHost()
    const out = await run(makeApi(baselineRoutes({ 'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ movies: { last_playback_at: '2026-11-30T10:00:00.000Z' } }) }) })).api)
    expect(out).toMatchObject({ status: 'done', playingStamp: '2026-11-30T10:00:00.000Z' })
    const again = await run(makeApi(baselineRoutes({ 'GET /sync/last_activities': () => ({ status: 200, data: ACTS({ movies: { last_playback_at: '2026-11-30T10:00:00.000Z' } }) }) })).api)
    expect(again).toMatchObject({ status: 'unchanged', playingStamp: '2026-11-30T10:00:00.000Z' })
  })

  it('punkt 10: en avmarkering vars titel inte längre har någon play hos WeTrakr glöms vid baslinjen', async () => {
    h = makeHost()
    h.store.set(UNMARKED_KEY, { 'm:tmdb:777': '2026-10-01T00:00:00.000Z', 'm:tmdb:155': '2026-12-01T00:00:00.000Z' })
    await run(makeApi(baselineRoutes()).api)
    // 777 finns inte i historiken → glöms. 155 finns, med en äldre play → minns.
    expect(h.store.get(UNMARKED_KEY)).toEqual({ 'm:tmdb:155': '2026-12-01T00:00:00.000Z' })
  })

  it('punkt 11: avsnitt vars serie saknar TMDb-id i historiken slås upp en gång och skickas inte om', async () => {
    h = makeHost({ episodes: [{ tmdbId: '4087', season: 1, episode: 1 }] })
    const routes = () => baselineRoutes({
      'GET /sync/tracking/watched/history/episodes': (o) => (o.query?.after ? { status: 200, data: [] } : { status: 200, data: [
        { type: 'episode', id: 9, ids: {}, show_id: 1177840, season_number: 1, number: 1, watched_at: '2026-10-01T20:00:00.000Z' },
      ] }),
      'GET /shows/1177840': () => ({ status: 200, data: { id: 1177840, ids: { tmdb: 4087 } } }),
    })
    const first = makeApi(routes())
    await run(first.api)
    expect(first.calls.filter((c) => c.path === '/shows/1177840')).toHaveLength(1)
    expect(first.calls.some((c) => c.path === '/sync/tracking' && JSON.stringify(c.opts.body).includes('4087'))).toBe(false)
    const second = makeApi(routes())
    await run(second.api, true)
    expect(second.calls.some((c) => c.path === '/shows/1177840')).toBe(false)
  })
})
