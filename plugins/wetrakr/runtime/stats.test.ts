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

const all = {
  '/account/stats/watched-time': ok({ minutes: 59412, movies_watched: 1834, episodes_watched: 1636 }),
  '/sync/ratings/counters': ok({ all: 412 }),
  '/sync/favorites/counters': ok({ all: 38 }),
  '/account/friends': ok([{ follower: {} }, { follower: {} }]),
}

describe('siffrorna', () => {
  it('fyra anrop blir en sammanfattning; timmar = minuter/60 avrundat', async () => {
    const { stats, calls } = setup(all)
    expect(await stats.load()).toEqual({ hours: 990, movies: 1834, episodes: 1636, ratings: 412, favorites: 38, friends: 2 })
    expect(calls.sort()).toEqual(Object.keys(all).sort())
  })

  it('cachas en timme under wetrakr_list_', async () => {
    const { stats, calls, store, state } = setup(all)
    await stats.load()
    state.now += 59 * 60_000
    await stats.load()
    expect(calls).toHaveLength(4)
    expect([...store.keys()]).toEqual(['wetrakr_list_stats'])
    state.now += 2 * 60_000
    await stats.load()
    expect(calls).toHaveLength(8)
  })

  it('tiden saknas eller ej ansluten: null; ett räknarfel ger 0 för den siffran', async () => {
    expect(await setup({}, false).stats.load()).toBeNull()
    expect(await setup({ ...all, '/account/stats/watched-time': { ok: false, status: 500, error: 'x' } }).stats.load()).toBeNull()
    const partial = setup({ ...all, '/sync/favorites/counters': { ok: false, status: 500, error: 'x' } })
    expect(await partial.stats.load()).toMatchObject({ favorites: 0, ratings: 412 })
  })
})
