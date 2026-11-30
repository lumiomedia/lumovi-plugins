import { describe, expect, it } from 'vitest'
import type { ApiResult } from './types'
import { createCalendarSource } from './calendar-source'
import { LIST_CACHE_PREFIX } from './list-source'

type Call = { path: string; query?: Record<string, string | number | boolean> }
const ok = (data: unknown): ApiResult<unknown> => ({ ok: true, status: 200, data, pagination: null })
const fail = (status: number): ApiResult<unknown> => ({ ok: false, status, error: `HTTP ${status}` })
const NOW = new Date(2026, 10, 30, 12).getTime()

function setup(opts: { auth?: boolean; reply?: (q: Record<string, unknown>) => ApiResult<unknown> | Promise<ApiResult<unknown>> } = {}) {
  const calls: Call[] = []
  const stores: Record<string, Map<string, unknown>> = { a: new Map(), b: new Map() }
  const state = { auth: opts.auth ?? true, scope: 'a', now: NOW, region: 'SE', generation: 0, reply: opts.reply ?? (() => ok({ days: {} })) }
  const source = createCalendarSource({
    api: {
      async call<T>(_m: string, path: string, o?: { query?: Record<string, string | number | boolean> }) {
        calls.push({ path, query: o?.query })
        return (await state.reply(o?.query ?? {})) as ApiResult<T>
      },
      pausedUntil: () => 0,
    },
    hasAuth: () => state.auth,
    region: async () => state.region,
    scope: () => state.scope,
    generation: () => state.generation,
    readJson: <T,>(k: string) => (stores[state.scope]!.get(k) as T | undefined) ?? null,
    writeJson: (k: string, v: unknown) => { if (v === null) stores[state.scope]!.delete(k); else stores[state.scope]!.set(k, v) },
    now: () => state.now,
    log: () => {},
  })
  return { source, calls, stores, state }
}

const entry = (tmdb: number, title: string, date: string, extra: Record<string, unknown> = {}) => ({
  id: tmdb * 10, type: 'movie', ids: { tmdb }, title, poster_path: `/${tmdb}.jpg`, release_date: date, release_type: 4, ...extra,
})

describe('kalenderkällan', () => {
  it('ej ansluten: inga filmer och inget anrop', async () => {
    const { source, calls } = setup({ auth: false })
    expect(await source.loadMovies('2026-12-01', '2026-12-31')).toEqual([])
    expect(calls).toEqual([])
  })

  it('bara användarens följda filmer, digital release, appens region; sedda filmer hoppas över', async () => {
    const { source, calls } = setup({
      reply: () => ok({ days: {
        '2026-12-05': [entry(1, 'Planerad', '2026-12-05', { tracking_status: 'planning' }), entry(2, 'Sedd', '2026-12-05', { tracking_status: 'watched' })],
        '2026-12-20': [entry(3, 'Utan läge', '2026-12-20')],
      } }),
    })
    const movies = await source.loadMovies('2026-12-01', '2026-12-31')
    expect(calls[0]).toEqual({ path: '/calendar/movies', query: { start: '2026-12-01', end: '2026-12-31', mode: 'following', release_type: '4', region: 'SE' } })
    expect(movies).toEqual([
      { tmdbId: '1', title: 'Planerad', posterUrl: 'https://image.tmdb.org/t/p/w342/1.jpg', releaseDate: '2026-12-05', releaseType: '4' },
      { tmdbId: '3', title: 'Utan läge', posterUrl: 'https://image.tmdb.org/t/p/w342/3.jpg', releaseDate: '2026-12-20', releaseType: '4' },
    ])
  })

  it('ett fönster längre än 31 dagar delas upp (WeTrakr tar högst 31)', async () => {
    const { source, calls } = setup()
    await source.loadMovies('2026-11-23', '2027-01-03')
    expect(calls.every((c) => String(c.query?.end) >= String(c.query?.start))).toBe(true)
    expect(calls).toHaveLength(3)
  })

  it('cachen svarar inom 15 min; äldre visas och hämtas om i bakgrunden', async () => {
    const { source, calls, state } = setup({ reply: () => ok({ days: { '2026-12-05': [entry(1, 'A', '2026-12-05')] } }) })
    await source.loadMovies('2026-12-01', '2026-12-31')
    state.now += 10 * 60_000
    await source.loadMovies('2026-12-01', '2026-12-31')
    expect(calls).toHaveLength(1)
    state.now += 10 * 60_000
    expect((await source.loadMovies('2026-12-01', '2026-12-31')).map((m) => m.title)).toEqual(['A'])
    await new Promise((r) => setTimeout(r, 0))
    expect(calls).toHaveLength(2)
  })

  it('byte av region hämtar om', async () => {
    const { source, calls, state } = setup()
    await source.loadMovies('2026-12-01', '2026-12-31')
    state.region = 'US'
    await source.loadMovies('2026-12-01', '2026-12-31')
    expect(calls.map((c) => c.query?.region)).toEqual(['SE', 'US'])
  })

  it('fel utan cache kastar (appen försöker igen om en minut); fel med cache visar cachen', async () => {
    const { source, state } = setup({ reply: () => fail(500) })
    await expect(source.loadMovies('2026-12-01', '2026-12-31')).rejects.toThrow()
    state.reply = () => ok({ days: { '2026-12-05': [entry(1, 'A', '2026-12-05')] } })
    await source.loadMovies('2026-12-01', '2026-12-31')
    state.reply = () => fail(500)
    state.now += 20 * 60_000
    expect((await source.loadMovies('2026-12-01', '2026-12-31')).map((m) => m.title)).toEqual(['A'])
  })

  it('profilbyte mitt i anropet: inget skrivs i den nya profilens cache', async () => {
    let release: ((r: ApiResult<unknown>) => void) | undefined
    const { source, stores, state } = setup({ reply: () => new Promise((r) => { release = r }) })
    const pending = source.loadMovies('2026-12-01', '2026-12-31')
    // Anropet har gått iväg; sedan byts profilen.
    while (!release) await new Promise((r) => setTimeout(r, 0))
    state.scope = 'b'
    release!(ok({ days: { '2026-12-05': [entry(1, 'A', '2026-12-05')] } }))
    expect(await pending).toEqual([])
    expect([...stores.b!.keys()]).toEqual([])
    expect([...stores.a!.keys()]).toEqual([])
  })

  it('cachen ligger under wetrakr_list_ (raderas vid frånkoppling)', async () => {
    const { source, stores } = setup()
    await source.loadMovies('2026-12-01', '2026-12-31')
    expect([...stores.a!.keys()].every((k) => k.startsWith(LIST_CACHE_PREFIX))).toBe(true)
    expect(stores.a!.size).toBeGreaterThan(0)
  })

  it('poster utan TMDb-id, titel eller giltigt datum hoppas över', async () => {
    const { source } = setup({ reply: () => ok({ days: { '2026-12-05': [{ id: 1, type: 'movie', ids: {}, title: 'X', release_date: '2026-12-05' }, entry(2, '', '2026-12-05')], 'trasig': [entry(3, 'Y', 'x')] } }) })
    expect(await source.loadMovies('2026-12-01', '2026-12-31')).toEqual([])
  })
})

describe('kalenderkällan: granskning steg 2', () => {
  it('bitarna följer kalendermånader, så samma månad delar cache (I2)', async () => {
    const { source, calls } = setup()
    await source.loadMovies('2026-11-23', '2027-01-03')
    expect(calls.map((c) => [c.query?.start, c.query?.end])).toEqual([['2026-11-01', '2026-11-30'], ['2026-12-01', '2026-12-31'], ['2027-01-01', '2027-01-31']])
    await source.loadMovies('2026-12-01', '2026-12-31')
    expect(calls).toHaveLength(3)
  })

  it('en bit som faller tar inte bort de andra (M1); alla faller → kastar', async () => {
    const { source, state } = setup({ reply: (q) => (q.start === '2026-12-01' ? fail(500) : ok({ days: { '2026-11-25': [entry(1, 'Nov', '2026-11-25')] } })) })
    expect((await source.loadMovies('2026-11-23', '2026-12-10')).map((m) => m.title)).toEqual(['Nov'])
    state.reply = () => fail(500)
    state.now += 60 * 60_000
    await expect(source.loadMovies('2027-02-01', '2027-02-10')).rejects.toThrow()
  })

  it('ett svar efter frånkoppling skrivs inte i cachen (I3)', async () => {
    let release: ((r: ApiResult<unknown>) => void) | undefined
    const { source, stores, state } = setup({ reply: () => new Promise((r) => { release = r }) })
    const pending = source.loadMovies('2026-12-01', '2026-12-31')
    while (!release) await new Promise((r) => setTimeout(r, 0))
    state.generation += 1
    release(ok({ days: { '2026-12-05': [entry(1, 'A', '2026-12-05')] } }))
    expect(await pending).toEqual([])
    expect(stores.a!.size).toBe(0)
  })
})
