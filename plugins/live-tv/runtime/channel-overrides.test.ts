import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, channelKey, type M3uChannel } from './live-tv-data'
import {
  CHANNEL_OVERRIDES_KEY, applyChannelOverrides, getChannelOverrides, renameChannel, setChannelHidden, setChannelName, setChannelNumber, sourceName,
} from './channel-overrides'

const ch = (name: string): M3uChannel => ({ name, logo: null, group: 'G', url: `http://x/${name}`, tvgId: null })

beforeEach(() => __resetForTests())

describe('dolda och omdöpta kanaler (Jerry 2026-10-31)', () => {
  it('dölj och visa igen, per kanalnyckel', () => {
    const a = ch('SVT1 HD')
    setChannelHidden(channelKey(a), true)
    expect(getChannelOverrides().hidden).toEqual([channelKey(a)])
    setChannelHidden(channelKey(a), false)
    expect(getChannelOverrides().hidden).toEqual([])
  })

  it('byt namn: visningsnamnet ändras men NYCKELN är kvar (favoriter, lås, historik, EPG)', () => {
    const a = ch('SE| SVT 1 FHD')
    const key = channelKey(a)
    setChannelName(key, 'SVT1')
    const renamed = renameChannel(a, getChannelOverrides())
    expect(renamed.name).toBe('SVT1')
    expect(channelKey(renamed)).toBe(key)
    expect(sourceName(renamed)).toBe('SE| SVT 1 FHD')
    setChannelName(key, '  ')
    expect(getChannelOverrides().names).toEqual({})
  })

  it('tillämpa: dolda bort, omdöpta får nytt namn, övriga samma objekt', () => {
    const a = ch('A'); const b = ch('B'); const c = ch('C')
    setChannelHidden(channelKey(b), true)
    setChannelName(channelKey(c), 'Cee')
    const out = applyChannelOverrides([a, b, c], getChannelOverrides())
    expect(out.map((x) => x.name)).toEqual(['A', 'Cee'])
    expect(out[0]).toBe(a)
  })

  it('sanering: skräp i lagringen ger tomma värden', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, CHANNEL_OVERRIDES_KEY, { hidden: [1, 'k', ''], names: { k: 'N', x: 3, y: '' } })
    expect(getChannelOverrides()).toEqual({ hidden: ['k'], names: { k: 'N' }, numbers: {} })
  })

  it('namnstädning: städat visningsnamn, samma nyckel, eget namn vinner (2026-12-13)', () => {
    const a = ch('SE: TV4 Hits FHD'); const b = ch('Kanal 9 SE'); const c = ch('Discovery'); const d = ch('SVT1 HD SE')
    setChannelName(channelKey(d), 'Ettan')
    const out = applyChannelOverrides([a, b, c, d], getChannelOverrides(), { tidyNames: true })
    expect(out.map((x) => x.name)).toEqual(['TV4 Hits', 'Kanal 9', 'Discovery', 'Ettan'])
    expect(channelKey(out[0])).toBe(channelKey(a))
    expect(sourceName(out[0])).toBe('SE: TV4 Hits FHD')
    expect(out[2]).toBe(c)
  })

  it('namnstädning av: källnamnen orörda', () => {
    const a = ch('SE: TV4 Hits FHD')
    expect(applyChannelOverrides([a], getChannelOverrides(), { tidyNames: false })[0]).toBe(a)
  })

  it('eget kanalnummer: sätt, byt, ta bort — per nyckel (2026-12-13)', () => {
    const a = ch('SVT1 HD')
    const b = ch('TV4 HD')
    setChannelNumber(channelKey(a), 1)
    expect(getChannelOverrides().numbers).toEqual({ [channelKey(a)]: 1 })
    // Samma nummer på en annan kanal flyttar det — två kanaler delar aldrig ett nummer.
    setChannelNumber(channelKey(b), 1)
    expect(getChannelOverrides().numbers).toEqual({ [channelKey(b)]: 1 })
    setChannelNumber(channelKey(b), null)
    expect(getChannelOverrides().numbers).toEqual({})
  })

  it('eget kanalnummer: bara heltal 1–9999 överlever saneringen', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, CHANNEL_OVERRIDES_KEY, { numbers: { a: 3, b: 0, c: -1, d: 1.5, e: '7', f: 10000, g: 9999 } })
    expect(getChannelOverrides().numbers).toEqual({ a: 3, g: 9999 })
    // Äldre lagring utan nummer.
    writePluginJson(LIVE_TV_PLUGIN_ID, CHANNEL_OVERRIDES_KEY, { hidden: [], names: {} })
    expect(getChannelOverrides().numbers).toEqual({})
  })
})
