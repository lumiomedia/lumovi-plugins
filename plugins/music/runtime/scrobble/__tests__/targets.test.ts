import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { activeTargets, isServerScrobblingOn, setServerScrobbling, _setScrobbleFetchForTest } from '../targets'
import { fakeClient, track } from '../../ui/__tests__/fake-client'

let host: Array<{ method: string; url: string; body?: unknown }> = []
const hostAnswers: Record<string, { status: number; body?: unknown }> = {}

beforeEach(() => {
  __resetScopedStorage()
  host = []
  for (const k of Object.keys(hostAnswers)) delete hostAnswers[k]
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setScrobbleFetchForTest((async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET'
    host.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
    const a = hostAnswers[`${method} ${url}`] ?? { status: 200, body: {} }
    return { ok: a.status >= 200 && a.status < 300, status: a.status, json: async () => a.body ?? {} }
  }) as unknown as typeof fetch)
})
afterEach(() => { _setClientFactoryForTest(null); _setScrobbleFetchForTest(null); vi.restoreAllMocks() })

describe('scrobble targets', () => {
  it("the user's own server is told by default: now playing, then played with the start time", async () => {
    const scrobble = vi.fn(async () => {})
    _setClientFactoryForTest(() => fakeClient({ scrobble }))
    const [server] = await activeTargets()
    expect(server!.id).toBe('server')
    await server!.nowPlaying(track('1'), 1000)
    await server!.played(track('1'), 1000)
    expect(scrobble.mock.calls).toEqual([['1', { submission: false }], ['1', { submission: true, startedAtMs: 1000 }]])
  })

  it('a song from a source that is gone is skipped quietly', async () => {
    const scrobble = vi.fn(async () => {})
    _setClientFactoryForTest(() => fakeClient({ scrobble }))
    const [server] = await activeTargets()
    await server!.played(track('1', { sourceId: 'gone' }), 1000)
    expect(scrobble).not.toHaveBeenCalled()
  })

  it('reporting to the server can be switched off', async () => {
    expect(isServerScrobblingOn()).toBe(true)
    setServerScrobbling(false)
    expect((await activeTargets()).map((t) => t.id)).not.toContain('server')
  })

  it('ListenBrainz is a target only while the host holds a token for it', async () => {
    hostAnswers['GET /api/music/listenbrainz'] = { status: 200, body: { connected: false } }
    expect((await activeTargets({ fresh: true })).map((t) => t.id)).toEqual(['server'])
    hostAnswers['GET /api/music/listenbrainz'] = { status: 200, body: { connected: true, user: 'jerry' } }
    expect((await activeTargets({ fresh: true })).map((t) => t.id)).toEqual(['server', 'listenbrainz'])
  })

  it('ListenBrainz gets the listen through the host — the plugin never holds the token', async () => {
    hostAnswers['GET /api/music/listenbrainz'] = { status: 200, body: { connected: true, user: 'jerry' } }
    const lb = (await activeTargets({ fresh: true })).find((t) => t.id === 'listenbrainz')!
    await lb.nowPlaying(track('1', { durationSec: 198 }), 1_797_000_000_000)
    await lb.played(track('1', { durationSec: 198 }), 1_797_000_000_000)
    const posts = host.filter((h) => h.method === 'POST')
    expect(posts.map((p) => p.url)).toEqual(['/api/music/listenbrainz/submit', '/api/music/listenbrainz/submit'])
    expect(posts[0]!.body).toEqual({ listen_type: 'playing_now', payload: [{ track_metadata: { artist_name: 'Lina Holm', track_name: 'Song 1', release_name: 'Kvällsljus', additional_info: { duration: 198, media_player: 'Lumovi', submission_client: 'Lumovi' } } }] })
    expect(posts[1]!.body).toEqual({ listen_type: 'single', payload: [{ listened_at: 1_797_000_000, track_metadata: { artist_name: 'Lina Holm', track_name: 'Song 1', release_name: 'Kvällsljus', additional_info: { duration: 198, media_player: 'Lumovi', submission_client: 'Lumovi' } } }] })
    expect(JSON.stringify(host)).not.toMatch(/token/i)
  })

  it('a host without the ListenBrainz routes (an older app) simply has no such target', async () => {
    hostAnswers['GET /api/music/listenbrainz'] = { status: 404, body: { error: 'route not found' } }
    expect((await activeTargets({ fresh: true })).map((t) => t.id)).toEqual(['server'])
  })

  it('a failed listen is an error for the scrobbler to swallow, not a silent success', async () => {
    hostAnswers['GET /api/music/listenbrainz'] = { status: 200, body: { connected: true } }
    hostAnswers['POST /api/music/listenbrainz/submit'] = { status: 502 }
    const lb = (await activeTargets({ fresh: true })).find((t) => t.id === 'listenbrainz')!
    await expect(lb.played(track('1'), 1000)).rejects.toThrow()
  })
})
