import { describe, expect, it } from 'vitest'
import type { ApiResult } from './types'
import { createProfileData, parseFriendFeed, scoreOf } from './profile-data'
import type { WetrakrStats } from './stats'
import type { CatalogGroups, ListItem } from './list-source'

const ok = (data: unknown, itemCount?: number): ApiResult<unknown> => ({ ok: true, status: 200, data, pagination: itemCount == null ? null : { itemCount } })
const fail: ApiResult<unknown> = { ok: false, status: 500, error: 'x' }
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const NOW = Date.UTC(2026, 11, 1, 12)
const STATS: WetrakrStats = { hours: 1272, movies: 612, episodes: 2140, shows: 148, ratings: 438, favorites: 57, friends: 12 }
const GROUPS: CatalogGroups = { own: [{ listId: 'mine:1', name: 'Watchlist', itemCount: 84, owner: null }], liked: [], followed: [] }
const poster = (tmdbId: string, badge?: string): ListItem => ({ mediaType: 'movie', tmdbId, imdbId: null, title: `T${tmdbId}`, posterUrl: `/p${tmdbId}.jpg`, badge: badge ?? null })

function setup(over: {
  posterFor?: (mediaType: 'movie' | 'tv', tmdbId: string) => Promise<string | null>
  stats?: WetrakrStats | null
  replies?: Record<string, ApiResult<unknown>>
  lists?: Record<string, ListItem[]>
  failed?: string[]
  groups?: CatalogGroups | null
} = {}) {
  const calls: string[] = []
  const loads: string[] = []
  let forced = 0
  const data = createProfileData({
    hasAuth: () => true,
    now: () => NOW,
    stats: { async load(o?: { force?: boolean }) { if (o?.force) forced += 1; return over.stats === undefined ? STATS : over.stats } },
    list: {
      async loadList(id: string) { loads.push(id); return over.lists?.[id] ?? [] },
      isFailed: (id: string) => over.failed?.includes(id) ?? false,
      async catalogGroups() { return over.groups === undefined ? GROUPS : over.groups },
    },
    api: {
      async call<T>(_m: string, path: string) { calls.push(path); return (over.replies?.[path] ?? ok([])) as ApiResult<T> },
    },
    posterFor: over.posterFor,
  })
  return { data, calls, loads, forcedCount: () => forced }
}

describe('profilmodulens data', () => {
  it('kortet läser bara siffror och betyg; vyn resten', async () => {
    const { data, calls, loads } = setup()
    data.load({ full: false })
    await flush()
    expect(data.snapshot().totals).toEqual({ state: 'ok', data: STATS })
    expect(data.snapshot().friends.state).toBe('loading')
    expect(loads.sort()).toEqual(['ratings:movies', 'ratings:shows'])
    expect(calls).toEqual([])
    data.load({ full: true })
    await flush()
    expect(data.snapshot().friends.state).toBe('ok')
    expect(data.snapshot().lists).toEqual({ state: 'ok', data: GROUPS })
  })

  it('varje källa för sig: listorna föll, resten visas', async () => {
    const { data } = setup({ groups: null })
    data.load({ full: true })
    await flush()
    expect(data.snapshot().lists.state).toBe('error')
    expect(data.snapshot().totals.state).toBe('ok')
  })

  it('siffrorna där inget kunde läsas: fel, inte nollor; Försök igen läser om förbi cachen', async () => {
    const empty = { hours: null, movies: null, episodes: null, shows: null, ratings: null, favorites: null, friends: null }
    const { data, forcedCount } = setup({ stats: empty })
    data.load({ full: false })
    await flush()
    expect(data.snapshot().totals.state).toBe('error')
    await data.retryTotals()
    expect(forcedCount()).toBe(1)
  })

  it('betygen: senaste först ur båda raderna, poängen ur märkningen', async () => {
    const { data } = setup({ lists: { 'ratings:movies': [poster('1', '★ 9'), poster('2', '★ 7,5')], 'ratings:shows': [poster('3', '★ 8')] } })
    data.load({ full: false })
    await flush()
    const ratings = data.snapshot().ratings
    expect(ratings.state).toBe('ok')
    if (ratings.state !== 'ok') return
    expect(ratings.data.map((p) => [p.tmdbId, p.score])).toEqual([['1', 9], ['3', 8], ['2', 7.5]])
  })

  it('en rad vars läsning föll: fel, inte en tom lista', async () => {
    const { data } = setup({ failed: ['favorites:movies'] })
    data.load({ full: true })
    await flush()
    expect(data.snapshot().favorites.state).toBe('error')
  })

  it('lägena: antalet ur sidhuvudet, ett fel ger null för just det läget', async () => {
    const { data } = setup({ replies: {
      '/sync/tracking/planning/movies': ok([{}], 31),
      '/sync/tracking/watching/shows': fail,
    } })
    data.load({ full: true })
    await flush()
    const s = data.snapshot().statuses
    expect(s.state).toBe('ok')
    if (s.state !== 'ok') return
    expect(s.data.find((x) => x.listId === 'status:planning:movies')?.count).toBe(31)
    expect(s.data.find((x) => x.listId === 'status:watching:shows')?.count).toBeNull()
  })

  it('läser inte om inom tio minuter; reset glömmer allt (frånkoppling)', async () => {
    const { data, loads } = setup()
    data.load({ full: true })
    await flush()
    const before = loads.length
    data.load({ full: true })
    await flush()
    expect(loads.length).toBe(before)
    data.reset()
    expect(data.snapshot().totals.state).toBe('loading')
  })

  it('lyssnare hör varje källa som blir klar', async () => {
    const { data } = setup()
    let n = 0
    const off = data.subscribe(() => { n += 1 })
    data.load({ full: true })
    await flush()
    off()
    expect(n).toBeGreaterThanOrEqual(6)
  })
})

describe('vännernas flöde', () => {
  it('senaste händelsen per titel, med vän och tid', () => {
    const items = parseFriendFeed({ items: [
      { target: 'movie', type: 'watched', ids: { tmdb: 10 }, title: 'Past Lives', poster_path: '/a.jpg', user: { info: { username: 'maja', display_name: 'Maja' } }, created_at: '2026-12-01T10:00:00Z' },
      { target: 'movie', type: 'rating', ids: { tmdb: 10 }, title: 'Past Lives', user: { info: { username: 'jonas' } }, created_at: '2026-12-01T09:00:00Z' },
      { target: 'show', type: 'watching', ids: { tmdb: { id: 20 } }, title: 'Shōgun', user: { info: { username: 'jonas' } }, tracked_at: '2026-11-30T12:00:00Z' },
      { target: 'episode', ids: { tmdb: 30 }, title: 'X' },
    ] })
    expect(items).toEqual([
      { mediaType: 'movie', tmdbId: '10', title: 'Past Lives', posterUrl: 'https://image.tmdb.org/t/p/w342/a.jpg', who: 'Maja', at: Date.UTC(2026, 11, 1, 10) },
      { mediaType: 'tv', tmdbId: '20', title: 'Shōgun', posterUrl: null, who: 'jonas', at: Date.UTC(2026, 10, 30, 12) },
    ])
  })

  it('poängen ur märkningen', () => {
    expect(scoreOf('★ 9')).toBe(9)
    expect(scoreOf('★ 7,5')).toBe(7.5)
    expect(scoreOf('@anna')).toBeNull()
    expect(scoreOf(null)).toBeNull()
  })
})

describe('affischer som WeTrakr inte skickar', () => {
  it('slås upp via appen; en befintlig affisch rörs inte; ett misslyckat uppslag lämnar platshållaren', async () => {
    const asked: string[] = []
    const noPoster = (id: string): ListItem => ({ ...poster(id, '★ 8'), posterUrl: null })
    const { data } = setup({
      lists: { 'favorites:movies': [noPoster('1'), poster('2'), noPoster('3')] },
      posterFor: async (_t, id) => { asked.push(id); return id === '1' ? 'https://img/1.jpg' : null },
    })
    data.load({ full: true })
    await flush(); await flush()
    const fav = data.snapshot().favorites
    expect(fav.state).toBe('ok')
    if (fav.state !== 'ok') return
    expect(fav.data.map((p) => p.posterUrl)).toEqual(['https://img/1.jpg', '/p2.jpg', null])
    expect(asked.sort()).toEqual(['1', '3'])
  })
})
