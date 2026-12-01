import { describe, expect, it } from 'vitest'
import type { ApiResult } from './types'
import { createStats } from './stats'

const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data, pagination: null })

function setup(replies: Record<string, ApiResult<unknown>>, auth = true) {
  const calls: string[] = []
  const store = new Map<string, unknown>()
  const state = { now: 1_000_000 }
  const stats = createStats({
    api: { async call<T>(_m: string, path: string) { calls.push(path); return (replies[path] ?? { ok: false, status: 500, error: 'x' }) as ApiResult<T> }, pausedUntil: () => 0 },
    hasAuth: () => auth,
    readJson: <T,>(k: string) => (store.get(k) as T | undefined) ?? null,
    writeJson: (k: string, v: unknown) => { if (v === null) store.delete(k); else store.set(k, v) },
    now: () => state.now,
  })
  return { stats, calls, store, state }
}

// Det RIKTIGA svaret (kontrollerat mot ett konto 2026-12-01) har bara minuter
// och timmar — inga antal, tvärt emot referensens exempel. Antalen kommer ur
// tracking-räknarna.
const all = {
  '/account/stats/watched-time': ok({ minutes: 59412, hours: 990.2, movies_minutes: 24010, movies_hours: 400, shows_minutes: 35402, shows_hours: 590 }),
  '/sync/tracking/watched/counters': ok({ all: 3470, movies: 1834, shows: 61, seasons: 240, episodes: 1636, collections: 37 }),
  '/sync/ratings/counters': ok({ all: 412 }),
  '/sync/favorites/counters': ok({ all: 38 }),
  '/account/friends': ok([{ follower: {} }, { follower: {} }]),
}

describe('siffrorna', () => {
  it('fem anrop blir en sammanfattning; antalen ur tracking-räknarna; timmar = minuter/60 avrundat', async () => {
    const { stats, calls } = setup(all)
    expect(await stats.load()).toEqual({ hours: 990, movies: 1834, episodes: 1636, shows: 61, ratings: 412, favorites: 38, friends: 2 })
    expect(calls.sort()).toEqual(Object.keys(all).sort())
  })

  it('läser inte en cache från en äldre version (där antalen kunde vara 0)', async () => {
    const { stats, store } = setup(all)
    store.set('wetrakr_list_stats', { at: 1_000_000, stats: { hours: 990, movies: 0, episodes: 0, ratings: 0, favorites: 0, friends: 0 } })
    expect((await stats.load())?.movies).toBe(1834)
  })

  it('cachas en timme under wetrakr_list_', async () => {
    const { stats, calls, store, state } = setup(all)
    await stats.load()
    state.now += 59 * 60_000
    await stats.load()
    expect(calls).toHaveLength(5)
    expect([...store.keys()]).toEqual(['wetrakr_list_stats_v2'])
    state.now += 2 * 60_000
    await stats.load()
    expect(calls).toHaveLength(10)
  })

  it('ej ansluten: null', async () => {
    expect(await setup({}, false).stats.load()).toBeNull()
  })

  it('en källa som föll ger null för sina siffror, aldrig 0 (profilmodulen visar "—")', async () => {
    const noTime = await setup({ ...all, '/account/stats/watched-time': { ok: false, status: 500, error: 'x' } }).stats.load()
    expect(noTime).toMatchObject({ hours: null, movies: 1834 })
    const noFav = await setup({ ...all, '/sync/favorites/counters': { ok: false, status: 500, error: 'x' } }).stats.load()
    expect(noFav).toMatchObject({ favorites: null, ratings: 412 })
    const noCounters = await setup({ ...all, '/sync/tracking/watched/counters': { ok: false, status: 500, error: 'x' } }).stats.load()
    expect(noCounters).toMatchObject({ movies: null, episodes: null, shows: null, hours: 990 })
  })

  it('en äldre cache fyller en siffra vars källa föll nu', async () => {
    const { stats, store, state } = setup({ ...all, '/sync/favorites/counters': { ok: false, status: 500, error: 'x' } })
    store.set('wetrakr_list_stats_v2', { at: 0, stats: { hours: 1, movies: 1, episodes: 1, shows: 1, ratings: 1, favorites: 30, friends: 1 } })
    state.now = 10 * 60 * 60_000
    expect(await stats.load()).toMatchObject({ favorites: 30, ratings: 412 })
  })

  it('force: läser om trots färsk cache (Försök igen)', async () => {
    const { stats, calls } = setup(all)
    await stats.load()
    await stats.load({ force: true })
    expect(calls).toHaveLength(10)
  })
})

import { statsLine } from './stats'

describe('sifferraden', () => {
  it('i användarens språk, med tusentalsavgränsare', () => {
    const s = { hours: 990, movies: 1834, episodes: 1636, ratings: 412, favorites: 38, friends: 2 }
    expect(statsLine(s, 'sv')).toBe('990 h tittat · 1 834 filmer · 1 636 avsnitt · 412 betyg · 38 favoriter · 2 vänner')
    expect(statsLine(s, 'en')).toBe('990 h watched · 1,834 movies · 1,636 episodes · 412 ratings · 38 favorites · 2 friends')
    expect(statsLine({ ...s, friends: 1, favorites: 1, ratings: 1, movies: 1, episodes: 1 }, 'sv')).toBe('990 h tittat · 1 film · 1 avsnitt · 1 betyg · 1 favorit · 1 vän')
  })
  it('en siffra som inte lästes hoppas över', () => {
    const s = { hours: null, movies: 3, episodes: null, ratings: 2, favorites: null, friends: null }
    expect(statsLine(s, 'sv')).toBe('3 filmer · 2 betyg')
  })
})

describe('siffrorna: granskning steg 3 (I10)', () => {
  it('ett svar efter frånkoppling skrivs inte; ett delvis fel cachas inte en timme', async () => {
    let gen = 0
    const store = new Map<string, unknown>()
    const s = createStats({
      api: { async call<T>(_m: string, path: string) { if (path === '/account/stats/watched-time') gen += 1; return (all as Record<string, ApiResult<unknown>>)[path] as ApiResult<T> }, pausedUntil: () => 0 },
      hasAuth: () => true,
      generation: () => gen,
      readJson: <T,>(k: string) => (store.get(k) as T | undefined) ?? null,
      writeJson: (k: string, v: unknown) => { store.set(k, v) },
      now: () => 1,
    })
    expect(await s.load()).toBeNull()
    expect(store.size).toBe(0)
    const partial = setup({ ...all, '/account/friends': { ok: false, status: 500, error: 'x' } })
    await partial.stats.load()
    expect(partial.store.size).toBe(0)
  })
})
