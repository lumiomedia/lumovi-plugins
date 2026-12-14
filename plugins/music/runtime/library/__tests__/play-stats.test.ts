import { beforeEach, describe, expect, it } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { listPlayStats, playCountOf, recordPlay, statsTarget } from '../play-stats'
import type { Track } from '../../model'

const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: 's', title: `T${id}`, artist: 'A', album: 'B', ...extra })
const at = (h: number, day = 1) => new Date(2026, 11, day, h, 0, 0).getTime()

beforeEach(() => __resetScopedStorage())

describe('play stats', () => {
  it('counts plays per song and keeps when and at what time of day', () => {
    recordPlay(t('1'), at(20))
    recordPlay(t('1'), at(8, 2))
    const [s] = listPlayStats()
    expect(s).toMatchObject({ n: 2, evening: 1, morning: 1, last: at(8, 2), first: at(20) })
    expect(playCountOf(t('1'))).toBe(2)
  })

  it('the source’s own count wins when it is higher', () => {
    recordPlay(t('1'), at(12))
    expect(playCountOf(t('1', { playCount: 14 }))).toBe(14)
    expect(playCountOf(t('2'))).toBe(0)
  })

  it('the scrobble target records a play when the song counts as played', async () => {
    await statsTarget.played(t('3'), at(21))
    expect(playCountOf(t('3'))).toBe(1)
    await statsTarget.nowPlaying(t('4'), at(21))
    expect(playCountOf(t('4'))).toBe(0)
  })

  it('keeps at most 1500 songs, dropping the longest unplayed', () => {
    for (let i = 0; i < 1502; i++) recordPlay(t(String(i)), 1000 + i)
    expect(listPlayStats()).toHaveLength(1500)
    expect(playCountOf(t('0'))).toBe(0)
    expect(playCountOf(t('1501'))).toBe(1)
  })
})
