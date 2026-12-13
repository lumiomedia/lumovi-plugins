import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'
import { CHANNEL_ASPECT_KEY, getChannelAspect, setChannelAspect } from './channel-aspect'

beforeEach(() => __resetForTests())

describe('bildformat per kanal (2026-12-13)', () => {
  it('sparas per nyckel; 0 (Auto) tar bort posten', () => {
    setChannelAspect('k', 2)
    expect(getChannelAspect('k')).toBe(2)
    expect(getChannelAspect('annan')).toBe(0)
    setChannelAspect('k', 0)
    writePluginJson(LIVE_TV_PLUGIN_ID, 'probe', 1)
    expect(getChannelAspect('k')).toBe(0)
  })
  it('skräp och index utanför valen ger Auto', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, CHANNEL_ASPECT_KEY, { a: 9, b: -1, c: 'x', d: 4 })
    expect(getChannelAspect('a')).toBe(0)
    expect(getChannelAspect('b')).toBe(0)
    expect(getChannelAspect('c')).toBe(0)
    expect(getChannelAspect('d')).toBe(4)
  })
})
