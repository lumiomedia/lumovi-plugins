import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./index-client', () => ({
  lookupChannels: vi.fn(async (keys: string[]) => keys.map((key) => ({ key, name: key, url: key, group: '', number: 1, tvgId: null, tvgIdResolved: null }))),
}))

import { lookupChannels } from './index-client'
import { setProfileListsReader } from './profile-sources'
import { __resetChannelResolverForTests, getResolvedChannels, resolveChannelKeys } from './channel-resolver'

afterEach(() => {
  setProfileListsReader(null)
  __resetChannelResolverForTests()
  vi.mocked(lookupChannels).mockClear()
})

describe('channel-resolver', () => {
  it('forgets lookups made under another set of enabled lists', async () => {
    // Svaret beror på vilka listor som är påslagna (appen filtrerar på dem),
    // så en lista som stängs av får inte lämna kvar sina kanaler i memot.
    setProfileListsReader(() => [{ kind: 'm3u', source: 'a' }, { kind: 'm3u', source: 'b' }])
    await resolveChannelKeys(['fav'])
    expect(Object.keys(getResolvedChannels(['fav']))).toEqual(['fav'])

    setProfileListsReader(() => [{ kind: 'm3u', source: 'a' }, { kind: 'm3u', source: 'b', disabled: true }])
    expect(getResolvedChannels(['fav'])).toEqual({})
    await resolveChannelKeys(['fav'])
    expect(lookupChannels).toHaveBeenCalledTimes(2)
  })
})
