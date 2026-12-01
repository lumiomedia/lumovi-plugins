import { describe, expect, it } from 'vitest'
import type { ApiResult } from './types'
import { createTitleApi } from './title-api'

type Call = { method: string; path: string; query?: Record<string, unknown>; body?: unknown; idempotencyKey?: string }
const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data, pagination: null })
const fail = (status: number, data?: unknown): ApiResult<unknown> => ({ ok: false, status, error: `HTTP ${status}`, data })

function setup(replies: Record<string, ApiResult<unknown> | ((call: Call) => ApiResult<unknown>)> = {}, opts: { auth?: boolean } = {}) {
  const calls: Call[] = []
  const state = { scope: 'a', auth: opts.auth ?? true, key: 0 }
  const api = createTitleApi({
    api: {
      async call<T>(method: string, path: string, o: { query?: Record<string, unknown>; body?: unknown; idempotencyKey?: string } = {}) {
        const call = { method, path, query: o.query, body: o.body, idempotencyKey: o.idempotencyKey }
        calls.push(call)
        const r = replies[`${method} ${path}`]
        return (typeof r === 'function' ? r(call) : r ?? fail(404)) as ApiResult<T>
      },
      pausedUntil: () => 0,
    },
    hasAuth: () => state.auth,
    scope: () => state.scope,
    newKey: () => `k${++state.key}`,
  })
  return { api, calls, state }
}

const DETAILS = {
  id: 126, type: 'movie', title: 'The Dark Knight', ids: { tmdb: 155 },
  belongs_to_collection: { name: 'The Dark Knight Collection', id: 12 },
  interactions: { counter: { comments: 8 }, user: { rating: { rating: 9, rated_at: '2026-09-15T22:41:07.512Z' }, favorite: { value: true } } },
}

const titleReplies = {
  'GET /media/external/tmdb/155': ok({ id: 126, type: 'movie' }),
  'GET /movies/126': ok(DETAILS),
  'GET /movies/126/rating': ok({ rating: 8.9, votes: 1011, distribution: { 1: 6 } }),
  'GET /sync/lists/item/movie/126': ok([{ id: 18120, name: 'Autumn watchlist', privacy: 'friends', total_items: 12, included: true }, { id: 18121, name: 'Comfort', included: false }]),
  'GET /sync/tracking/collections/12': ok({ status: 'watching', watched_movies: 2, released_movies: 4 }),
}

describe('titelns läge', () => {
  it('id-uppslaget skickar typ (TMDb-id överlappar mellan film och serie) och cachas', async () => {
    const { api, calls } = setup({ 'GET /media/external/tmdb/1399': ok({ id: 77, type: 'show' }) })
    expect(await api.resolveWtId('1399', 'show')).toBe(77)
    expect(await api.resolveWtId('1399', 'show')).toBe(77)
    expect(calls).toEqual([{ method: 'GET', path: '/media/external/tmdb/1399', query: { type: 'show' }, body: undefined, idempotencyKey: undefined }])
  })

  it('läser betyg, favorit, gemenskap, listor och samling ur referensens exempel', async () => {
    const { api, calls } = setup(titleReplies)
    const state = await api.loadTitleState('155', 'movie')
    expect(state).toEqual({
      wtId: 126,
      community: { rating: 8.9, votes: 1011 },
      mine: { rating: 9, favorite: true },
      collectionId: 12,
      collection: { status: 'watching', watched: 2, released: 4 },
      lists: [{ id: 18120, name: 'Autumn watchlist', included: true }, { id: 18121, name: 'Comfort', included: false }],
    })
    expect(calls.find((c) => c.path === '/movies/126')?.query).toEqual({ extended: 'interactions' })
    expect(calls).toHaveLength(5)
  })

  it('serie: show/shows i vägarna och ingen samling', async () => {
    const { api, calls } = setup({
      'GET /media/external/tmdb/1396': ok({ id: 1391953, type: 'show' }),
      'GET /shows/1391953': ok({ id: 1391953, interactions: { user: {} } }),
      'GET /shows/1391953/rating': ok({ rating: 9.5, votes: 10 }),
      'GET /sync/lists/item/show/1391953': ok([]),
    })
    const state = await api.loadTitleState('1396', 'show')
    expect(state).toMatchObject({ wtId: 1391953, mine: { rating: null, favorite: false }, collectionId: null, collection: null })
    expect(calls.map((c) => c.path)).toEqual(['/media/external/tmdb/1396', '/shows/1391953', '/shows/1391953/rating', '/sync/lists/item/show/1391953'])
  })

  it('ej ansluten, okänd titel eller profilbyte: null', async () => {
    expect(await setup(titleReplies, { auth: false }).api.loadTitleState('155', 'movie')).toBeNull()
    expect(await setup({}).api.loadTitleState('155', 'movie')).toBeNull()
    const s = setup({ ...titleReplies, 'GET /movies/126': () => { s.state.scope = 'b'; return ok(DETAILS) } })
    expect(await s.api.loadTitleState('155', 'movie')).toBeNull()
  })
})

describe('skrivningar', () => {
  const saved = ok({ added: { movies: 1 }, notFound: { movies: [] }, errored: { movies: [] } })

  it('betyg sätts och tas bort med TMDb-id, en Idempotency-Key per handling', async () => {
    const { api, calls } = setup({ 'POST /sync/ratings': saved, 'POST /sync/ratings/remove': saved })
    expect(await api.setRating('155', 'movie', 8)).toEqual({ ok: true })
    expect(await api.removeRating('1396', 'show')).toEqual({ ok: true })
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/sync/ratings', body: { movies: [{ ids: { tmdb: 155 }, rating: 8 }] }, idempotencyKey: 'k1' })
    expect(calls[1]).toMatchObject({ path: '/sync/ratings/remove', body: { shows: [{ ids: { tmdb: 1396 } }] }, idempotencyKey: 'k2' })
  })

  it('en titel i errored eller notFound räknas som misslyckad', async () => {
    const { api } = setup({ 'POST /sync/ratings': ok({ added: { movies: 0 }, errored: { movies: [{ ids: { tmdb: 155 } }] } }) })
    expect((await api.setRating('155', 'movie', 8)).ok).toBe(false)
    const b = setup({ 'POST /sync/favorites': ok({ notFound: { movies: [{ ids: { tmdb: 155 } }] } }) })
    expect((await b.api.setFavorite('155', 'movie', true)).ok).toBe(false)
  })

  it('favorit på och av', async () => {
    const { api, calls } = setup({ 'POST /sync/favorites': saved, 'POST /sync/favorites/remove': saved })
    await api.setFavorite('155', 'movie', true)
    await api.setFavorite('155', 'movie', false)
    expect(calls.map((c) => c.path)).toEqual(['/sync/favorites', '/sync/favorites/remove'])
  })

  it('pausat (429) säger det', async () => {
    const { api } = setup({ 'POST /sync/favorites': fail(429) })
    expect(await api.setFavorite('155', 'movie', true)).toEqual({ ok: false, error: 'paused' })
  })

  it('listväljaren skickas som helhet', async () => {
    const { api, calls } = setup({ 'POST /sync/lists/item/movie/126': ok({ added: [], removed: [] }) })
    expect((await api.saveLists(126, 'movie', [{ id: 1, included: true }, { id: 2, included: false }])).ok).toBe(true)
    expect(calls[0]?.body).toEqual({ lists: [{ id: 1, included: true }, { id: 2, included: false }] })
  })

  it('anteckning: sparas, gratisgränsen (420) blir "limit", tas bort', async () => {
    const { api, calls } = setup({ 'POST /sync/notes': saved, 'POST /sync/notes/remove': saved })
    expect((await api.saveNote('155', 'movie', 'IMAX!', false)).ok).toBe(true)
    expect(calls[0]?.body).toEqual({ movies: [{ ids: { tmdb: 155 }, text: 'IMAX!', spoiler: false }] })
    expect((await api.removeNote('155', 'movie')).ok).toBe(true)
    const full = setup({ 'POST /sync/notes': fail(420, { error: 'PLAN_LIMIT_REACHED' }) })
    expect(await full.api.saveNote('155', 'movie', 'x', false)).toEqual({ ok: false, error: 'limit' })
  })

  it('tom anteckning skickas inte', async () => {
    const { api, calls } = setup()
    expect(await api.saveNote('155', 'movie', '   ', false)).toEqual({ ok: false, error: 'empty' })
    expect(calls).toEqual([])
  })

  it('planera samlingen: status planning, nytt läge ur svaret', async () => {
    const { api, calls } = setup({ 'POST /sync/tracking/collections/12': ok({ status: 'planning', watched_movies: 0, released_movies: 4 }) })
    expect(await api.planCollection(12)).toEqual({ ok: true, collection: { status: 'planning', watched: 0, released: 4 } })
    expect(calls[0]).toMatchObject({ body: { status: 'planning' } })
  })
})

describe('anteckningen läses på begäran', () => {
  it('söker sida för sida tills titeln hittas, och minns svaret', async () => {
    const page = (n: number) => Array.from({ length: 20 }, (_, i) => ({ id: n * 100 + i, target: 'movie', text: `n${i}`, spoiler: false, movie: { ids: { tmdb: 9000 + n * 100 + i } } }))
    const { api, calls } = setup({
      'GET /sync/notes/movies': (call) => {
        const p = Number(call.query?.page)
        if (p === 1) return ok(page(1))
        if (p === 2) return ok([{ id: 5120, target: 'movie', text: 'Watch the IMAX cut.', spoiler: true, movie: { ids: { tmdb: 155 } } }])
        return ok([])
      },
    })
    expect(await api.findNote('155', 'movie')).toEqual({ text: 'Watch the IMAX cut.', spoiler: true })
    expect(await api.findNote('155', 'movie')).toEqual({ text: 'Watch the IMAX cut.', spoiler: true })
    expect(calls.map((c) => c.query?.page)).toEqual([1, 2])
  })

  it('ingen anteckning: null efter sista sidan', async () => {
    const { api } = setup({ 'GET /sync/notes/shows': ok([]) })
    expect(await api.findNote('1396', 'show')).toBeNull()
  })
})

describe('kommentarer', () => {
  it('författare, text, spoiler och datum', async () => {
    const { api } = setup({
      'GET /movies/126/comments': ok([{ id: 80055, text: 'Great pacing.', spoiler: true, comment_added_at: '2026-07-30T18:45:37.615Z', user: { info: { username: 'reelrachel', display_name: 'Rachel' } } }]),
    })
    expect(await api.loadComments(126, 'movie')).toEqual({ enabled: true, comments: [{ id: 80055, author: 'Rachel', text: 'Great pacing.', parts: [{ text: 'Great pacing.', spoiler: false }], spoiler: true, source: 'wetrakr', url: 'https://wetrakr.com/comments/80055', at: '2026-07-30T18:45:37.615Z' }] })
  })

  it('COMMENTS_NOT_ENABLED: avsnittet av, och frågas inte igen', async () => {
    const { api, calls } = setup({ 'GET /movies/126/comments': fail(403, { error: 'COMMENTS_NOT_ENABLED' }) })
    expect(await api.loadComments(126, 'movie')).toEqual({ enabled: false, comments: [] })
    expect(await api.loadComments(126, 'movie')).toEqual({ enabled: false, comments: [] })
    expect(calls).toHaveLength(1)
  })
})

describe('anteckningar och profiler', () => {
  it('en annan profil ser aldrig förra profilens anteckning ur minnet', async () => {
    const s = setup({ 'GET /sync/notes/movies': () => ok(s.state.scope === 'a' ? [{ id: 1, text: 'A:s', spoiler: false, movie: { ids: { tmdb: 155 } } }] : []) })
    expect(await s.api.findNote('155', 'movie')).toEqual({ text: 'A:s', spoiler: false })
    s.state.scope = 'b'
    expect(await s.api.findNote('155', 'movie')).toBeNull()
  })
})

describe('granskning steg 3: titel-API', () => {
  it('inbäddade [spoiler]-delar och HTML delas upp; källan och länken följer med (I1, I2)', async () => {
    const { api } = setup({
      'GET /movies/126/comments': ok([{ id: 7, source: 'tvtime', spoiler: false, text: 'Loved it.<br>[spoiler]Bruce dies[/spoiler] <b>Wow</b>', user: { info: { username: 'anna' } } }]),
    })
    const { comments } = await api.loadComments(126, 'movie')
    expect(comments[0]).toMatchObject({
      author: 'anna', source: 'tvtime', url: 'https://wetrakr.com/comments/7', spoiler: false,
      parts: [{ text: 'Loved it.\n', spoiler: false }, { text: 'Bruce dies', spoiler: true }, { text: ' Wow', spoiler: false }],
    })
  })

  it('tillfälligt fel skiljs från "finns inte" (I8)', async () => {
    expect(await setup({ 'GET /media/external/tmdb/155': fail(404) }).api.loadTitleResult('155', 'movie')).toEqual({ ok: false, reason: 'missing' })
    expect(await setup({ 'GET /media/external/tmdb/155': fail(429) }).api.loadTitleResult('155', 'movie')).toEqual({ ok: false, reason: 'paused' })
    expect(await setup({ ...titleReplies, 'GET /movies/126': fail(500) }).api.loadTitleResult('155', 'movie')).toEqual({ ok: false, reason: 'error' })
    expect((await setup(titleReplies).api.loadTitleResult('155', 'movie')).ok).toBe(true)
  })

  it('forget() glömmer anteckningarna (nästa konto ser aldrig förra kontots) (I7)', async () => {
    let text = 'A:s hemliga'
    const s = setup({ 'GET /sync/notes/movies': () => ok([{ id: 1, text, spoiler: false, movie: { ids: { tmdb: 155 } } }]) })
    expect((await s.api.findNote('155', 'movie'))?.text).toBe('A:s hemliga')
    s.api.forget()
    text = 'B:s'
    expect((await s.api.findNote('155', 'movie'))?.text).toBe('B:s')
  })

  it('samlingen: ett delvis fel men nytt läge i svaret räknas som sparat (M2)', async () => {
    const { api } = setup({ 'POST /sync/tracking/collections/12': ok({ status: 'planning', watched_movies: 0, released_movies: 4, errored: { movies: [{ id: 1 }] } }) })
    expect(await api.planCollection(12)).toEqual({ ok: true, collection: { status: 'planning', watched: 0, released: 4 } })
  })

  it('anteckningssökningen täcker VIP-taket (1 000 anteckningar = 50 sidor) (M3)', async () => {
    const page = (p: number) => Array.from({ length: 20 }, (_, i) => ({ id: p * 100 + i, text: 'x', movie: { ids: { tmdb: 1_000_000 + p * 100 + i } } }))
    const { api, calls } = setup({ 'GET /sync/notes/movies': (c) => (Number(c.query?.page) === 50 ? ok([{ id: 1, text: 'sist', movie: { ids: { tmdb: 155 } } }]) : ok(page(Number(c.query?.page)))) })
    expect((await api.findNote('155', 'movie'))?.text).toBe('sist')
    expect(calls).toHaveLength(50)
  })

  it('id-cachen har ett tak (M11)', async () => {
    const { api, calls } = setup({})
    for (let i = 0; i < 520; i += 1) await api.resolveWtId(String(i), 'movie')
    await api.resolveWtId('0', 'movie')
    expect(calls).toHaveLength(521)
  })
})
