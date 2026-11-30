import { describe, expect, it, vi } from 'vitest'
import type { WetrakrApi } from './api'
import { startBridge, type WtBridgeDeps } from './bridge'

type Listener<T> = (m: T) => void

function setup(opts: { status?: number[]; prefs?: Record<string, boolean> } = {}) {
  const statuses = [...(opts.status ?? [])]
  const calls: Array<{ path: string; body: unknown }> = []
  const api: WetrakrApi = {
    pausedUntil: () => 0,
    async call(_m, path, o = {}) {
      calls.push({ path, body: o.body })
      const status = statuses.shift() ?? 200
      return status >= 200 && status < 400 ? { ok: true, status, data: {} as never, pagination: null } : { ok: false, status, error: 'x' }
    },
  }
  let now = Date.parse('2026-11-30T12:00:00Z')
  const timers: Array<{ at: number; fn: () => void }> = []
  const listeners: { show?: Listener<any>; movie?: Listener<any>; episode?: Listener<any>; movieWatched?: Listener<any> } = {}
  const markUnmarked = vi.fn()
  const deps: WtBridgeDeps = {
    subscribe: {
      onShow: (l) => { listeners.show = l; return () => {} },
      onMovie: (l) => { listeners.movie = l; return () => {} },
      onEpisodeWatched: (l) => { listeners.episode = l; return () => {} },
      onMovieWatched: (l) => { listeners.movieWatched = l; return () => {} },
    },
    api,
    prefs: { isOn: (k) => opts.prefs?.[k] ?? true, setOn: () => {} },
    isUserMutation: (s) => s === 'local',
    markUnmarked,
    log: () => {},
    now: () => now,
    schedule: (fn, ms) => { timers.push({ at: now + ms, fn }); return timers.length },
    cancel: () => {},
  }
  const stop = startBridge(deps)
  const run = async (ms: number) => {
    now += ms
    for (;;) {
      const due = timers.filter((t) => t.at <= now).sort((a, b) => a.at - b.at)[0]
      if (!due) break
      timers.splice(timers.indexOf(due), 1)
      due.fn()
      await new Promise((r) => setTimeout(r, 0))
    }
  }
  return { listeners, calls, run, stop, markUnmarked }
}

describe('startBridge', () => {
  it('bara användarens egna ändringar skickas, i en 3 s-batch', async () => {
    const b = setup()
    b.listeners.episode!({ tmdbId: '1399', season: 1, episode: 2, watched: true, source: 'tracker', watchedAt: '2026-11-30T11:00:00.000Z' })
    b.listeners.episode!({ tmdbId: '1399', season: 1, episode: 3, watched: true, source: 'local', watchedAt: '2026-11-30T11:00:00.000Z' })
    await b.run(2_000)
    expect(b.calls).toEqual([])
    await b.run(1_000)
    expect(b.calls).toEqual([{ path: '/sync/tracking', body: { allow_rewatch: false, movies: [], shows: [{ ids: { tmdb: 1399 }, seasons: [{ number: 1, episodes: [{ number: 3, status: 'watched', tracked_at: '2026-11-30T11:00:00.000Z' }] }] }] } }])
  })

  it('senaste ändringen per titel vinner', async () => {
    const b = setup()
    b.listeners.movieWatched!({ action: 'add', entry: { tmdbId: '155', watchedAt: '2026-11-30T11:00:00.000Z' }, source: 'local', entries: [] })
    b.listeners.movieWatched!({ action: 'remove', entry: { tmdbId: '155', watchedAt: '2026-11-30T11:00:00.000Z' }, source: 'local', entries: [] })
    await b.run(3_000)
    expect(b.calls).toEqual([{ path: '/sync/tracking/remove', body: { movies: [{ ids: { tmdb: 155 }, status: 'watched' }], shows: [] } }])
  })

  it('avmarkerat minns till synken (så att den inte markerar sett igen)', async () => {
    const b = setup()
    b.listeners.episode!({ tmdbId: '1399', season: 2, episode: 1, watched: false, source: 'local' })
    b.listeners.movieWatched!({ action: 'remove', entry: { tmdbId: '155', imdbId: 'tt0468569', watchedAt: '' }, source: 'local', entries: [] })
    await b.run(3_000)
    expect(b.markUnmarked).toHaveBeenCalledWith('e:1399:2:1', '2026-11-30T12:00:00.000Z')
    expect(b.markUnmarked).toHaveBeenCalledWith('m:tmdb:155', '2026-11-30T12:00:00.000Z')
  })

  it('bevakningslistan: lägg till och ta bort som planning', async () => {
    const b = setup()
    b.listeners.movie!({ action: 'add', entry: { tmdbId: '27205', imdbId: null, title: 'Inception', posterUrl: null }, source: 'local' })
    b.listeners.show!({ action: 'remove', entry: { tmdbId: '1396', imdbId: null, title: 'BB', posterUrl: null }, source: 'local' })
    await b.run(3_000)
    expect(b.calls).toContainEqual({ path: '/sync/tracking', body: { movies: [{ ids: { tmdb: 27205 }, status: 'planning' }], shows: [] } })
    expect(b.calls).toContainEqual({ path: '/sync/tracking/remove', body: { movies: [], shows: [{ ids: { tmdb: 1396 }, status: 'planning' }] } })
  })

  it('avstängt val för en typ skickar inte den typen', async () => {
    const b = setup({ prefs: { watched: false, watchlist: true } })
    b.listeners.episode!({ tmdbId: '1', season: 1, episode: 1, watched: true, source: 'local' })
    b.listeners.movie!({ action: 'add', entry: { tmdbId: '2', imdbId: null, title: '', posterUrl: null }, source: 'local' })
    await b.run(3_000)
    expect(b.calls.map((c) => c.path)).toEqual(['/sync/tracking'])
    expect(JSON.stringify(b.calls[0]!.body)).toContain('planning')
  })

  it('5xx, 429 och nätfel försöks igen (högst 5 gånger); annat 4xx släpps', async () => {
    const b = setup({ status: [503, 0, 429, 500, 502, 200] })
    b.listeners.movie!({ action: 'add', entry: { tmdbId: '2', imdbId: null, title: '', posterUrl: null }, source: 'local' })
    await b.run(3_000)
    for (let i = 0; i < 10; i += 1) await b.run(30 * 60_000)
    expect(b.calls).toHaveLength(5)

    const c = setup({ status: [400] })
    c.listeners.movie!({ action: 'add', entry: { tmdbId: '2', imdbId: null, title: '', posterUrl: null }, source: 'local' })
    await c.run(3_000)
    await c.run(30 * 60_000)
    expect(c.calls).toHaveLength(1)
  })
})
