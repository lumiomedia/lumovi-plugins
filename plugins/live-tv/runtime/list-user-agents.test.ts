import { describe, expect, it } from 'vitest'
import { userAgentPayload, userAgentForChannelUrl } from './list-user-agents'
import type { LiveTvList } from './live-tv-data'

const base = { createdAt: '', urlTvg: null, epgUrls: [] }
const lists = [
  { ...base, id: 'a', name: 'A', kind: 'm3u', source: 'http://p.example/get.php?u=1', url: 'http://p.example/get.php?u=1', userAgent: 'MyBox/1.0' },
  { ...base, id: 'b', name: 'B', kind: 'm3u', source: 'http://q.example/list.m3u', url: 'http://q.example/list.m3u' },
  { ...base, id: 'c', name: 'C', kind: 'xtream', source: 'xtream://h/1', userAgent: 'Panel/2', disabled: true },
] as LiveTvList[]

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
