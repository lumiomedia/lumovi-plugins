import { describe, expect, it } from 'vitest'
import type { ProfileSnapshot } from './profile-data'
import { cardModel, moduleState, recentFriends, relTime, totalCells } from './profile-view-model'

const L = { state: 'loading' } as const
const E = { state: 'error' } as const
const ok = <T,>(data: T) => ({ state: 'ok' as const, data })
const STATS = { hours: 1272, movies: 612, episodes: 2140, shows: 148, ratings: 438, favorites: 57, friends: 12 }
const ZERO = { hours: 0, movies: 0, episodes: 0, shows: 0, ratings: 0, favorites: 0, friends: 0 }
const p = (id: string, score?: number) => ({ mediaType: 'movie' as const, tmdbId: id, title: id, posterUrl: null, score: score ?? null })
const NOW = Date.UTC(2026, 11, 1, 12)

const snap = (over: Partial<ProfileSnapshot> = {}): ProfileSnapshot => ({
  totals: ok(STATS), friends: ok([]), favorites: ok([]), ratings: ok([p('1', 9)]),
  lists: ok({ own: [], liked: [], followed: [] }), statuses: ok([]), ...over,
})

describe('kortet', () => {
  it('laddar: inga siffror än', () => {
    expect(cardModel(snap({ totals: L, ratings: L }), 'en').state).toBe('loading')
  })

  it('tre siffror och högst fem betygsatta affischer', () => {
    const m = cardModel(snap({ ratings: ok(['1', '2', '3', '4', '5', '6'].map((id) => p(id, 8))) }), 'en')
    expect(m.state).toBe('ok')
    if (m.state !== 'ok') return
    expect(m.totals.map((c) => c.value)).toEqual(['1,272', '612', '2,140'])
    expect(m.posters).toHaveLength(5)
  })

  it('siffrorna föll: "—", affischerna står kvar, aldrig 0', () => {
    const m = cardModel(snap({ totals: E }), 'sv')
    expect(m.state).toBe('ok')
    if (m.state !== 'ok') return
    expect(m.totals.map((c) => c.value)).toEqual(['—', '—', '—'])
    expect(m.totalsFailed).toBe(true)
    expect(m.posters).toHaveLength(1)
  })

  it('inget på kontot: tomt läge', () => {
    expect(cardModel(snap({ totals: ok(ZERO), ratings: ok([]) }), 'en').state).toBe('empty')
  })
})

describe('vyn', () => {
  it('sex siffror med underrader', () => {
    const cells = totalCells(snap(), 'en')
    expect(cells.map((c) => [c.value, c.sub])).toEqual([
      ['1,272', '≈ 53 days'], ['612', null], ['2,140', 'across 148 series'], ['438', null], ['57', null], ['12', 'read-only'],
    ])
  })

  it('siffror som laddar har inget värde än; som föll visar "—" och Inte inläst', () => {
    expect(totalCells(snap({ totals: L }), 'en').every((c) => c.value === null)).toBe(true)
    const failed = totalCells(snap({ totals: E }), 'sv')
    expect(failed.every((c) => c.value === '—' && c.sub === 'Inte inläst' && c.missing)).toBe(true)
    const one = totalCells(snap({ totals: ok({ ...STATS, favorites: null }) }), 'en')
    expect(one[4]).toMatchObject({ value: '—', missing: true })
  })

  it('lägen: laddar, tomt, delvis, klart', () => {
    expect(moduleState(snap({ totals: L, friends: L, favorites: L, ratings: L, lists: L, statuses: L }))).toBe('loading')
    expect(moduleState(snap({ totals: ok(ZERO), ratings: ok([]) }))).toBe('empty')
    expect(moduleState(snap({ totals: E }))).toBe('partial')
    expect(moduleState(snap())).toBe('ok')
  })

  it('en lista eller ett läge räknas som aktivitet', () => {
    expect(moduleState(snap({ totals: ok(ZERO), ratings: ok([]), lists: ok({ own: [{ listId: 'mine:1', name: 'W', itemCount: 0, owner: null }], liked: [], followed: [] }) }))).toBe('ok')
  })
})

describe('vänner', () => {
  it('bara senaste sju dagarna; utan tid står posten kvar', () => {
    const f = (id: string, at: number | null) => ({ ...p(id), who: 'a', at })
    const out = recentFriends([f('1', NOW - 3_600_000), f('2', NOW - 8 * 86_400_000), f('3', null)], NOW)
    expect(out.map((x) => x.tmdbId)).toEqual(['1', '3'])
  })

  it('relativ tid i användarens språk', () => {
    expect(relTime(NOW - 2 * 3_600_000, NOW, 'en')).toBe('2 hours ago')
    expect(relTime(NOW - 3 * 86_400_000, NOW, 'sv')).toBe('för 3 dagar sedan')
    expect(relTime(null, NOW, 'en')).toBeNull()
  })
})
