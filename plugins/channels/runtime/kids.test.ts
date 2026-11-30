import { beforeEach, describe, expect, it, vi } from 'vitest'

const kids = {
  active: true,
  maxAge: 7,
  listeners: new Set<() => void>(),
  allowed: vi.fn(async (items: Array<{ type: string; id: number }>) => new Map(items.map((i) => [`${i.type}:${i.id}`, i.id < 100] as const))),
  hasFn: true,
}
vi.mock('@/lib/plugin-sdk', () => ({
  isKidsProfileActive: () => kids.active,
  getKidsSettings: () => ({ enabled: kids.active, maxAge: kids.maxAge, dailyMinutes: null, liveTv: true, allowUnratedAddons: false }),
  onKidsSettingsChanged: (cb: () => void) => { kids.listeners.add(cb); return () => { kids.listeners.delete(cb) } },
  get kidsAllowedTitles() { return kids.hasFn ? kids.allowed : undefined },
}))

import { __resetKidsForTests, filterKidsApproved, kidsActive, kidsApproved, kidsKeyOf, kidsPending, requestKidsVerdicts } from './kids'

type Item = { ref: string; kind: 'movie' | 'episode'; tmdbId?: number }
const movie = (id: number | undefined, ref = `m${id}`): Item => ({ ref, kind: 'movie', ...(id != null ? { tmdbId: id } : {}) })
const episode = (id: number, ref: string): Item => ({ ref, kind: 'episode', tmdbId: id })

beforeEach(() => {
  kids.active = true
  kids.hasFn = true
  kids.allowed.mockClear()
  __resetKidsForTests()
})

describe('Kanaler i barnprofilen', () => {
  it('utan barnprofil släpps allt igenom (samma lista)', () => {
    kids.active = false
    const items = [movie(500), movie(undefined, 'x')]
    expect(kidsActive()).toBe(false)
    expect(filterKidsApproved(items)).toBe(items)
    expect(kidsApproved(items[0]!)).toBe(true)
  })

  it('nyckeln: filmer som movie:id, avsnitt som seriens tv:id, utan TMDb-id ingen nyckel', () => {
    expect(kidsKeyOf(movie(1))).toBe('movie:1')
    expect(kidsKeyOf(episode(2, 'e'))).toBe('tv:2')
    expect(kidsKeyOf(movie(undefined, 'x'))).toBeNull()
  })

  it('okontrollerat döljs; efter kontroll visas bara godkänt, utan TMDb-id aldrig', async () => {
    const items = [movie(1), movie(500), episode(2, 'e1'), episode(2, 'e2'), movie(undefined, 'x')]
    expect(filterKidsApproved(items)).toEqual([])
    expect(kidsPending(items)).toBe(true)
    await requestKidsVerdicts(items)
    // En fråga per titel: serien frågas en gång för två avsnitt.
    expect(kids.allowed).toHaveBeenCalledTimes(1)
    expect(kids.allowed.mock.calls[0]![0]).toEqual([{ type: 'movie', id: 1 }, { type: 'movie', id: 500 }, { type: 'tv', id: 2 }])
    expect(filterKidsApproved(items).map((i) => i.ref)).toEqual(['m1', 'e1', 'e2'])
    expect(kidsApproved(movie(500))).toBe(false)
    expect(kidsApproved(movie(undefined, 'x'))).toBe(false)
    expect(kidsPending(items)).toBe(false)
    // Redan kontrollerat frågas inte igen.
    await requestKidsVerdicts(items)
    expect(kids.allowed).toHaveBeenCalledTimes(1)
  })

  it('äldre värd utan kidsAllowedTitles: ingenting visas och inget väntar', async () => {
    kids.hasFn = false
    const items = [movie(1)]
    await requestKidsVerdicts(items)
    expect(filterKidsApproved(items)).toEqual([])
    expect(kidsApproved(items[0]!)).toBe(false)
    expect(kidsPending(items)).toBe(false)
  })

  it('ett fel i registret ger inget godkänt och prövas igen nästa gång', async () => {
    kids.allowed.mockRejectedValueOnce(new Error('nät'))
    const items = [movie(1)]
    await requestKidsVerdicts(items)
    expect(filterKidsApproved(items)).toEqual([])
    await requestKidsVerdicts(items)
    expect(filterKidsApproved(items).map((i) => i.ref)).toEqual(['m1'])
  })

  it('ändrade barninställningar (annan åldersgräns) släpper svaren', async () => {
    const items = [movie(1)]
    await requestKidsVerdicts(items)
    expect(kidsApproved(items[0]!)).toBe(true)
    kids.maxAge = 3
    for (const cb of kids.listeners) cb()
    expect(kidsApproved(items[0]!)).toBe(false)
  })
})
