import { describe, expect, it, vi } from 'vitest'
import { createWetrakrApi } from './api'

const CLIENT = '594820c83791dbbf0cdb157275570439'

function proxyReply(body: unknown, httpStatus = 200) {
  return new Response(JSON.stringify(body), { status: httpStatus, headers: { 'Content-Type': 'application/json' } })
}

function setup(replies: Array<() => Response | Promise<Response>>, opts: { token?: string | null; refreshed?: string | null } = {}) {
  let now = 1_000_000
  const calls: Array<{ url: string; body: Record<string, unknown> }> = []
  const fetchImpl = vi.fn(async (url: RequestInfo | URL, init?: RequestInit) => {
    calls.push({ url: String(url), body: JSON.parse(String(init?.body ?? '{}')) })
    const next = replies.shift()
    if (!next) throw new Error('no more replies')
    return next()
  }) as unknown as typeof fetch
  let token: string | null = opts.token === undefined ? 'tok-1' : opts.token
  const onUnauthorized = vi.fn(async () => {
    await new Promise((r) => setTimeout(r, 5))
    token = opts.refreshed === undefined ? 'tok-2' : opts.refreshed
    return token
  })
  const api = createWetrakrApi({ fetchImpl, clientId: CLIENT, getToken: async () => token, now: () => now, log: () => {}, onUnauthorized })
  return { api, calls, onUnauthorized, advance: (ms: number) => { now += ms }, fetchImpl }
}

describe('createWetrakrApi', () => {
  it('skickar anropet genom appens proxy med nyckel, metod, väg, query, kropp och token', async () => {
    const { api, calls } = setup([() => proxyReply({ status: 200, data: { ok: 1 }, pagination: { page: 1 } })])
    const res = await api.call('POST', '/sync/tracking', { query: { a: 1 }, body: { movies: [] } })
    expect(calls[0]!.url).toBe('/api/plugins/wetrakr/call')
    expect(calls[0]!.body).toEqual({ clientId: CLIENT, method: 'POST', path: '/sync/tracking', query: { a: 1 }, body: { movies: [] }, token: 'tok-1' })
    expect(res).toEqual({ ok: true, status: 200, data: { ok: 1 }, pagination: { page: 1 } })
  })

  it('idempotensnyckeln följer med till proxyn', async () => {
    const { api, calls } = setup([() => proxyReply({ status: 200, data: {} })])
    await api.call('POST', '/sync/tracking/remove', { body: {}, idempotencyKey: 'wt-abc12345' })
    expect(calls[0]!.body.idempotencyKey).toBe('wt-abc12345')
  })

  it('anonymous utelämnar token', async () => {
    const { api, calls } = setup([() => proxyReply({ status: 200, data: [] })])
    await api.call('GET', '/movies/126', { anonymous: true })
    expect(calls[0]!.body).not.toHaveProperty('token')
  })

  it('401 förnyar EN gång och gör om anropet med nya token', async () => {
    const { api, calls, onUnauthorized } = setup([
      () => proxyReply({ status: 401, data: { message: 'No authorized!' } }),
      () => proxyReply({ status: 200, data: { username: 'j' } }),
    ])
    const res = await api.call('GET', '/account/settings')
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(calls[1]!.body.token).toBe('tok-2')
    expect(res.ok).toBe(true)
  })

  it('andra 401:an ger fel utan ny förnyelse', async () => {
    const { api, onUnauthorized } = setup([
      () => proxyReply({ status: 401, data: {} }),
      () => proxyReply({ status: 401, data: {} }),
    ])
    const res = await api.call('GET', '/account/settings')
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(res).toMatchObject({ ok: false, status: 401 })
  })

  it('två samtidiga 401 delar EN förnyelse och görs båda om', async () => {
    const { api, calls, onUnauthorized } = setup([
      () => proxyReply({ status: 401, data: {} }),
      () => proxyReply({ status: 401, data: {} }),
      () => proxyReply({ status: 200, data: 1 }),
      () => proxyReply({ status: 200, data: 2 }),
    ])
    const [a, b] = await Promise.all([api.call('GET', '/a'), api.call('GET', '/b')])
    expect(onUnauthorized).toHaveBeenCalledTimes(1)
    expect(a.ok && b.ok).toBe(true)
    expect(calls.slice(2).map((c) => c.body.token)).toEqual(['tok-2', 'tok-2'])
  })

  it('429 pausar: retryAfter sparas och nästa anrop inom pausen går inte ut', async () => {
    const { api, fetchImpl, advance } = setup([
      () => proxyReply({ status: 429, data: {}, retryAfter: 30 }),
      () => proxyReply({ status: 200, data: 1 }),
    ])
    const first = await api.call('GET', '/sync/last_activities')
    expect(first).toMatchObject({ ok: false, status: 429, retryAfter: 30 })
    expect(api.pausedUntil()).toBe(1_000_000 + 30_000)
    const second = await api.call('GET', '/sync/last_activities')
    expect(second).toMatchObject({ ok: false, status: 429 })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    advance(30_000)
    expect((await api.call('GET', '/sync/last_activities')).ok).toBe(true)
  })

  it('appens egen kö full (HTTP 429 från proxyn) pausar likadant', async () => {
    const { api } = setup([() => proxyReply({ error: 'local queue full', retryAfter: 4 }, 429)])
    expect(await api.call('GET', '/x')).toMatchObject({ ok: false, status: 429, retryAfter: 4 })
    expect(api.pausedUntil()).toBe(1_000_000 + 4_000)
  })

  it('nätfel och proxyfel ger status 0', async () => {
    const { api } = setup([
      () => { throw new TypeError('Failed to fetch') },
      () => proxyReply({ error: 'wetrakr request failed' }, 502),
    ])
    expect(await api.call('GET', '/x')).toMatchObject({ ok: false, status: 0 })
    expect(await api.call('GET', '/x')).toMatchObject({ ok: false, status: 0 })
  })

  it('WeTrakrs felkropp följer med i data', async () => {
    const { api } = setup([() => proxyReply({ status: 404, data: { error: 'NOT_FOUND', message: 'Media not found' } })])
    expect(await api.call('POST', '/scrobble/start', { body: {} })).toMatchObject({ ok: false, status: 404, error: 'NOT_FOUND', data: { error: 'NOT_FOUND' } })
  })

  it('noPause: ett 429 (slow_down på enhetskoden) pausar inte resten av pluginet och felkoden följer med', async () => {
    const { api, fetchImpl } = setup([
      () => proxyReply({ status: 429, data: { error: 'slow_down' }, retryAfter: 60 }),
      () => proxyReply({ status: 200, data: 1 }),
    ])
    const r = await api.call('POST', '/oauth/device/token', { anonymous: true, noPause: true })
    expect(r).toMatchObject({ ok: false, status: 429, data: { error: 'slow_down' } })
    expect(api.pausedUntil()).toBe(0)
    expect((await api.call('GET', '/x')).ok).toBe(true)
    expect(fetchImpl).toHaveBeenCalledTimes(2)
  })
})
