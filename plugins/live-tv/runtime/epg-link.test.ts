import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { epgLinkFor, epgLinkSuggestions, getEpgLinks, hostKeyFor, remapToRequested, setEpgLink } from './epg-link'
import { epgNow, epgSchedule, epgSearch } from './index-client'

const clear = () => {
  const { links, none } = getEpgLinks()
  for (const key of [...Object.keys(links), ...none]) setEpgLink(key, { kind: 'auto' })
}
beforeEach(clear)
afterEach(() => { clear(); vi.unstubAllGlobals() })

const json = (body: unknown) => Promise.resolve({ ok: true, status: 200, json: async () => body } as unknown as Response)

describe('lagringen', () => {
  it('auto, ingen guide och annan kanal', () => {
    expect(epgLinkFor('a')).toEqual({ kind: 'auto' })
    setEpgLink('a', { kind: 'channel', key: 'b' })
    expect(epgLinkFor('a')).toEqual({ kind: 'channel', key: 'b' })
    expect(hostKeyFor('a')).toBe('b')
    setEpgLink('a', { kind: 'none' })
    expect(epgLinkFor('a')).toEqual({ kind: 'none' })
    expect(hostKeyFor('a')).toBeNull()
    setEpgLink('a', { kind: 'auto' })
    expect(hostKeyFor('a')).toBe('a')
  })

  it('en kanal kan inte kopplas till sig själv', () => {
    setEpgLink('a', { kind: 'channel', key: 'a' })
    expect(epgLinkFor('a')).toEqual({ kind: 'auto' })
  })

  it('svaren läggs tillbaka på de efterfrågade nycklarna', () => {
    setEpgLink('plus1', { kind: 'channel', key: 'orig' })
    setEpgLink('tyst', { kind: 'none' })
    expect(remapToRequested(['plus1', 'orig', 'tyst', 'x'], { orig: 1, tyst: 2, plus1: 3, x: 4 })).toEqual({ plus1: 1, orig: 1, x: 4 })
  })
})

describe('förslagen', () => {
  const ch = (key: string, name: string) => ({ key, name })
  it('gemensamma ord först, inte kanalen själv, brus räknas inte', () => {
    const list = [ch('1', 'SE: TV4 HD'), ch('2', 'SE: TV4 Sport'), ch('3', 'SVT1 HD'), ch('self', 'TV4 +1 HD'), ch('4', 'TV4')]
    const out = epgLinkSuggestions('self', 'TV4 +1 HD', list).map((c) => c.key)
    expect(out).not.toContain('self')
    expect(out).not.toContain('3')
    expect(out.slice(0, 3).sort()).toEqual(['1', '2', '4'])
  })
})

describe('klienten', () => {
  it('nu/nästa: kopplad kanal får källans, ingen guide får inget', async () => {
    setEpgLink('plus1', { kind: 'channel', key: 'orig' })
    setEpgLink('tyst', { kind: 'none' })
    const now = { now: { start: 1, stop: 2, title: 'Nyheter' }, next: null, later: null }
    vi.stubGlobal('fetch', vi.fn(() => json({ at: 5, items: { orig: now, tyst: now, plus1: { now: { start: 1, stop: 2, title: 'Fel' } } } })))
    const res = await epgNow({ listId: 'l' })
    expect(res.items.plus1?.now?.title).toBe('Nyheter')
    expect(res.items.orig?.now?.title).toBe('Nyheter')
    expect(res.items.tyst).toBeUndefined()
  })

  it('tablå: frågar källans nyckel och lägger tillbaka', async () => {
    setEpgLink('plus1', { kind: 'channel', key: 'orig' })
    setEpgLink('tyst', { kind: 'none' })
    const fetchMock = vi.fn((_url: string, init?: RequestInit) => {
      const body = JSON.parse(String(init?.body)) as { keys: string[] }
      const items: Record<string, unknown[]> = {}
      for (const k of body.keys) items[k] = [{ start: 1, stop: 2, title: `p-${k}` }]
      return json({ items })
    })
    vi.stubGlobal('fetch', fetchMock)
    const res = await epgSchedule('l', ['plus1', 'tyst', 'x'], 0, 10)
    const sent = JSON.parse(String(fetchMock.mock.calls[0][1]?.body)) as { keys: string[] }
    expect(sent.keys.sort()).toEqual(['orig', 'x'])
    expect(res.plus1?.[0]?.title).toBe('p-orig')
    expect(res.x?.[0]?.title).toBe('p-x')
    expect(res.tyst).toBeUndefined()
  })

  it('sök: träffar på källan gäller även kopplade, ingen guide och felkopplad egen tablå tas bort', async () => {
    setEpgLink('plus1', { kind: 'channel', key: 'orig' })
    setEpgLink('tyst', { kind: 'none' })
    const p = { start: 1, stop: 2, title: 'Rapport' }
    vi.stubGlobal('fetch', vi.fn(() => json({ items: [{ key: 'orig', programme: p }, { key: 'tyst', programme: p }, { key: 'plus1', programme: p }] })))
    const hits = await epgSearch('l', 'rapport', 0, 10)
    expect(hits.map((h) => h.key).sort()).toEqual(['orig', 'plus1'])
  })
})
