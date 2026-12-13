import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'
import { LOCKED_GROUPS_KEY, getLockedGroups, isPlayLocked, setGroupLocked } from './channel-locks'

beforeEach(() => __resetForTests())

describe('låsta grupper (2026-12-13)', () => {
  it('lås och lås upp en grupp, utan dubbletter', () => {
    setGroupLocked('Adult', true)
    setGroupLocked('Adult', true)
    setGroupLocked('Sport', true)
    expect(getLockedGroups()).toEqual(['Adult', 'Sport'])
    setGroupLocked('Adult', false)
    expect(getLockedGroups()).toEqual(['Sport'])
  })

  it('skräp i lagringen ignoreras', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, LOCKED_GROUPS_KEY, ['A', 3, '', null])
    expect(getLockedGroups()).toEqual(['A'])
  })
})

describe('isPlayLocked (granskning 2026-12-13)', () => {
  beforeEach(() => __resetForTests())
  it('en kanal i en låst grupp är låst även när modellens låsmängd inte hunnit få med den', () => {
    setGroupLocked('Adult', true)
    expect(isPlayLocked({ name: 'X', url: 'http://x/X', group: 'Adult' }, new Set())).toBe(true)
    expect(isPlayLocked({ name: 'Y', url: 'http://x/Y', group: 'News' }, new Set())).toBe(false)
    expect(isPlayLocked({ name: 'Y', url: 'http://x/Y', group: 'News' }, new Set(['Y::http://x/Y']))).toBe(true)
  })
})

describe('låst grupp när kanalen ligger i flera grupper (granskning 2026-12-13)', () => {
  it('"Adult;Movies" är låst när "Adult" är låst', async () => {
    const { isPlayLocked, setGroupLocked, inLockedGroup } = await import('./channel-locks')
    setGroupLocked('Adult', true)
    const ch = { name: 'X', url: 'http://x/1', group: 'Adult; Movies' }
    expect(isPlayLocked(ch, new Set())).toBe(true)
    expect(inLockedGroup('Movies;Adult', ['Adult'])).toBe(true)
    expect(inLockedGroup('Movies', ['Adult'])).toBe(false)
    expect(inLockedGroup('', ['Adult'])).toBe(false)
    setGroupLocked('Adult', false)
  })
})
