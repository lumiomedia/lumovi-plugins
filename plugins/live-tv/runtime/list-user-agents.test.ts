import { describe, expect, it } from 'vitest'
import { userAgentPayload, userAgentForChannelUrl } from './list-user-agents'
import type { LiveTvList } from './live-tv-data'

const base = { createdAt: '', urlTvg: null, epgUrls: [] }
const lists = [
  { ...base, id: 'a', name: 'A', kind: 'm3u', source: 'http://p.example/get.php?u=1', url: 'http://p.example/get.php?u=1', userAgent: 'MyBox/1.0' },
  { ...base, id: 'b', name: 'B', kind: 'm3u', source: 'http://q.example/list.m3u', url: 'http://q.example/list.m3u' },
  { ...base, id: 'c', name: 'C', kind: 'xtream', source: 'xtream://h/1', userAgent: 'Panel/2', disabled: true },
] as unknown as LiveTvList[]

describe('list-user-agents', () => {
  it('skickar bara påslagna listor med egen sträng, med källa och spellisteadress', () => {
    expect(userAgentPayload(lists)).toEqual({ 'http://p.example/get.php?u=1': 'MyBox/1.0' })
  })
  it('kanalens lista bestämmer strängen; inbäddad kanal via sin lista, annars värden', () => {
    expect(userAgentForChannelUrl('http://p.example/live/1.ts', lists)).toBe('MyBox/1.0')
    expect(userAgentForChannelUrl('http://q.example/live/1.ts', lists)).toBeNull()
    expect(userAgentForChannelUrl('not a url', lists)).toBeNull()
  })
})

describe('omsynk efter att appens server startats om', () => {
  it('strängarna skickas igen med jämna mellanrum och vid fokus', async () => {
    const { vi } = await import('vitest')
    const { startListUserAgentSync, __resetListUserAgentsForTests } = await import('./list-user-agents')
    const { __resetForTests, writePluginJson } = await import('@/lib/plugin-sdk')
    __resetForTests()
    __resetListUserAgentsForTests()
    writePluginJson('com.lumio.live-tv', 'lists', [lists[0]])
    const posts: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => { if (init?.method === 'POST') posts.push(String(init.body)); return new Response('{}') }))
    vi.useFakeTimers()
    try {
      startListUserAgentSync()
      await vi.advanceTimersByTimeAsync(0)
      expect(posts).toHaveLength(1)
      await vi.advanceTimersByTimeAsync(2 * 60_000)
      expect(posts).toHaveLength(2)
      expect(posts[1]).toBe(posts[0])
      window.dispatchEvent(new Event('focus'))
      await vi.advanceTimersByTimeAsync(0)
      expect(posts).toHaveLength(3)
    } finally {
      __resetListUserAgentsForTests()
      vi.useRealTimers()
      vi.unstubAllGlobals()
    }
  })
})

describe('standard-User-Agent (2026-12-13)', () => {
  it('en lista utan egen sträng får standardvärdet; en egen sträng vinner', async () => {
    const { __resetForTests } = await import('@/lib/plugin-sdk')
    const { setDefaultUserAgent, getDefaultUserAgent } = await import('./live-tv-data')
    __resetForTests()
    setDefaultUserAgent('  VLC/3.0  ')
    expect(getDefaultUserAgent()).toBe('VLC/3.0')
    expect(userAgentPayload(lists)).toEqual({
      'http://p.example/get.php?u=1': 'MyBox/1.0',
      'http://q.example/list.m3u': 'VLC/3.0',
    })
    expect(userAgentForChannelUrl('http://q.example/live/1.ts', lists)).toBe('VLC/3.0')
    setDefaultUserAgent('')
    expect(getDefaultUserAgent()).toBeNull()
    expect(userAgentPayload(lists)).toEqual({ 'http://p.example/get.php?u=1': 'MyBox/1.0' })
  })

  it('spelaren får standardvärdet även för en kanal utan känd lista', async () => {
    const { __resetForTests } = await import('@/lib/plugin-sdk')
    const { setDefaultUserAgent } = await import('./live-tv-data')
    const { resolveChannelUserAgent } = await import('./list-user-agents')
    __resetForTests()
    setDefaultUserAgent('VLC/3.0')
    const { vi } = await import('vitest')
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ userAgent: null }), { status: 200 })))
    try {
      expect(await resolveChannelUserAgent('http://elsewhere.example/1.ts', [])).toBe('VLC/3.0')
    } finally {
      vi.unstubAllGlobals()
      setDefaultUserAgent('')
    }
  })
})
