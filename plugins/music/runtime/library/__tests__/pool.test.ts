import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, listSources, _setClientFactoryForTest } from '../../sources/source-store'
import { loadPool, _resetPoolForTest } from '../pool'

beforeEach(() => { __resetScopedStorage(); _resetPoolForTest() })
afterEach(() => _setClientFactoryForTest(null))

describe('library pool', () => {
  it('mixes songs from every source, asks once per day, and a failing source is skipped', async () => {
    saveSource({ kind: 'subsonic', label: 'A', url: 'http://a', user: 'u' })
    saveSource({ kind: 'subsonic', label: 'B', url: 'http://b', user: 'u' })
    const randomSongs = vi.fn(async () => [{ id: '1', sourceId: 'x', title: 't', artist: 'a', album: 'b' }])
    let n = 0
    _setClientFactoryForTest(() => (n++ === 0 ? { randomSongs: async () => { throw new Error('down') } } : { randomSongs }) as never)
    const first = await loadPool(listSources())
    const again = await loadPool(listSources())
    expect(first).toHaveLength(1)
    expect(again).toBe(first)
    expect(randomSongs).toHaveBeenCalledTimes(1)
  })
})
