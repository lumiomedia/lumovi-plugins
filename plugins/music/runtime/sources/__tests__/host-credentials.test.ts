import { afterEach, describe, expect, it, vi } from 'vitest'
import { copyCredentials, forgetCredentials, registerCredentials, _setHostFetchForTest } from '../host-credentials'
import { md5 } from '../md5'
import { SourceError } from '../../model'

afterEach(() => _setHostFetchForTest(null))

function host(response: { ok: boolean; status: number; json?: () => Promise<unknown> }) {
  const fetch = vi.fn(async () => response) as unknown as typeof globalThis.fetch
  _setHostFetchForTest(fetch)
  return fetch as unknown as ReturnType<typeof vi.fn>
}

describe('host credentials', () => {
  it('register sends md5(utf-8 password + salt), never the password', async () => {
    const fetch = host({ ok: true, status: 200, json: async () => ({ id: 'c1' }) })
    await registerCredentials('src-1', { url: 'http://nas.local:4533', user: 'jerry', password: 'pä&ss' }, () => 'abc')
    const [url, init] = fetch.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('/api/music/credentials')
    expect(init.method).toBe('POST')
    const body = JSON.parse(String(init.body))
    expect(body).toEqual({ id: 'src-1', url: 'http://nas.local:4533', user: 'jerry', token: md5('pä&ssabc'), salt: 'abc' })
    expect(String(init.body)).not.toContain('pä&ss"')
  })

  it('a fresh salt is drawn per registration', async () => {
    const fetch = host({ ok: true, status: 200, json: async () => ({ id: 'c1' }) })
    await registerCredentials('src-1', { url: 'http://a', user: 'u', password: 'p' })
    await registerCredentials('src-1', { url: 'http://a', user: 'u', password: 'p' })
    const salts = fetch.mock.calls.map((c) => JSON.parse(String((c[1] as RequestInit).body)).salt)
    expect(salts[0]).toMatch(/^[0-9a-f]{12}$/)
    expect(salts[0]).not.toBe(salts[1])
  })

  it('copy moves the token to another id on the same server, without a password', async () => {
    const fetch = host({ ok: true, status: 200, json: async () => ({ id: 'src-1' }) })
    await copyCredentials('d-1', 'src-1', { url: 'http://nas.local:4533', user: 'anna' })
    expect(JSON.parse(String((fetch.mock.calls[0][1] as RequestInit).body))).toEqual({ id: 'src-1', from: 'd-1', url: 'http://nas.local:4533', user: 'anna' })
  })

  it('copy of an unknown id is a login error', async () => {
    host({ ok: false, status: 404, json: async () => ({ error: 'unknown_source' }) })
    await expect(copyCredentials('gone', 'src-1', { url: 'http://a', user: 'u' })).rejects.toMatchObject({ kind: 'auth' })
  })

  it('a copy the host refuses (another server) is a login error', async () => {
    host({ ok: false, status: 403, json: async () => ({ error: 'other_server' }) })
    await expect(copyCredentials('src-1', 'd-1', { url: 'http://elsewhere', user: 'u' })).rejects.toMatchObject({ kind: 'auth' })
  })

  it('a host that refuses is a server error without details', async () => {
    host({ ok: false, status: 400, json: async () => ({ error: 'invalid_url' }) })
    const err = await registerCredentials('src-1', { url: 'http://a', user: 'u', password: 'secret' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(SourceError)
    expect((err as SourceError).kind).toBe('server')
    expect((err as SourceError).message).not.toContain('secret')
  })

  it('forget sends DELETE and never throws', async () => {
    const fetch = host({ ok: true, status: 204 })
    await forgetCredentials('c1')
    expect(fetch.mock.calls[0][0]).toBe('/api/music/credentials/c1')
    expect((fetch.mock.calls[0][1] as RequestInit).method).toBe('DELETE')
    _setHostFetchForTest(vi.fn(async () => { throw new TypeError('down') }) as unknown as typeof globalThis.fetch)
    await expect(forgetCredentials('c1')).resolves.toBeUndefined()
  })
})
