import { describe, expect, it } from 'vitest'
import { blockedByAccount, loginIdForUrl } from './account-limit'

const logins = [
  { id: 'a', base: 'http://panel.example:8080', username: 'anna' },
  { id: 'b', base: 'http://other.example', username: 'bo' },
]

describe('loginIdForUrl', () => {
  it('finds the login from the live stream address', () => {
    expect(loginIdForUrl('http://panel.example:8080/live/anna/secret/123.ts', logins)).toBe('a')
    expect(loginIdForUrl('http://panel.example:8080/anna/secret/123', logins)).toBe('a')
    expect(loginIdForUrl('http://other.example/live/bo/x/9.m3u8', logins)).toBe('b')
  })
  it('returns null for channels from plain M3U lists or another user on the same panel', () => {
    expect(loginIdForUrl('http://cdn.example/stream.m3u8', logins)).toBeNull()
    expect(loginIdForUrl('http://panel.example:8080/live/annika/secret/1.ts', logins)).toBeNull()
  })
})

describe('blockedByAccount', () => {
  const limit = (url: string | null) => (url && url.startsWith('a/') ? { loginId: 'a', max: 2 } : null)
  it('lets the audio tile take its slot first, then tiles in order up to the limit', () => {
    expect(blockedByAccount(['a/1', 'a/2', 'a/3', 'a/4'], 3, limit)).toEqual([false, true, true, false])
  })
  it('never blocks channels without a known limit or empty tiles', () => {
    expect(blockedByAccount(['m/1', null, 'm/2', 'a/1'], 0, limit)).toEqual([false, false, false, false])
  })
})
