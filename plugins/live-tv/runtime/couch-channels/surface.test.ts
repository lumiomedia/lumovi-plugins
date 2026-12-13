import { beforeEach, describe, expect, it } from 'vitest'
import type { IndexChannel } from '../index-client'
import type { ListCuration, LiveTvList } from '../live-tv-data'
import type { GroupOrder } from '../group-order'
import { __resetChannelRefsForTests, answerChannelsQuery, channelsSnapshot, refFor, runChannelsCommand, type ChannelsDeps } from './surface'

const SECRET = 'http://panel.example:8080/live/user/pass/1.ts'
const ch = (name: string, url: string, group: string, logo: string | null = null): IndexChannel =>
  ({ name, url, group, logo, key: `${name}::${url}`, number: 1, tvgIdResolved: null }) as IndexChannel

function setup(over: Partial<{ lists: LiveTvList[]; groups: { name: string; count: number }[]; channels: IndexChannel[] }> = {}) {
  const state = {
    lists: over.lists ?? [{ id: 'l1', name: 'x', createdAt: '', urlTvg: null, epgUrls: [], source: 'src1' } as unknown as LiveTvList],
    pins: [] as string[],
    hidden: [] as string[],
    names: {} as Record<string, string>,
    settings: { favouritesOnly: false, groupOrder: 'playlist' as GroupOrder, groupCustomOrder: [] as string[] },
    curation: new Map<string, ListCuration | undefined>(),
    queries: [] as unknown[],
  }
  const channels = over.channels ?? [ch('SVT1', SECRET, 'Sverige', 'https://logos.example/svt1.png'), ch('BBC', 'http://u:p@x/2', 'UK', 'http://u:p@logos/bbc.png')]
  const d: ChannelsDeps = {
    lists: () => state.lists,
    title: (l) => `Lista ${l.id}`,
    groups: async () => over.groups ?? [{ name: 'Sverige', count: 1 }, { name: 'UK', count: 1 }, { name: 'Sport', count: 3 }],
    query: async (o) => { state.queries.push(o); return { items: channels.filter((c) => (!o.group || c.group === o.group)), total: channels.length } },
    lookup: async (keys) => channels.filter((c) => keys.includes(`${c.name}::${c.url}`)),
    pins: () => state.pins,
    setPins: (k) => { state.pins = k },
    hiddenChannels: () => state.hidden,
    names: () => state.names,
    setChannelHidden: (k, on) => { state.hidden = on ? [...state.hidden.filter((x) => x !== k), k] : state.hidden.filter((x) => x !== k) },
    settings: () => state.settings,
    setSettings: (p) => { state.settings = { ...state.settings, ...p } },
    setCuration: (id, c) => {
      state.curation.set(id, c)
      state.lists = state.lists.map((l) => (l.id === id ? { ...l, curation: c } : l))
    },
  }
  return { d, state }
}

describe('kanalytan i Soffläge', () => {
  beforeEach(() => __resetChannelRefsForTests())

  it('bilden: spellistor med namn och favoritläget; ingen lista = ingen yta', () => {
    const { d } = setup()
    expect(channelsSnapshot(d)).toEqual({ lists: [{ id: 'l1', label: 'Lista l1' }], favouritesOnly: false, customOrder: false })
    expect(channelsSnapshot(setup({ lists: [] }).d)).toBeNull()
  })

  it('kanalrader bär aldrig nyckel eller URL, och logotyper med inloggning tas bort', async () => {
    const { d } = setup()
    const res = await answerChannelsQuery({ id: 'q', type: 'ch-channels', listId: 'l1', group: 'Sverige', offset: 0 }, d) as { items: Record<string, unknown>[] }
    expect(res.items).toEqual([{ ref: refFor(`SVT1::${SECRET}`), name: 'SVT1', logo: 'https://logos.example/svt1.png', group: 'Sverige', fav: false, hidden: false }])
    const all = await answerChannelsQuery({ id: 'q', type: 'ch-channels', listId: 'l1', q: 'b', offset: 0 }, d)
    const text = JSON.stringify(all)
    expect(text).not.toContain('pass')
    expect(text).not.toContain('u:p@')
    expect(text).not.toContain('panel.example')
  })

  it('ref → favorit och dold kanal på TV:n; okänd ref kvitteras stale', async () => {
    const { d, state } = setup()
    const res = await answerChannelsQuery({ id: 'q', type: 'ch-channels', listId: 'l1', group: 'Sverige', offset: 0 }, d) as { items: { ref: string }[] }
    const ref = res.items[0]!.ref
    expect(await runChannelsCommand({ id: 'c', type: 'ch-fav', ref, on: true }, d)).toBeUndefined()
    expect(state.pins).toEqual([`SVT1::${SECRET}`])
    await runChannelsCommand({ id: 'c', type: 'ch-hidden', ref, on: true }, d)
    expect(state.hidden).toEqual([`SVT1::${SECRET}`])
    await runChannelsCommand({ id: 'c', type: 'ch-fav', ref, on: false }, d)
    expect(state.pins).toEqual([])
    expect(await runChannelsCommand({ id: 'c9', type: 'ch-fav', ref: 'okand', on: true }, d)).toEqual({ id: 'c9', ok: false, error: 'stale' })
  })

  it('favoriterna i sin ordning och flytt ett steg', async () => {
    const { d, state } = setup()
    state.pins = ['BBC::http://u:p@x/2', `SVT1::${SECRET}`, 'saknas::x']
    const res = await answerChannelsQuery({ id: 'q', type: 'ch-favs' }, d) as { items: { name: string; ref: string }[] }
    expect(res.items.map((i) => i.name)).toEqual(['BBC', 'SVT1'])
    await runChannelsCommand({ id: 'c', type: 'ch-fav-move', ref: res.items[1]!.ref, dir: -1 }, d)
    expect(state.pins).toEqual([`SVT1::${SECRET}`, 'BBC::http://u:p@x/2', 'saknas::x'])
  })

  it('grupper i visningsordning; dölja och flytta går genom kurateringen och Egen ordning', async () => {
    const { d, state } = setup()
    await runChannelsCommand({ id: 'c', type: 'ch-group-hidden', listId: 'l1', group: 'UK', on: true }, d)
    expect(state.curation.get('l1')).toEqual({ hidden: ['UK'], merges: [] })
    const g = await answerChannelsQuery({ id: 'q', type: 'ch-groups', listId: 'l1' }, d) as { groups: { name: string; hidden: boolean }[] }
    expect(g.groups.map((x) => [x.name, x.hidden])).toEqual([['Sverige', false], ['UK', true], ['Sport', false]])
    // Flytten sker bland de synliga, som Ordna grupper på TV:n.
    await runChannelsCommand({ id: 'c', type: 'ch-group-move', listId: 'l1', group: 'Sport', dir: -1 }, d)
    expect(state.settings).toMatchObject({ groupOrder: 'custom', groupCustomOrder: ['Sport', 'Sverige'] })
    const g2 = await answerChannelsQuery({ id: 'q', type: 'ch-groups', listId: 'l1' }, d) as { groups: { name: string }[] }
    expect(g2.groups[0]!.name).toBe('Sport')
    await runChannelsCommand({ id: 'c', type: 'ch-group-order-reset' }, d)
    expect(state.settings).toMatchObject({ groupOrder: 'playlist', groupCustomOrder: [] })
    await runChannelsCommand({ id: 'c', type: 'ch-group-hidden', listId: 'l1', group: 'UK', on: false }, d)
    expect(state.curation.get('l1')).toEqual({ hidden: [], merges: [] })
  })

  it('okänd spellista och dold grupp att flytta ger fel, inte tystnad', async () => {
    const { d } = setup()
    expect(await answerChannelsQuery({ id: 'q', type: 'ch-groups', listId: 'nej' }, d)).toEqual({ error: 'no-list' })
    await runChannelsCommand({ id: 'c', type: 'ch-group-hidden', listId: 'l1', group: 'UK', on: true }, d)
    expect(await runChannelsCommand({ id: 'c2', type: 'ch-group-move', listId: 'l1', group: 'UK', dir: 1 }, d)).toEqual({ id: 'c2', ok: false, error: 'no-group' })
  })

  it('Visa bara favoriter från telefonen', async () => {
    const { d, state } = setup()
    await runChannelsCommand({ id: 'c', type: 'ch-favs-only', on: true }, d)
    expect(state.settings.favouritesOnly).toBe(true)
    expect(channelsSnapshot(d)?.favouritesOnly).toBe(true)
  })
})
