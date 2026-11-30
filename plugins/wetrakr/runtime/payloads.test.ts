import { describe, expect, it } from 'vitest'
import { buildScrobbleBody, buildTrackingBody } from './payloads'

const ev = (over = {}) => ({ action: 'start' as const, mediaType: 'movie' as const, tmdbId: '155', imdbId: 'tt0468569', season: null, episode: null, progress: 12.5, ...over })

describe('buildScrobbleBody', () => {
  it('film med tmdb och imdb', () => {
    expect(buildScrobbleBody(ev(), '0.1.0')).toEqual({ movie: { ids: { tmdb: 155, imdb: 'tt0468569' } }, progress: 12.5, app_version: '0.1.0' })
  })
  it('avsnitt: serien med id, avsnittet med säsong och nummer', () => {
    expect(buildScrobbleBody(ev({ mediaType: 'episode', tmdbId: '1399', imdbId: null, season: 1, episode: 2, progress: 50 }), '0.1.0'))
      .toEqual({ show: { ids: { tmdb: 1399 } }, episode: { season: 1, number: 2 }, progress: 50, app_version: '0.1.0' })
  })
  it('utan id, eller avsnitt utan säsong/nummer, blir null', () => {
    expect(buildScrobbleBody(ev({ tmdbId: null, imdbId: null }), '0.1.0')).toBeNull()
    expect(buildScrobbleBody(ev({ mediaType: 'episode', season: null, episode: 2 }), '0.1.0')).toBeNull()
  })
  it('progress hålls inom 0–100', () => {
    expect((buildScrobbleBody(ev({ progress: 140 }), 'v') as { progress: number }).progress).toBe(100)
    expect((buildScrobbleBody(ev({ progress: -3 }), 'v') as { progress: number }).progress).toBe(0)
  })
})

describe('buildTrackingBody', () => {
  it('avsnitt grupperas per serie och säsong i nästlad form; filmer platt', () => {
    const body = buildTrackingBody([
      { kind: 'episode', tmdbId: '1399', season: 1, episode: 1, status: 'watched', trackedAt: '2026-11-01T20:00:00.000Z' },
      { kind: 'episode', tmdbId: '1399', season: 1, episode: 2, status: 'watched', trackedAt: null },
      { kind: 'episode', tmdbId: '1399', season: 2, episode: 1, status: 'watched', trackedAt: '2026-11-02T20:00:00.000Z' },
      { kind: 'movie', tmdbId: '155', imdbId: 'tt0468569', status: 'watched', trackedAt: '2026-10-01T20:00:00.000Z' },
      { kind: 'movie', tmdbId: '27205', status: 'planning' },
      { kind: 'show', tmdbId: '1396', status: 'planning' },
    ])
    expect(body).toEqual({
      allow_rewatch: false,
      movies: [
        { ids: { tmdb: 155, imdb: 'tt0468569' }, status: 'watched', tracked_at: '2026-10-01T20:00:00.000Z' },
        { ids: { tmdb: 27205 }, status: 'planning' },
      ],
      shows: [
        { ids: { tmdb: 1399 }, seasons: [
          { number: 1, episodes: [
            { number: 1, status: 'watched', tracked_at: '2026-11-01T20:00:00.000Z' },
            { number: 2, status: 'watched', tracked_at_unknown: true },
          ] },
          { number: 2, episodes: [{ number: 1, status: 'watched', tracked_at: '2026-11-02T20:00:00.000Z' }] },
        ] },
        { ids: { tmdb: 1396 }, status: 'planning' },
      ],
    })
  })
  it('utan watched-poster skickas inget allow_rewatch; ogiltiga id hoppas över', () => {
    expect(buildTrackingBody([{ kind: 'movie', tmdbId: 'abc', status: 'planning' }, { kind: 'show', tmdbId: '5', status: 'planning' }]))
      .toEqual({ movies: [], shows: [{ ids: { tmdb: 5 }, status: 'planning' }] })
  })
})

describe('buildRemoveBody', () => {
  it('ingen datumuppgift och inget allow_rewatch — WeTrakr tar då bort den SENASTE playen', async () => {
    const { buildRemoveBody } = await import('./payloads')
    expect(buildRemoveBody([
      { kind: 'movie', tmdbId: '155', status: 'watched' },
      { kind: 'episode', tmdbId: '1399', season: 1, episode: 2, status: 'watched' },
      { kind: 'show', tmdbId: '1396', status: 'planning' },
    ])).toEqual({
      movies: [{ ids: { tmdb: 155 }, status: 'watched' }],
      shows: [
        { ids: { tmdb: 1399 }, seasons: [{ number: 1, episodes: [{ number: 2, status: 'watched' }] }] },
        { ids: { tmdb: 1396 }, status: 'planning' },
      ],
    })
  })
})
