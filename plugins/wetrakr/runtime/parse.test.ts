import { describe, expect, it } from 'vitest'
import { normalizePlaybackRow } from '../../_shared/tracker-kit/playback'
import { idsOf, parseAccount, parseActivities, parseHistoryPage, parseJournal, parsePlanningPage, toPlaybackRows } from './parse'

// Exempelsvaren ur api.wetrakr.com-referensen (2026-11-30), förkortade.
const ACTIVITIES = {
  all: '2026-09-22T10:09:59.528Z',
  journal_visible_until: '2026-09-22T10:09:54.000Z',
  movies: { all: '2026-09-22T01:18:05.815Z', last_tracking_planning_at: '2026-09-18T10:58:46.273Z', last_tracking_watched_at: '2026-09-22T01:18:05.815Z', last_tracking_removed_at: '2026-09-03T09:12:00.000Z', last_playback_at: '2026-09-20T20:00:00.000Z' },
  shows: { all: '2026-09-14T22:03:00.000Z', last_tracking_planning_at: '2026-08-20T08:00:00.000Z', last_tracking_watched_at: '2026-05-11T20:30:00.000Z', last_tracking_removed_at: '2026-02-27T10:00:00.000Z' },
  episodes: { all: '2026-09-17T07:53:26.540Z', last_tracking_watched_at: '2026-09-17T07:53:26.540Z', last_playback_at: '2026-09-21T21:00:00.000Z' },
}
const JOURNAL = {
  retention_days: 30,
  visible_until: '2026-09-26T09:12:40.000Z',
  journal: [
    { entry_id: 'a', category: 'planning', status: 'removed', action_at: '2026-09-26T08:14:02.311Z', type: 'movie', id: 126, title: 'The Dark Knight', ids: { tmdb: 155, imdb: 'tt0468569' } },
    { entry_id: 'b', category: 'watched', status: 'added', action_at: '2026-09-26T08:14:02.311Z', type: 'movie', id: 126, ids: { tmdb: 155, imdb: 'tt0468569' }, play_id: 'p1', watched_at: '2026-09-25T21:10:00.000Z' },
    { entry_id: 'c', category: 'watched', status: 'removed', action_at: '2026-09-26T09:02:40.090Z', type: 'episode', id: 62085, ids: { tmdb: 62085, imdb: 'tt0959621' }, media_id: 1396, season_id: 3572, season_number: 1, number: 1, play_id: 'p0' },
    { entry_id: 'd', category: 'comments', status: 'added', action_at: '2026-09-26T09:07:30.502Z', type: 'comment', id: 80112 },
  ],
}

describe('idsOf', () => {
  it('tar platta, sträng- och nästlade id', () => {
    expect(idsOf({ tmdb: 155, imdb: 'tt0468569' })).toEqual({ tmdbId: '155', imdbId: 'tt0468569' })
    expect(idsOf({ tmdb: '155' })).toEqual({ tmdbId: '155', imdbId: null })
    expect(idsOf({ tmdb: { id: 155 }, imdb: { id: 'tt0468569' } })).toEqual({ tmdbId: '155', imdbId: 'tt0468569' })
    expect(idsOf(null)).toEqual({ tmdbId: null, imdbId: null })
  })
})

describe('parseActivities', () => {
  it('senaste stämpeln per synkdel', () => {
    expect(parseActivities(ACTIVITIES)).toEqual({
      all: '2026-09-22T10:09:59.528Z',
      watched: '2026-09-22T01:18:05.815Z',
      planning: '2026-09-18T10:58:46.273Z',
      removed: '2026-09-03T09:12:00.000Z',
      playing: '2026-09-21T21:00:00.000Z',
      journalVisibleUntil: '2026-09-22T10:09:54.000Z',
    })
  })
  it('skräp ger nollvärden', () => {
    expect(parseActivities(null).watched).toBeNull()
  })
})

describe('parseJournal', () => {
  it('filmer och avsnitt; avsnitt bär seriens WeTrakr-id, inte dess TMDb-id', () => {
    const j = parseJournal(JOURNAL)
    expect(j.visibleUntil).toBe('2026-09-26T09:12:40.000Z')
    expect(j.expired).toBe(false)
    expect(j.entries.map((e) => e.entryId)).toEqual(['a', 'b', 'c'])
    expect(j.entries[1]).toEqual({ entryId: 'b', category: 'watched', status: 'added', type: 'movie', tmdbId: '155', imdbId: 'tt0468569', showWtId: null, season: null, episode: null, watchedAt: '2026-09-25T21:10:00.000Z', title: '', at: '2026-09-26T08:14:02.311Z' })
    expect(j.entries[2]).toMatchObject({ type: 'episode', showWtId: 1396, season: 1, episode: 1, status: 'removed' })
  })
  it('JOURNAL_EXPIRED', () => {
    expect(parseJournal({ error: 'JOURNAL_EXPIRED', message: 'too old' }).expired).toBe(true)
  })
})

describe('parseHistoryPage', () => {
  it('kompakta rader: filmer på film-id, avsnitt på seriens id', () => {
    const rows = parseHistoryPage([
      { type: 'movie', id: 126, ids: { tmdb: 155, imdb: 'tt0468569' }, play_id: 'p1', watched_at: '2026-09-25T21:10:00.000Z' },
      { type: 'episode', id: 5092071, ids: { tmdb: 5119022 }, show_id: 1333953, show_ids: { tmdb: 245318, imdb: 'tt31137273' }, season_number: 1, number: 1, play_id: 'p2', watched_at: '2026-09-15T21:09:53.772Z' },
      { type: 'episode', id: 9, ids: {}, show_id: 7, season_number: 1, number: 2, watched_at: null, watched_at_unknown: true },
    ])
    expect(rows).toEqual([
      { kind: 'movie', tmdbId: '155', imdbId: 'tt0468569', showWtId: null, season: null, episode: null, watchedAt: '2026-09-25T21:10:00.000Z' },
      { kind: 'episode', tmdbId: '245318', imdbId: 'tt31137273', showWtId: 1333953, season: 1, episode: 1, watchedAt: '2026-09-15T21:09:53.772Z' },
      { kind: 'episode', tmdbId: null, imdbId: null, showWtId: 7, season: 1, episode: 2, watchedAt: null },
    ])
  })
})

describe('parsePlanningPage', () => {
  it('filmer och serier i bevakningslistan', () => {
    expect(parsePlanningPage([
      { type: 'movie', id: 126, ids: { tmdb: 155, imdb: 'tt0468569' }, status: 'planning', title: 'The Dark Knight' },
      { type: 'show', id: 1391953, ids: { tmdb: 1396 }, status: 'planning' },
    ])).toEqual([
      { kind: 'movie', wtId: 126, tmdbId: '155', imdbId: 'tt0468569', title: 'The Dark Knight' },
      { kind: 'show', wtId: 1391953, tmdbId: '1396', imdbId: null, title: '' },
    ])
  })
})

describe('toPlaybackRows', () => {
  it('pausade titlar i Trakts form som tracker-kitet förstår', () => {
    const movies = [{ id: 1053809, type: 'movie', title: 'Pizza Movie', ids: { tmdb: 1053809 }, runtime: 98, playback: { status: 'paused', progress_percent: 7, runtime_seconds: 5880, tracked_at: '2026-08-15T21:31:34.956Z' } }]
    const episodes = [{ id: 1, type: 'episode', season_number: 2, number: 3, show: { id: 9, title: 'Show', ids: { tmdb: 1396 } }, playback: { status: 'paused', progress_percent: 41.5, runtime_seconds: 2700, tracked_at: '2026-09-01T20:00:00.000Z' } }]
    const rows = toPlaybackRows(movies, episodes).map((r) => normalizePlaybackRow(r as never))
    expect(rows[0]).toMatchObject({ type: 'movie', progress: 7, paused_at: '2026-08-15T21:31:34.956Z', movie: { ids: { tmdb: 1053809 } } })
    expect(rows[1]).toMatchObject({ type: 'episode', progress: 41.5, show: { ids: { tmdb: 1396 } }, episode: { season: 2, number: 3 } })
  })
  it('rader utan förlopp eller utan tmdb hoppas över', () => {
    expect(toPlaybackRows([{ id: 1, ids: {}, playback: { progress_percent: 10 } }, { id: 2, ids: { tmdb: 5 } }], [])).toEqual([])
  })
})

describe('parseAccount', () => {
  it('användarnamn och kontonyckel', () => {
    expect(parseAccount({ id: 44, info: { username: 'walter' } })).toEqual({ username: 'walter', accountKey: '44', plan: null })
    expect(parseAccount(null)).toEqual({ username: null, accountKey: null, plan: null })
  })
})

describe('parseAccount: plan (VIP-grinden, steg 2)', () => {
  it('läser kontots plan', () => {
    expect(parseAccount({ id: 44, plan: 'vip', info: { username: 'walter' } })).toMatchObject({ plan: 'vip' })
    expect(parseAccount({ id: 44, info: { username: 'walter' } })).toMatchObject({ plan: null })
  })
})
