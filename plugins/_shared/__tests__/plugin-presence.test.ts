import { afterEach, describe, expect, it } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { announcePlugin, isPluginPresent, usePluginPresent } from '../plugin-presence'

afterEach(() => {
  delete (globalThis as { __lumioPluginPresence?: unknown }).__lumioPluginPresence
})

describe('plugin-presence', () => {
  it('is absent until announced', () => {
    expect(isPluginPresent('com.lumio.music')).toBe(false)
    announcePlugin('com.lumio.music')
    expect(isPluginPresent('com.lumio.music')).toBe(true)
  })

  it('usePluginPresent flips when announced later', () => {
    const { result } = renderHook(() => usePluginPresent('com.lumio.music'))
    expect(result.current).toBe(false)
    act(() => announcePlugin('com.lumio.music'))
    expect(result.current).toBe(true)
  })
})
