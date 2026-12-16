import { describe, expect, it } from 'vitest'
import { _setCacheBackendForTest, cacheGet, cachePeek, cachePut } from '../disk-cache'

function fakeBackend() {
  const data = new Map<string, unknown>()
  return { data, get: async (k: string) => data.get(k) ?? null, put: async (k: string, v: unknown) => { data.set(k, v) } }
}

describe('disk cache', () => {
  it('a value written in one session is read back in the next', async () => {
    const b = fakeBackend()
    _setCacheBackendForTest(b)
    cachePut('home|a', { albums: [{ id: '1' }] })
    expect(cachePeek('home|a')).toEqual({ albums: [{ id: '1' }] })
    await Promise.resolve()
    // Ny session: minnet är tomt, skivan har posten.
    _setCacheBackendForTest({ get: b.get, put: b.put })
    expect(cachePeek('home|a')).toBeUndefined()
    expect(await cacheGet('home|a')).toEqual({ albums: [{ id: '1' }] })
    expect(cachePeek('home|a')).toEqual({ albums: [{ id: '1' }] })
  })

  it('a missing or broken entry is just absent', async () => {
    const b = fakeBackend()
    b.data.set('x', '{not json')
    _setCacheBackendForTest(b)
    expect(await cacheGet('x')).toBeNull()
    expect(await cacheGet('nope')).toBeNull()
    _setCacheBackendForTest({ get: async () => { throw new Error('closed') }, put: async () => { throw new Error('full') } })
    cachePut('y', 1)
    expect(await cacheGet('z')).toBeNull()
  })

  it('an oversized list is kept for the session but not written', async () => {
    const b = fakeBackend()
    _setCacheBackendForTest(b)
    cachePut('big', 'x'.repeat(700_000))
    await Promise.resolve()
    expect(b.data.has('big')).toBe(false)
    expect(cachePeek<string>('big')!.length).toBe(700_000)
  })
})
