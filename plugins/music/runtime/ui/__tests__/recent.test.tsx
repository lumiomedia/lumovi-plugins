import { afterEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { __fireProfileChanged, __resetScopedStorage, setScopedStorageItem } from '@/lib/plugin-sdk'
import { RECENT_KEY, rememberPlayed, useRecent } from '../recent'

afterEach(() => __resetScopedStorage())

describe('recent', () => {
  it('useRecent re-reads after a profile switch', () => {
    rememberPlayed({ kind: 'album', id: 'a1', sourceId: 's', title: 'A', subtitle: 'B' })
    const { result } = renderHook(() => useRecent())
    expect(result.current).toHaveLength(1)
    act(() => {
      setScopedStorageItem(RECENT_KEY, '[]')
      __fireProfileChanged()
    })
    expect(result.current).toEqual([])
  })
})
