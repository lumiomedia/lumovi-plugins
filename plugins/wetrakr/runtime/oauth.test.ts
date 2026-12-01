import { describe, expect, it, vi } from 'vitest'
import { createDeviceAuth, type OauthToken } from '../../_shared/tracker-kit/device-auth'
import type { WetrakrApi } from './api'
import { createWetrakrTransport } from './oauth'

const CLIENT = '594820c83791dbbf0cdb157275570439'

function fakeApi(handler: (method: string, path: string, opts: { body?: unknown; token?: string | null; anonymous?: boolean }) => { status: number; data: unknown }) {
  const calls: Array<{ method: string; path: string; body?: unknown; anonymous?: boolean; token?: string | null }> = []
  const api: WetrakrApi = {
    pausedUntil: () => 0,
    async call(method, path, opts = {}) {
      calls.push({ method, path, body: opts.body, anonymous: opts.anonymous, token: opts.token })
      void (opts as { noPause?: boolean }).noPause
      const r = handler(method, path, opts)
      return r.status < 400
        ? { ok: true, status: r.status, data: r.data as never, pagination: null }
        : { ok: false, status: r.status, error: String((r.data as { error?: string })?.error ?? r.status), data: r.data }
    },
  }
  return { api, calls }
}

describe('createWetrakrTransport', () => {
  it('device: POST /oauth/device/code med client_id, verification_url speglas', async () => {
    const { api, calls } = fakeApi(() => ({ status: 200, data: { device_code: 'd', user_code: 'K7PX4M', verification_url: 'https://wetrakr.com/activate', expires_in: 600, interval: 5 } }))
    const t = createWetrakrTransport(api, CLIENT, () => null)
    const r = await t.device({ client_id: CLIENT, scope: '' })
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/oauth/device/code', body: { client_id: CLIENT }, anonymous: true })
    expect(r.data.verification_uri).toBe('https://wetrakr.com/activate')
  })

  it('token: device-grant pollar /oauth/device/token med code', async () => {
    const { api, calls } = fakeApi(() => ({ status: 400, data: { error: 'authorization_pending' } }))
    const r = await createWetrakrTransport(api, CLIENT, () => null).token({ grant_type: 'urn:ietf:params:oauth:grant-type:device_code', device_code: 'dc', client_id: CLIENT })
    expect(calls[0]).toMatchObject({ path: '/oauth/device/token', body: { code: 'dc', client_id: CLIENT } })
    expect(r).toEqual({ status: 400, data: { error: 'authorization_pending' } })
  })

  it('token: 404 och 409 räknas som utgången kod (annars pollas det tills tiden tar slut)', async () => {
    for (const status of [404, 409]) {
      const { api } = fakeApi(() => ({ status, data: { error: status === 404 ? 'invalid_code' : 'already_used' } }))
      const r = await createWetrakrTransport(api, CLIENT, () => null).token({ grant_type: 'x', device_code: 'dc', client_id: CLIENT })
      expect(r.data.error).toBe('expired_token')
    }
  })

  it('token: refresh går till /oauth/token/refresh och ett avvisat svar blir invalid_grant', async () => {
    const { api, calls } = fakeApi(() => ({ status: 401, data: { message: 'Invalid refresh token' } }))
    const r = await createWetrakrTransport(api, CLIENT, () => null).token({ grant_type: 'refresh_token', refresh_token: 'rt', client_id: CLIENT })
    expect(calls[0]).toMatchObject({ path: '/oauth/token/refresh', body: { refresh_token: 'rt', client_id: CLIENT } })
    expect(r.data.error).toBe('invalid_grant')
  })

  it('revoke: /oauth/logout med refresh-token i kroppen och access-token som Bearer', async () => {
    const { api, calls } = fakeApi(() => ({ status: 200, data: { revoked: true } }))
    await createWetrakrTransport(api, CLIENT, () => 'rt-9').revoke({ token: 'at-1', client_id: CLIENT })
    expect(calls[0]).toMatchObject({ method: 'POST', path: '/oauth/logout', body: { refresh_token: 'rt-9' }, token: 'at-1' })
  })
})

describe('enhetsflödet mot WeTrakr', () => {
  function flow(replies: Array<{ status: number; data: unknown }>) {
    let now = 0
    let saved: OauthToken | null = null
    const timers: Array<() => void> = []
    const { api } = fakeApi((_m, path) => (path === '/oauth/device/code'
      ? { status: 200, data: { device_code: 'd', user_code: 'K7PX4M', verification_url: 'https://wetrakr.com/activate', expires_in: 600, interval: 5 } }
      : replies.shift()!))
    const device = createDeviceAuth({
      transport: createWetrakrTransport(api, CLIENT, () => saved?.refreshToken ?? null),
      scope: '',
      fallbackVerificationUri: 'https://wetrakr.com/activate',
      readToken: () => saved,
      writeToken: (t) => { saved = t },
      now: () => now,
      schedule: (fn) => { timers.push(fn); return timers.length },
      cancel: () => {},
      clientId: CLIENT,
      log: () => {},
    })
    const tick = async () => { now += 5000; const fn = timers.shift(); fn?.(); await new Promise((r) => setTimeout(r, 0)) }
    return { device, tick, token: () => saved }
  }

  it('väntar vid pending, sparar token vid 200', async () => {
    const f = flow([{ status: 400, data: { error: 'authorization_pending' } }, { status: 200, data: { access_token: 'a', refresh_token: 'r', expires_in: 604800 } }])
    await f.device.start()
    expect(f.device.state()).toMatchObject({ phase: 'waiting', userCode: 'K7PX4M', verificationUri: 'https://wetrakr.com/activate' })
    await f.tick()
    expect(f.device.state().phase).toBe('waiting')
    await f.tick()
    expect(f.token()).toEqual({ accessToken: 'a', refreshToken: 'r', expiresAt: 10_000 + 604_800_000 })
  })

  it('418 ger nekad, 410 ger utgången', async () => {
    const denied = flow([{ status: 418, data: { error: 'access_denied' } }])
    await denied.device.start(); await denied.tick()
    expect(denied.device.state().phase).toBe('denied')
    const expired = flow([{ status: 410, data: { error: 'expired_token' } }])
    await expired.device.start(); await expired.tick()
    expect(expired.device.state().phase).toBe('expired')
  })

  it('för många koder (429 på device/code) ger fel med koden too_many_requests', async () => {
    const { api } = fakeApi(() => ({ status: 429, data: { error: 'too_many_requests', message: 'Too many device codes requested.' } }))
    const device = createDeviceAuth({
      transport: createWetrakrTransport(api, CLIENT, () => null), scope: '', readToken: () => null, writeToken: () => {},
      now: () => 0, schedule: () => 0, cancel: () => {}, clientId: CLIENT, log: vi.fn(),
    })
    await device.start()
    expect(device.state()).toMatchObject({ phase: 'error', error: 'too_many_requests' })
  })

  it('slow_down når kitet (pollningen saktar in) och OAuth-anropen pausar aldrig pluginet', async () => {
    const opts: unknown[] = []
    const { api } = fakeApi((_m, path, o) => { opts.push(o); return path === '/oauth/device/token' ? { status: 429, data: { error: 'slow_down' } } : { status: 200, data: {} } })
    const t = createWetrakrTransport(api, CLIENT, () => null)
    const r = await t.token({ grant_type: 'x', device_code: 'dc', client_id: CLIENT })
    expect(r.data.error).toBe('slow_down')
    expect(opts.every((o) => (o as { noPause?: boolean }).noPause === true)).toBe(true)
  })
  it('M2: utloggningen använder en färsk access-token (en gammal hade gett 401 och lämnat refresh-token aktiv)', async () => {
    const { api, calls } = fakeApi(() => ({ status: 200, data: {} }))
    await createWetrakrTransport(api, CLIENT, () => 'rt-9', async () => 'fresh-at').revoke({ token: 'stale-at', client_id: CLIENT })
    expect(calls[0]).toMatchObject({ path: '/oauth/logout', token: 'fresh-at', body: { refresh_token: 'rt-9' } })
  })
})
