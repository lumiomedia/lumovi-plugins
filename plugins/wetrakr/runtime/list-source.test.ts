import { describe, expect, it } from 'vitest'
import type { ApiResult } from './types'
import { createListSource, LIST_CACHE_PREFIX } from './list-source'

type Call = { method: string; path: string; query?: Record<string, string | number | boolean> }
type Reply = ApiResult<unknown> | (() => Promise<ApiResult<unknown>>)

const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data, pagination: null })
const fail = (status: number, error = `HTTP ${status}`): ApiResult<unknown> => ({ ok: false, status, error })

// 2026-11-30 12:00 lokal tid.
const NOW = new Date(2026, 10, 30, 12, 0, 0).getTime()
const HOUR = 3_600_000

function setup(opts: { auth?: boolean; plan?: string | null; lang?: string; replies?: Record<string, Reply> } = {}) {
  const calls: Call[] = []
  const replies: Record<string, Reply> = { ...opts.replies }
  const stores: Record<string, Map<string, unknown>> = { a: new Map(), b: new Map() }
  const state = { auth: opts.auth ?? true, plan: opts.plan ?? 'free', scope: 'a', now: NOW, lang: opts.lang ?? 'sv', region: 'US', generation: 0 }
  const api = {
    async call<T>(method: string, path: string, o?: { query?: Record<string, string | number | boolean> }): Promise<ApiResult<T>> {
      calls.push({ method, path, query: o?.query })
      const reply = replies[path]
      if (!reply) return fail(404) as ApiResult<T>
      return (typeof reply === 'function' ? await reply() : reply) as ApiResult<T>
    },
    pausedUntil: () => 0,
  }
  const source = createListSource({
    api,
    hasAuth: () => state.auth,
    plan: () => state.plan,
    region: async () => state.region,
    scope: () => state.scope,
    generation: () => state.generation,
    readJson: <T,>(key: string) => (stores[state.scope]!.get(key) as T | undefined) ?? null,
    writeJson: (key: string, value: unknown) => { if (value === null) stores[state.scope]!.delete(key); else stores[state.scope]!.set(key, value) },
    now: () => state.now,
    lang: () => state.lang,
    log: () => {},
  })
  return { source, calls, replies, stores, state }
}

const movie = (id: number, tmdb: number, title: string, extra: Record<string, unknown> = {}) => ({
  id, type: 'movie', title, poster_path: `/p${tmdb}.jpg`, ids: { tmdb, imdb: `tt${tmdb}` }, ...extra,
})
const show = (id: number, tmdb: number, title: string, extra: Record<string, unknown> = {}) => ({
  id, type: 'show', title, poster_path: `/s${tmdb}.jpg`, ids: { tmdb: { id: tmdb }, imdb: null }, ...extra,
})

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('listkällan utan anslutning', () => {
  it('väljaren har bara "Anslut WeTrakr", raderna är tomma och inget anrop görs', async () => {
    const { source, calls } = setup({ auth: false })
    const lists = await source.listLists()
    expect(lists).toHaveLength(1)
    expect(lists[0]).toMatchObject({ id: 'connect', name: 'Anslut WeTrakr' })
    expect(await source.loadList('discover:trending:movie')).toEqual([])
    expect(await source.loadList('status:planning:movies')).toEqual([])
    expect(source.describeList('status:planning:movies')?.description).toBe('Anslut WeTrakr för att visa raden')
    expect(await source.resolveListRef('https://wetrakr.com/lists/17599')).toBeNull()
    expect(calls).toEqual([])
  })
})

describe('väljaren', () => {
  const lists = {
    '/sync/lists': ok([{ id: 18120, name: 'Höstlistan', items_count: 12, locked: false }, { id: 18121, name: 'Låst', locked: true }]),
    '/sync/lists/liked': ok([{ id: 17599, name: '1001 Greatest', owner_username: 'walter', items_count: 1001 }]),
    '/sync/lists/followed': ok([{ id: 555, name: 'Följd', owner_username: 'anna', locked: false }, { id: 556, name: 'Följd låst', locked: true, locked_reason: 'followed' }]),
    '/lists/trending': ok([{ id: 777, name: 'Trendlista', owner: { info: { username: 'bo' } }, items_count: 40 }]),
  }

  it('gratiskonto: egna, gillade, lägen, Nästa avsnitt, upptäck, kommande, populära listor — inga följda (VIP)', async () => {
    const { source, calls } = setup({ plan: 'free', replies: lists })
    const out = await source.listLists()
    const ids = out.map((l) => l.id)
    expect(ids).toEqual(expect.arrayContaining([
      'mine:18120', 'list:17599',
      'status:planning:movies', 'status:planning:shows', 'status:watching:shows', 'status:waiting:shows', 'status:hold:shows', 'status:watched:movies', 'status:watched:shows',
      'next',
      'discover:trending:movie', 'discover:trending:show', 'discover:popular:movie', 'discover:toprated:show', 'discover:watched:movie',
      'discover:planning:show', 'discover:last:movie', 'discover:recommended:movie', 'discover:recommended:show',
      'upcoming',
      'list:777',
    ]))
    expect(ids).not.toContain('mine:18121')
    expect(ids).not.toContain('list:555')
    expect(calls.map((c) => c.path)).not.toContain('/sync/lists/followed')
    expect(out.find((l) => l.id === 'status:planning:movies')).toMatchObject({ name: 'Planerade filmer', description: 'WeTrakr', group: { id: 'status' } })
    expect(out.find((l) => l.id === 'list:17599')).toMatchObject({ name: '1001 Greatest', description: 'WeTrakr · walter', group: { id: 'mine' } })
    expect(out.find((l) => l.id === 'list:777')).toMatchObject({ name: 'Trendlista', group: { id: 'popular-lists' } })
    for (const l of out) expect(l.description).toMatch(/WeTrakr/)
  })

  it('VIP: följda listor syns, låsta hoppas över', async () => {
    const { source } = setup({ plan: 'vip', replies: lists })
    const ids = (await source.listLists()).map((l) => l.id)
    expect(ids).toContain('list:555')
    expect(ids).not.toContain('list:556')
  })

  it('okänd plan räknas som gratis (VIP-gruppen visas inte på chans)', async () => {
    const { source, calls } = setup({ plan: null, replies: lists })
    await source.listLists()
    expect(calls.map((c) => c.path)).not.toContain('/sync/lists/followed')
  })

  it('ett fel i en kontolista tar inte bort resten av väljaren', async () => {
    const { source } = setup({ replies: { ...lists, '/sync/lists': fail(500) } })
    const ids = (await source.listLists()).map((l) => l.id)
    expect(ids).toContain('discover:trending:movie')
    expect(ids).toContain('list:17599')
  })

  it('describeList läser listans namn ur cachen efter väljaren', async () => {
    const { source } = setup({ replies: lists })
    expect(source.describeList('list:17599')).toMatchObject({ name: 'WeTrakr-lista' })
    await source.listLists()
    expect(source.describeList('list:17599')).toMatchObject({ name: '1001 Greatest' })
    expect(source.describeList('discover:popular:show')).toMatchObject({ name: 'Populära serier' })
    expect(source.describeList('bogus')).toBeNull()
  })
})

describe('raderna', () => {
  it('Topplista: rätt anrop, TMDb-id, affisch och betyg som märkning', async () => {
    const { source, calls } = setup({
      replies: { '/discover/toprated': ok([movie(240, 238, 'The Godfather', { rating: 9.2 }), { id: 1, type: 'movie', title: 'Utan id', ids: {} }]) },
    })
    const items = await source.loadList('discover:toprated:movie')
    expect(calls[0]).toMatchObject({ method: 'GET', path: '/discover/toprated', query: { filter_type: 'movie', limit: 100 } })
    expect(items).toEqual([{
      mediaType: 'movie', tmdbId: '238', imdbId: 'tt238', title: 'The Godfather',
      posterUrl: 'https://image.tmdb.org/t/p/w342/p238.jpg', badge: '★ 9,2',
    }])
  })

  it('serier får mediaType tv och nästlade id läses', async () => {
    const { source } = setup({ replies: { '/discover/trending': ok([show(1457748, 116135, 'Hacks')]) } })
    const items = await source.loadList('discover:trending:show')
    expect(items[0]).toMatchObject({ mediaType: 'tv', tmdbId: '116135', title: 'Hacks', badge: null })
  })

  it('Nästa avsnitt: avsnittsmål och "S2 E3", serier utan nästa avsnitt hoppas över', async () => {
    const { source, calls } = setup({
      replies: {
        '/sync/tracking/watching/shows': ok([
          show(1, 95396, 'Severance', { next_watching_episode: { id: 9, type: 'episode', season_number: 2, number: 3 } }),
          show(2, 1399, 'Klar', { next_watching_episode: null }),
        ]),
      },
    })
    const items = await source.loadList('next')
    expect(calls[0]?.query).toMatchObject({ extended: 'episode_level_1', limit: 100, sort_by: 'my_last_watched' })
    expect(items).toEqual([expect.objectContaining({ mediaType: 'tv', tmdbId: '95396', badge: 'S2 E3', episode: { season: 2, number: 3 } })])
  })

  it('Mina lägen: senast tillagda först, Sedda efter senast sett', async () => {
    const { source, calls } = setup({ replies: { '/sync/tracking/planning/shows': ok([]), '/sync/tracking/watched/movies': ok([]) } })
    await source.loadList('status:planning:shows')
    await source.loadList('status:watched:movies')
    expect(calls[0]).toMatchObject({ path: '/sync/tracking/planning/shows', query: { sort_by: 'added', limit: 100 } })
    expect(calls[1]).toMatchObject({ path: '/sync/tracking/watched/movies', query: { sort_by: 'my_last_watched', limit: 100 } })
  })

  it('Kommande: digitala releaser 30 dagar framåt i appens region, datum som märkning, utan affisch hoppas över', async () => {
    const { source, calls } = setup({
      replies: {
        '/calendar/movies': ok({
          days: {
            '2026-12-12': [
              { id: 1, type: 'movie', ids: { tmdb: 11 }, title: 'B-film', poster_path: '/b.jpg', release_date: '2026-12-12', release_type: 4 },
              { id: 2, type: 'movie', ids: { tmdb: 12 }, title: 'Ingen affisch', poster_path: null, release_date: '2026-12-12', release_type: 4 },
            ],
            '2026-12-02': [{ id: 3, type: 'movie', ids: { tmdb: 13 }, title: 'Först', poster_path: '/a.jpg', release_date: '2026-12-02', release_type: 4 }],
          },
          total: 3,
        }),
      },
    })
    const items = await source.loadList('upcoming')
    expect(calls[0]).toMatchObject({
      path: '/calendar/movies',
      query: { start: '2026-11-30', end: '2026-12-30', mode: 'discover', release_type: '4', region: 'US' },
    })
    expect(items.map((i) => [i.title, i.badge])).toEqual([['Först', 'ons 2 dec'], ['B-film', 'lör 12 dec']])
  })

  it('Kommande: högst fyra filmer per dag, så raden inte blir en enda dag', async () => {
    const day = Array.from({ length: 8 }, (_, i) => ({ id: i, type: 'movie', ids: { tmdb: 100 + i }, title: `F${i}`, poster_path: '/x.jpg', release_date: '2026-12-01', release_type: 4 }))
    const { source } = setup({ replies: { '/calendar/movies': ok({ days: { '2026-12-01': day, '2026-12-03': [{ ...day[0], ids: { tmdb: 999 }, title: 'Sen', release_date: '2026-12-03' }] } }) } })
    const items = await source.loadList('upcoming')
    expect(items.map((i) => i.title)).toEqual(['F0', 'F1', 'F2', 'F3', 'Sen'])
  })

  it('Kommande: byte av region hämtar om i stället för att visa förra landets datum', async () => {
    const { source, calls, state } = setup({ replies: { '/calendar/movies': ok({ days: {} }) } })
    await source.loadList('upcoming')
    state.region = 'SE'
    await source.loadList('upcoming')
    expect(calls.map((c) => c.query?.region)).toEqual(['US', 'SE'])
  })

  it('märkningens datum följer språket', async () => {
    const { source } = setup({ lang: 'en', replies: { '/calendar/movies': ok({ days: { '2026-12-12': [{ id: 1, type: 'movie', ids: { tmdb: 11 }, title: 'X', poster_path: '/x.jpg', release_date: '2026-12-12' }] } }) } })
    expect((await source.loadList('upcoming'))[0]?.badge).toBe('Sat 12 Dec')
  })

  it('egen lista läses ur kontot, andras ur den publika listan (bara filmer och serier)', async () => {
    const { source, calls } = setup({
      replies: {
        '/sync/lists/18120/items': ok([movie(1, 10, 'Egen')]),
        '/lists/17599/items/all': ok([movie(2, 20, 'Film'), show(3, 30, 'Serie'), { id: 4, type: 'person', name: 'Någon', ids: { tmdb: 40 } }, { id: 5, type: 'episode', ids: { tmdb: 50 }, show: { ids: { tmdb: 30 } } }]),
      },
    })
    expect((await source.loadList('mine:18120')).map((i) => i.title)).toEqual(['Egen'])
    expect((await source.loadList('list:17599')).map((i) => i.title)).toEqual(['Film', 'Serie'])
    expect(calls.map((c) => [c.path, c.query?.limit])).toEqual([['/sync/lists/18120/items', 100], ['/lists/17599/items/all', 100]])
  })

  it('okänt id: tom rad utan anrop', async () => {
    const { source, calls } = setup()
    expect(await source.loadList('discover:trending:person')).toEqual([])
    expect(await source.loadList('mine:abc')).toEqual([])
    expect(calls).toEqual([])
  })
})

describe('fel och cache', () => {
  it('426 (VIP krävs) ger en tom rad som cachas — ingen loop', async () => {
    const { source, calls } = setup({ replies: { '/discover/recommended': fail(426, 'VIP_REQUIRED') } })
    expect(await source.loadList('discover:recommended:movie')).toEqual([])
    expect(await source.loadList('discover:recommended:movie')).toEqual([])
    expect(calls).toHaveLength(1)
  })

  it('nätfel cachas inte, och en äldre cache visas hellre än en tom rad', async () => {
    const { source, calls, replies, state } = setup({ replies: { '/discover/popular': ok([movie(1, 10, 'Gammal')]) } })
    expect((await source.loadList('discover:popular:movie')).map((i) => i.title)).toEqual(['Gammal'])
    replies['/discover/popular'] = fail(0, 'nät')
    state.now += 7 * HOUR
    expect((await source.loadList('discover:popular:movie')).map((i) => i.title)).toEqual(['Gammal'])
    await flush()
    expect(calls).toHaveLength(2)
  })

  it('katalogen lever 6 h, egna listor 15 min; gammal cache visas direkt och hämtas om i bakgrunden', async () => {
    const { source, calls, replies, state } = setup({ replies: { '/discover/popular': ok([movie(1, 10, 'A')]), '/sync/tracking/watching/shows': ok([show(1, 20, 'S')]) } })
    await source.loadList('discover:popular:movie')
    await source.loadList('status:watching:shows')
    state.now += 20 * 60_000
    await source.loadList('discover:popular:movie')
    expect(calls).toHaveLength(2)
    replies['/sync/tracking/watching/shows'] = ok([show(1, 21, 'Ny')])
    expect((await source.loadList('status:watching:shows')).map((i) => i.title)).toEqual(['S'])
    await flush()
    expect(calls).toHaveLength(3)
    expect((await source.loadList('status:watching:shows')).map((i) => i.title)).toEqual(['Ny'])
  })

  it('en tom cache och ett anrop som pågår: två rader delar samma anrop', async () => {
    let release!: (r: ApiResult<unknown>) => void
    const { source, calls } = setup({ replies: { '/discover/last': () => new Promise((r) => { release = r }) } })
    const a = source.loadList('discover:last:movie')
    const b = source.loadList('discover:last:movie')
    release(ok([movie(1, 10, 'X')]))
    expect((await a).length).toBe(1)
    expect((await b).length).toBe(1)
    expect(calls).toHaveLength(1)
  })

  it('profilbyte mitt i ett anrop: svaret skrivs inte i den nya profilens cache', async () => {
    let release!: (r: ApiResult<unknown>) => void
    const { source, stores, state, calls, replies } = setup({ replies: { '/sync/tracking/planning/movies': () => new Promise((r) => { release = r }) } })
    const pending = source.loadList('status:planning:movies')
    state.scope = 'b'
    release(ok([movie(1, 10, 'Förra profilens')]))
    expect(await pending).toEqual([])
    expect([...stores.b!.keys()].filter((k) => k.startsWith(LIST_CACHE_PREFIX))).toEqual([])
    // Den nya profilen hämtar sin egen lista.
    replies['/sync/tracking/planning/movies'] = ok([movie(2, 20, 'Min')])
    expect((await source.loadList('status:planning:movies')).map((i) => i.title)).toEqual(['Min'])
    expect(calls).toHaveLength(2)
  })

  it('cachenycklarna har prefixet wetrakr_list_ (frånkopplingen raderar dem)', async () => {
    const { source, stores } = setup({ replies: { '/discover/popular': ok([]) } })
    await source.loadList('discover:popular:show')
    expect(LIST_CACHE_PREFIX).toBe('wetrakr_list_')
    expect([...stores.a!.keys()].every((k) => k.startsWith('wetrakr_list_'))).toBe(true)
  })
})

describe('inklistrad länk', () => {
  it('wetrakr.com/lists/<id> och wetrakr.com/<user>/lists/<id>-slug blir en rad', async () => {
    const { source, calls } = setup({ replies: { '/lists/17599': ok({ id: 17599, name: '1001 Greatest', owner: { info: { username: 'walter' } } }) } })
    expect(await source.resolveListRef('https://wetrakr.com/lists/17599')).toMatchObject({ id: 'list:17599', name: '1001 Greatest' })
    expect(await source.resolveListRef('wetrakr.com/walter/lists/17599-1001-greatest')).toMatchObject({ id: 'list:17599' })
    expect(calls.every((c) => c.path === '/lists/17599')).toBe(true)
    expect(source.describeList('list:17599')).toMatchObject({ name: '1001 Greatest' })
  })

  it('annat än en WeTrakr-lista, eller en lista som inte går att läsa, ger null', async () => {
    const { source } = setup({ replies: { '/lists/404': fail(404) } })
    expect(await source.resolveListRef('https://mdblist.com/lists/x/y')).toBeNull()
    expect(await source.resolveListRef('https://wetrakr.com/lists/404')).toBeNull()
  })
})

describe('steg 3: socialt och bibliotek', () => {
  const who = (username: string) => ({ id: 1, info: { username, display_name: username.toUpperCase() } })

  it('Vänners aktivitet: rätt typer, nyaste händelsen per titel, märkning med vännen', async () => {
    const { source, calls } = setup({
      replies: {
        '/account/friends/feed': ok({
          items: [
            { type: 'rating', at: '2026-11-30T20:00:00Z', user: who('anna'), title: 'The Dark Knight', target: 'movie', ids: { tmdb: 155 }, poster_path: '/dk.jpg', rating: 9 },
            { type: 'watched', at: '2026-11-30T19:00:00Z', user: who('bo'), title: 'The Dark Knight', target: 'movie', ids: { tmdb: 155 }, poster_path: '/dk.jpg' },
            { type: 'watched', at: '2026-11-30T18:00:00Z', user: who('verylongusername'), title: 'Breaking Bad', subtitle: 'S1·E1', target: 'show', ids: { tmdb: 1396 }, poster_path: '/bb.jpg' },
            { type: 'list', at: '2026-11-30T17:00:00Z', user: who('bo'), title: 'Lista', list_id: 3 },
          ],
          total: 4,
        }),
      },
    })
    const items = await source.loadList('friends-feed')
    expect(calls[0]).toMatchObject({ path: '/account/friends/feed', query: { types_in: 'watched,watching,rating,favorite', limit: 60 } })
    expect(items).toEqual([
      { mediaType: 'movie', tmdbId: '155', imdbId: null, title: 'The Dark Knight', posterUrl: 'https://image.tmdb.org/t/p/w342/dk.jpg', badge: '★ 9 @anna' },
      { mediaType: 'tv', tmdbId: '1396', imdbId: null, title: 'Breaking Bad', posterUrl: 'https://image.tmdb.org/t/p/w342/bb.jpg', badge: '@verylongusern' },
    ])
  })

  it('favoriter, betyg (★ ditt betyg) och bibliotek', async () => {
    const { source, calls } = setup({
      replies: {
        '/sync/favorites/movies': ok([movie(1, 105, 'Back to the Future')]),
        '/sync/ratings/shows': ok([show(2, 1396, 'Breaking Bad', { interactions: { user: { rating: { rating: 10 } } } })]),
        '/sync/library/movies': ok([movie(3, 155, 'The Dark Knight', { library: { copies: [] } })]),
      },
    })
    expect((await source.loadList('favorites:movies')).map((i) => [i.title, i.badge])).toEqual([['Back to the Future', null]])
    expect((await source.loadList('ratings:shows')).map((i) => [i.title, i.badge])).toEqual([['Breaking Bad', '★ 10']])
    expect((await source.loadList('library:movies')).map((i) => i.title)).toEqual(['The Dark Knight'])
    expect(calls.map((c) => [c.path, c.query?.limit])).toEqual([['/sync/favorites/movies', 100], ['/sync/ratings/shows', 100], ['/sync/library/movies', 100]])
  })

  it('väljaren har Vänner och Mitt bibliotek, favoriter och betyg under Mina listor', async () => {
    const { source } = setup({ replies: {} })
    const out = await source.listLists()
    const byId = Object.fromEntries(out.map((l) => [l.id, l]))
    expect(byId['friends-feed']).toMatchObject({ name: 'Vänners aktivitet', group: { id: 'friends' } })
    expect(byId['library:shows']).toMatchObject({ name: 'Bibliotek: serier', group: { id: 'library' } })
    expect(byId['favorites:movies']).toMatchObject({ name: 'Favoriter: filmer', group: { id: 'mine' } })
    expect(byId['ratings:movies']).toMatchObject({ name: 'Mina betyg: filmer', group: { id: 'mine' } })
  })

  it('forgetLists glömmer raderna så nästa visning läser om', async () => {
    const { source, calls, replies } = setup({ replies: { '/sync/favorites/movies': ok([movie(1, 105, 'A')]) } })
    await source.loadList('favorites:movies')
    replies['/sync/favorites/movies'] = ok([movie(1, 105, 'A'), movie(2, 106, 'B')])
    source.forgetLists(['favorites:', 'ratings:'])
    expect((await source.loadList('favorites:movies')).map((i) => i.title)).toEqual(['A', 'B'])
    expect(calls).toHaveLength(2)
  })
})

describe('listkällan: granskning steg 2', () => {
  it('egen eller gillad lista utan namn i cachen (annan enhet, efter frånkoppling) får ett namn och anslutningshintet (M2)', () => {
    const connected = setup()
    expect(connected.source.describeList('mine:18120')).toMatchObject({ name: 'WeTrakr-lista', group: { id: 'mine' } })
    const off = setup({ auth: false })
    expect(off.source.describeList('list:17599')).toMatchObject({ name: 'WeTrakr-lista', description: 'Anslut WeTrakr för att visa raden' })
  })

  it('Kommande: en permanent vägran cachas med regionen, så den inte frågas vid varje visning (M3)', async () => {
    const { source, calls } = setup({ replies: { '/calendar/movies': fail(403) } })
    await source.loadList('upcoming')
    await source.loadList('upcoming')
    expect(calls).toHaveLength(1)
  })

  it('ett tillfälligt fel syns i underrubriken tills raden lästs (M4)', async () => {
    const { source, replies } = setup({ replies: { '/discover/popular': fail(0, 'nät') } })
    expect(await source.loadList('discover:popular:movie')).toEqual([])
    expect(source.describeList('discover:popular:movie')?.description).toBe('WeTrakr · Kunde inte läsas just nu')
    replies['/discover/popular'] = ok([movie(1, 10, 'A')])
    await source.loadList('discover:popular:movie')
    expect(source.describeList('discover:popular:movie')?.description).toBe('WeTrakr')
  })

  it('väljaren väntar inte på en hängande kontolista (M5)', async () => {
    const { source } = setup({ replies: { '/sync/lists': () => new Promise(() => {}), '/sync/lists/liked': () => new Promise(() => {}), '/lists/trending': () => new Promise(() => {}) } })
    const started = Date.now()
    const out = await source.listLists()
    expect(Date.now() - started).toBeLessThan(7_000)
    expect(out.map((l) => l.id)).toContain('discover:trending:movie')
  }, 10_000)

  it('ett svar efter frånkoppling skrivs inte (I3)', async () => {
    let release: ((r: ApiResult<unknown>) => void) | undefined
    const { source, stores, state } = setup({ replies: { '/sync/tracking/planning/movies': () => new Promise((r) => { release = r }) } })
    const pending = source.loadList('status:planning:movies')
    while (!release) await new Promise((r) => setTimeout(r, 0))
    state.generation += 1
    release(ok([movie(1, 10, 'Gammalt konto')]))
    expect(await pending).toEqual([])
    expect([...stores.a!.keys()].filter((k) => k.startsWith('wetrakr_list_items'))).toEqual([])
  })

  it('namncachen har ett tak (M7)', async () => {
    const many = Array.from({ length: 260 }, (_, i) => ({ id: 1000 + i, name: `L${i}` }))
    const { source, stores } = setup({ replies: { '/sync/lists': ok(many) } })
    await source.listLists()
    expect(Object.keys(stores.a!.get('wetrakr_list_meta') as object).length).toBeLessThanOrEqual(200)
  })
})

describe('listkällan: granskning steg 3 (M1)', () => {
  it('ett svar som startade före forgetLists skriver inte tillbaka det gamla', async () => {
    let release: ((r: ApiResult<unknown>) => void) | undefined
    const { source, stores, replies } = setup({ replies: { '/sync/favorites/movies': () => new Promise((r) => { release = r }) } })
    const pending = source.loadList('favorites:movies')
    while (!release) await new Promise((r) => setTimeout(r, 0))
    source.forgetLists(['favorites:'])
    release(ok([movie(1, 10, 'Gammal')]))
    await pending
    expect(stores.a!.has('wetrakr_list_items_favorites:movies')).toBe(false)
    replies['/sync/favorites/movies'] = ok([movie(2, 20, 'Ny')])
    expect((await source.loadList('favorites:movies')).map((i) => i.title)).toEqual(['Ny'])
  })
})

describe('profilmodulens listor (catalogGroups)', () => {
  const lists = {
    '/sync/lists': ok([{ id: 18120, name: 'Höstlistan', items_count: 12, locked: false }, { id: 18121, name: 'Låst', locked: true }]),
    '/sync/lists/liked': ok([{ id: 17599, name: '1001 Greatest', owner_username: 'walter', items_count: 1001 }]),
    '/sync/lists/followed': ok([{ id: 555, name: 'Följd', owner_username: 'anna', locked: false }]),
    '/lists/trending': ok([]),
  }

  it('egna, gillade och följda var för sig, med radernas id; låsta hoppas över', async () => {
    const { source } = setup({ plan: 'vip', replies: lists })
    const groups = await source.catalogGroups()
    expect(groups).toEqual({
      own: [{ listId: 'mine:18120', name: 'Höstlistan', itemCount: 12, owner: null }],
      liked: [{ listId: 'list:17599', name: '1001 Greatest', itemCount: 1001, owner: 'walter' }],
      followed: [{ listId: 'list:555', name: 'Följd', itemCount: null, owner: 'anna' }],
    })
    // Namnet finns sedan för hemraden, utan att väljaren öppnats.
    expect(source.describeList('mine:18120')?.name).toBe('Höstlistan')
  })

  it('gratiskonto: inga följda; ej ansluten: null', async () => {
    expect((await setup({ replies: lists }).source.catalogGroups())?.followed).toEqual([])
    expect(await setup({ auth: false, replies: lists }).source.catalogGroups()).toBeNull()
  })

  it('isFailed: en rad vars läsning föll', async () => {
    const { source } = setup({ replies: { '/sync/favorites/movies': fail(500) } })
    await source.loadList('favorites:movies')
    await flush()
    expect(source.isFailed('favorites:movies')).toBe(true)
    expect(source.isFailed('favorites:shows')).toBe(false)
  })
})
