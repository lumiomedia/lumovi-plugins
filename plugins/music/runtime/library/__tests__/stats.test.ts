import { beforeEach, describe, expect, it } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { recordPlay } from '../play-stats'
import { recentlyPlayed, topAlbums, topArtists, topTracks, totalPlays } from '../stats'
import { track } from '../../ui/__tests__/fake-client'

beforeEach(() => __resetScopedStorage())

const a1 = track('1', { artist: 'Lina Holm', album: 'Kvällsljus' })
const a2 = track('2', { artist: 'Lina Holm', album: 'Kvällsljus' })
const b1 = track('3', { artist: 'Oskar Berg', album: 'Hamnen', albumId: 'a3' })

describe('music statistics', () => {
  it('top songs sort by plays, and the total adds them all up', () => {
    recordPlay(a1, 1); recordPlay(b1, 2); recordPlay(b1, 3)
    expect(topTracks(5).map((s) => s.t.id)).toEqual(['3', '1'])
    expect(totalPlays()).toBe(3)
  })

  it('artists and albums add up their songs', () => {
    recordPlay(a1, 1); recordPlay(a2, 2); recordPlay(b1, 3)
    expect(topArtists(5)).toEqual([
      expect.objectContaining({ artist: 'Lina Holm', plays: 2 }),
      expect.objectContaining({ artist: 'Oskar Berg', plays: 1 }),
    ])
    expect(topAlbums(5)[0]).toEqual(expect.objectContaining({ album: 'Kvällsljus', artist: 'Lina Holm', plays: 2 }))
  })

  it('recently played sorts by the last time a song played', () => {
    recordPlay(a1, 10); recordPlay(b1, 30); recordPlay(a2, 20)
    expect(recentlyPlayed(2).map((s) => s.t.id)).toEqual(['3', '2'])
  })

  it('the same album from two sources (or a downloaded copy) is one entry, shown with a cover when any of its songs has one (Jerry 2026-12-19)', () => {
    const nas = track('10', { sourceId: 'nas', artist: 'Bad Religion', album: 'Against the Grain', albumId: 'x1', coverId: undefined })
    const nas2 = track('11', { sourceId: 'nas', artist: 'Bad Religion', album: 'Against the Grain', albumId: 'x1', coverId: undefined })
    const jf = track('12', { sourceId: 'jf', artist: 'bad religion', album: 'Against The Grain ', albumId: 'y9', coverId: 'cov-y9' })
    recordPlay(nas, 1); recordPlay(nas, 2); recordPlay(nas2, 3); recordPlay(jf, 4)
    const top = topAlbums(5)
    expect(top).toHaveLength(1)
    expect(top[0]!.plays).toBe(4)
    // Representanten är en låt med omslag, så kortet får en bild.
    expect(top[0]!.seed.coverId).toBe('cov-y9')
    expect(top[0]!.seed.sourceId).toBe('jf')
  })

  it('nothing played: empty lists and zero', () => {
    expect(topTracks(5)).toEqual([])
    expect(topArtists(5)).toEqual([])
    expect(totalPlays()).toBe(0)
  })
})
