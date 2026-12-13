import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'
import { LOCKED_GROUPS_KEY, getLockedGroups, setGroupLocked } from './channel-locks'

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
