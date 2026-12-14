import { afterEach, describe, expect, it, vi } from 'vitest'
import { removeWebdavSource, saveWebdavSource, testWebdav } from '../webdav-host'
import { _setHostFetchForTest } from '../host-credentials'

afterEach(() => _setHostFetchForTest(null))

function host(replies: Record<string, { status: number; body: unknown }>) {
  const posts: Array<{ url: string; body: Record<string, unknown> }> = []
  _setHostFetchForTest((async (url: string, init?: RequestInit) => {
    posts.push({ url, body: JSON.parse(String(init?.body ?? '{}')) })
    const r = replies[url] ?? { status: 404, body: {} }
    return { ok: r.status < 300, status: r.status, json: async () => r.body } as Response
  }) as unknown as typeof fetch)
  return posts
}

describe('WebDAV music sources at the host', () => {
  it('test sends address and login; ok passes', async () => {
    const posts = host({ '/api/webdav-library/test': { status: 200, body: { ok: true } } })
    await testWebdav({ url: 'https://nas.local/dav/Music', user: 'jerry', password: 'pw' })
    expect(posts[0].body).toEqual({ baseUrl: 'https://nas.local/dav/Music', username: 'jerry', password: 'pw' })
  })

  it('a rejected login is an auth error; a dead address is unreachable; not WebDAV is a server error', async () => {
    host({ '/api/webdav-library/test': { status: 200, body: { ok: false, error: 'auth' } } })
    await expect(testWebdav({ url: 'https://x', user: 'u', password: 'p' })).rejects.toMatchObject({ kind: 'auth' })
    host({ '/api/webdav-library/test': { status: 200, body: { ok: false, error: 'network' } } })
    await expect(testWebdav({ url: 'https://x', user: 'u', password: 'p' })).rejects.toMatchObject({ kind: 'unreachable' })
    host({ '/api/webdav-library/test': { status: 200, body: { ok: false, error: 'not_webdav' } } })
    await expect(testWebdav({ url: 'https://x', user: 'u', password: 'p' })).rejects.toMatchObject({ kind: 'server' })
  })

  it('editing without a new password tests with the stored one (by id)', async () => {
    const posts = host({ '/api/webdav-library/test': { status: 200, body: { ok: true } } })
    await testWebdav({ id: 'dav1', url: 'https://x', user: 'u', password: '' })
    expect(posts[0].body).toEqual({ id: 'dav1', baseUrl: 'https://x', username: 'u' })
  })

  it('save registers it as a MUSIC source and returns the host id', async () => {
    const posts = host({ '/api/webdav-library/sources': { status: 200, body: { source: { id: 'dav-9', name: 'NAS' } } } })
    await expect(saveWebdavSource({ name: 'NAS', url: 'https://x', user: 'u', password: 'p' })).resolves.toBe('dav-9')
    expect(posts[0].body).toEqual({ name: 'NAS', baseUrl: 'https://x', username: 'u', password: 'p', purpose: 'music' })
  })

  it('remove asks the host to forget it', async () => {
    const posts = host({ '/api/webdav-library/sources/remove': { status: 200, body: { ok: true } } })
    await removeWebdavSource('dav-9')
    expect(posts[0]).toEqual({ url: '/api/webdav-library/sources/remove', body: { id: 'dav-9' } })
  })
})
