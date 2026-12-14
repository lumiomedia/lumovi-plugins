import { beforeEach, describe, expect, it } from 'vitest'
import { __resetScopedStorage, setScopedStorageItem } from '@/lib/plugin-sdk'
import { MAX_RECENTS, listRecents, rememberVideo, removeRecent } from '../recents'

beforeEach(() => __resetScopedStorage())

describe('recently played videos', () => {
  it('the latest comes first and a repeat moves up instead of doubling', () => {
    rememberVideo({ id: 'aaaaaaaaaaa', title: 'A', author: 'X', positionSec: 10, durationSec: 100 }, 1000)
    rememberVideo({ id: 'bbbbbbbbbbb', title: 'B', author: 'Y', positionSec: 0, durationSec: 50 }, 2000)
    rememberVideo({ id: 'aaaaaaaaaaa', title: 'A', author: 'X', positionSec: 40, durationSec: 100 }, 3000)
    expect(listRecents().map((r) => [r.id, r.positionSec])).toEqual([['aaaaaaaaaaa', 40], ['bbbbbbbbbbb', 0]])
  })
  it('a later visit without a title keeps the one we knew', () => {
    rememberVideo({ id: 'aaaaaaaaaaa', title: 'A', author: 'X', positionSec: 10, durationSec: 100 }, 1000)
    rememberVideo({ id: 'aaaaaaaaaaa', title: '', author: '', positionSec: 20, durationSec: 0 }, 2000)
    expect(listRecents()[0]).toMatchObject({ title: 'A', author: 'X', positionSec: 20, durationSec: 100 })
  })
  it('a video watched to the end starts over next time', () => {
    rememberVideo({ id: 'aaaaaaaaaaa', title: 'A', author: 'X', positionSec: 97, durationSec: 100 }, 1000)
    expect(listRecents()[0]!.positionSec).toBe(0)
  })
  it(`keeps at most ${MAX_RECENTS}, and one can be removed`, () => {
    for (let i = 0; i < MAX_RECENTS + 5; i++) rememberVideo({ id: `v${String(i).padStart(10, '0')}`, title: `T${i}`, author: '', positionSec: 0, durationSec: 10 }, i)
    expect(listRecents()).toHaveLength(MAX_RECENTS)
    const first = listRecents()[0]!.id
    removeRecent(first)
    expect(listRecents().some((r) => r.id === first)).toBe(false)
  })
  it('broken storage reads as empty', () => {
    rememberVideo({ id: 'aaaaaaaaaaa', title: 'A', author: 'X', positionSec: 1, durationSec: 100 }, 1)
    __resetScopedStorage()
    expect(listRecents()).toEqual([])
  })
  it('entries with the wrong kind of fields are repaired, not trusted', () => {
    setScopedStorageItem('tube_recents_v1', JSON.stringify([{ id: 'aaaaaaaaaaa', at: 5, title: 42, author: null, positionSec: 'x', durationSec: -3 }, { id: 7, at: 1 }, 'junk']))
    expect(listRecents()).toEqual([{ id: 'aaaaaaaaaaa', at: 5, title: '', author: '', positionSec: 0, durationSec: 0 }])
  })
})
