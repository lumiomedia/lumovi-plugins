import { describe, expect, it } from 'vitest'
import { buildMixes, moodTracks, yearsIn, seededShuffle, MOODS } from '../mixes'
import type { PlayStat } from '../play-stats'
import type { Track } from '../../model'

const DAY = 86_400_000
const NOW = new Date(2026, 11, 14, 12).getTime()
const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: 's', title: `T${id}`, artist: 'A', album: 'B', ...extra })
const stat = (tr: Track, o: Partial<PlayStat>): PlayStat => ({ t: tr, n: 1, first: NOW - DAY, last: NOW - DAY, evening: 0, morning: 0, ...o })
const pool = Array.from({ length: 60 }, (_, i) => t(`p${i}`, { genre: i % 3 === 0 ? 'Ambient' : i % 3 === 1 ? 'Rock' : 'Pop', year: 2000 + (i % 5) }))
const byId = (mixes: ReturnType<typeof buildMixes>, id: string) => mixes.find((m) => m.id === id)

describe('mixes', () => {
  it('the same day gives the same mixes; the next day new ones', () => {
    const a = buildMixes({ pool, stats: [], now: NOW })
    const b = buildMixes({ pool, stats: [], now: NOW + 3600_000 })
    const c = buildMixes({ pool, stats: [], now: NOW + DAY })
    expect(byId(a, 'discover')!.tracks.map((x) => x.id)).toEqual(byId(b, 'discover')!.tracks.map((x) => x.id))
    expect(byId(a, 'discover')!.tracks.map((x) => x.id)).not.toEqual(byId(c, 'discover')!.tracks.map((x) => x.id))
  })

  it('evening mix starts with what the user plays in the evening', () => {
    const fav = t('eve')
    const mixes = buildMixes({ pool, stats: [stat(fav, { n: 9, evening: 9 })], now: NOW })
    expect(byId(mixes, 'evening')!.tracks[0]!.id).toBe('eve')
  })

  it('discover only has songs never played', () => {
    const played = pool.slice(0, 50).map((x) => stat(x, {}))
    const ids = byId(buildMixes({ pool, stats: played, now: NOW }), 'discover')!.tracks.map((x) => x.id)
    expect(ids.every((id) => Number(id.slice(1)) >= 50)).toBe(true)
    expect(ids).toHaveLength(10)
  })

  it('rediscover takes songs loved about half a year ago and not since; hidden when too few', () => {
    const old = Array.from({ length: 10 }, (_, i) => stat(t(`o${i}`), { n: 5 + i, last: NOW - 180 * DAY }))
    const recent = stat(t('r'), { n: 50, last: NOW - 2 * DAY })
    const re = byId(buildMixes({ pool, stats: [...old, recent], now: NOW }), 'rediscover')!
    expect(re.tracks[0]!.id).toBe('o9')
    expect(re.tracks.some((x) => x.id === 'r')).toBe(false)
    expect(byId(buildMixes({ pool, stats: [recent], now: NOW }), 'rediscover')).toBeUndefined()
  })

  it('focus prefers calm, instrumental genres', () => {
    const focus = byId(buildMixes({ pool, stats: [], now: NOW }), 'focus')!
    expect(focus.tracks.slice(0, 20).every((x) => x.genre === 'Ambient')).toBe(true)
  })

  it('no mixes from a tiny library', () => {
    expect(buildMixes({ pool: pool.slice(0, 5), stats: [], now: NOW })).toEqual([])
  })

  it('a mix never has the same song twice and has at most 30', () => {
    for (const m of buildMixes({ pool: [...pool, ...pool], stats: pool.map((x) => stat(x, { evening: 1, morning: 1 })), now: NOW })) {
      const keys = m.tracks.map((x) => x.id)
      expect(new Set(keys).size).toBe(keys.length)
      expect(keys.length).toBeLessThanOrEqual(30)
    }
  })
})

describe('moods and the time machine', () => {
  it('a mood picks songs by genre; empty when nothing matches', () => {
    const calm = MOODS.find((m) => m.id === 'calm')!
    expect(moodTracks(calm, pool, NOW).every((x) => x.genre === 'Ambient')).toBe(true)
    expect(moodTracks(calm, pool.filter((x) => x.genre === 'Rock'), NOW)).toEqual([])
  })
  it('years in the library, newest first', () => {
    expect(yearsIn(pool, [{ id: 'a', sourceId: 's', title: 'x', artist: 'y', year: 1987 }])).toEqual([2004, 2003, 2002, 2001, 2000, 1987])
  })
  it('seededShuffle is stable for a seed and keeps every item', () => {
    const list = [1, 2, 3, 4, 5, 6, 7, 8]
    expect(seededShuffle(list, 'x')).toEqual(seededShuffle(list, 'x'))
    expect([...seededShuffle(list, 'x')].sort()).toEqual(list)
  })
})
