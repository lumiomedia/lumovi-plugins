import { describe, expect, it, vi } from 'vitest'
import type { Track } from '../../model'
import { matchPlaylist, normalizeTitle, pickMatch, spotifyPlaylistId, type WantedTrack } from '../match'

const cand = (id: string, title: string, artist: string, durationSec?: number, extra: Partial<Track> = {}): Track => ({ id, sourceId: 'src-1', title, artist, album: 'X', ...(durationSec !== undefined ? { durationSec } : {}), ...extra })
const want = (title: string, artists: string[], durationSec = 200): WantedTrack => ({ title, artists, album: 'Any', durationSec })

describe('spotifyPlaylistId', () => {
  it('reads the id from the links people paste', () => {
    const id = '37i9dQZF1DXcBWIGoYBM5M'
    expect(spotifyPlaylistId(`https://open.spotify.com/playlist/${id}`)).toBe(id)
    expect(spotifyPlaylistId(`https://open.spotify.com/playlist/${id}?si=abc123&pt=x`)).toBe(id)
    expect(spotifyPlaylistId(`https://open.spotify.com/intl-sv/playlist/${id}`)).toBe(id)
    expect(spotifyPlaylistId(`  spotify:playlist:${id}  `)).toBe(id)
    expect(spotifyPlaylistId(`open.spotify.com/playlist/${id}`)).toBe(id)
    expect(spotifyPlaylistId(`https://open.spotify.com/user/jerry/playlist/${id}`)).toBe(id)
  })
  it('refuses everything that is not a playlist', () => {
    for (const bad of ['', 'hello', 'https://open.spotify.com/album/1DFixLWuPkv3KT3TnV35m3', 'https://open.spotify.com/track/abc', 'https://example.com/playlist/37i9dQZF1DXcBWIGoYBM5M', 'https://open.spotify.com/playlist/../../x']) {
      expect(spotifyPlaylistId(bad)).toBeNull()
    }
  })
})

describe('normalizeTitle', () => {
  it('ignores case, accents, punctuation and the notes labels add', () => {
    expect(normalizeTitle('Déjà Vu')).toBe('deja vu')
    expect(normalizeTitle('Don’t Stop Me Now - Remastered 2011')).toBe('dont stop me now')
    expect(normalizeTitle('Heroes (2017 Remaster)')).toBe('heroes')
    expect(normalizeTitle('Lose Yourself [From "8 Mile" Soundtrack]')).toBe('lose yourself')
    expect(normalizeTitle('Stay (feat. Mikky Ekko)')).toBe('stay')
    expect(normalizeTitle('Song 2 - Single Version')).toBe('song 2')
    expect(normalizeTitle('Mr. Brightside')).toBe('mr brightside')
  })
  it('keeps what makes two recordings different', () => {
    expect(normalizeTitle('Hurt (Live)')).toBe('hurt live')
    expect(normalizeTitle('Layla - Acoustic')).toBe('layla acoustic')
    expect(normalizeTitle('One More Time (Radio Edit)')).toBe('one more time radio edit')
  })
})

describe('pickMatch: artist + title + length within 3 s', () => {
  it('finds the song among look-alikes', () => {
    const got = pickMatch(want('Heroes - 2017 Remaster', ['David Bowie'], 371), [
      cand('1', 'Heroes', 'The Wallflowers', 371),
      cand('2', 'Heroes', 'David Bowie', 210),
      cand('3', '"Heroes"', 'David Bowie', 372),
    ])
    expect(got?.id).toBe('3')
  })
  it('any of the artists may be the one the library lists', () => {
    expect(pickMatch(want('Stay', ['Rihanna', 'Mikky Ekko'], 240), [cand('1', 'Stay', 'Mikky Ekko', 241)])?.id).toBe('1')
    expect(pickMatch(want('Stay', ['Rihanna', 'Mikky Ekko'], 240), [cand('1', 'Stay', 'Rihanna feat. Mikky Ekko', 240)])?.id).toBe('1')
  })
  it('more than 3 s apart is another recording', () => {
    expect(pickMatch(want('Hurt', ['Johnny Cash'], 218), [cand('1', 'Hurt', 'Johnny Cash', 222)])).toBeNull()
    expect(pickMatch(want('Hurt', ['Johnny Cash'], 218), [cand('1', 'Hurt', 'Johnny Cash', 221)])?.id).toBe('1')
  })
  it('a candidate without a known length still counts when title and artist agree', () => {
    expect(pickMatch(want('Hurt', ['Johnny Cash'], 218), [cand('1', 'Hurt', 'Johnny Cash')])?.id).toBe('1')
  })
  it('but one with the right length wins over one without', () => {
    expect(pickMatch(want('Hurt', ['Johnny Cash'], 218), [cand('1', 'Hurt', 'Johnny Cash'), cand('2', 'Hurt', 'Johnny Cash', 218)])?.id).toBe('2')
  })
  it('the closest length wins among several', () => {
    expect(pickMatch(want('Hurt', ['Johnny Cash'], 218), [cand('1', 'Hurt', 'Johnny Cash', 220), cand('2', 'Hurt', 'Johnny Cash', 218)])?.id).toBe('2')
  })
  it('a live take is not the studio song', () => {
    expect(pickMatch(want('Hurt', ['Johnny Cash'], 218), [cand('1', 'Hurt (Live)', 'Johnny Cash', 218)])).toBeNull()
  })
  it('nothing to pick from, nothing picked', () => {
    expect(pickMatch(want('Hurt', ['Johnny Cash']), [])).toBeNull()
  })
})

describe('matchPlaylist', () => {
  const wanted = [want('One', ['A'], 100), want('Two', ['B'], 100), want('Three', ['C'], 100)]
  const search = (found: Record<string, Track[]>) => vi.fn(async (query: string) => found[query] ?? [])

  it('searches by artist and title, keeps the order, and lists what is missing', async () => {
    const s = search({ 'A One': [cand('1', 'One', 'A', 100)], 'C Three': [cand('3', 'Three', 'C', 101)] })
    const progress: number[] = []
    const got = await matchPlaylist(wanted, [s], { onProgress: (done) => progress.push(done) })
    expect(got.found.map((t) => t.id)).toEqual(['1', '3'])
    expect(got.missing.map((t) => t.title)).toEqual(['Two'])
    expect(s.mock.calls.map((c) => c[0])).toEqual(['A One', 'B Two', 'C Three'])
    expect(progress[progress.length - 1]).toBe(3)
  })

  it('the first source that has the song wins; later sources are only asked for what is still missing', async () => {
    const first = search({ 'A One': [cand('1', 'One', 'A', 100)] })
    const second = search({ 'A One': [cand('9', 'One', 'A', 100, { sourceId: 'src-2' })], 'B Two': [cand('2', 'Two', 'B', 100, { sourceId: 'src-2' })] })
    const got = await matchPlaylist(wanted, [first, second])
    expect(got.found.map((t) => `${t.sourceId}:${t.id}`)).toEqual(['src-1:1', 'src-2:2'])
    expect(second.mock.calls.map((c) => c[0])).toEqual(['B Two', 'C Three'])
  })

  it('a source that fails for one song does not stop the import', async () => {
    const flaky = vi.fn(async (q: string) => { if (q === 'A One') throw new Error('timeout'); return q === 'B Two' ? [cand('2', 'Two', 'B', 100)] : [] })
    const got = await matchPlaylist(wanted, [flaky])
    expect(got.found.map((t) => t.id)).toEqual(['2'])
    expect(got.missing.map((t) => t.title)).toEqual(['One', 'Three'])
  })

  it('can be cancelled: what was found so far is returned, marked as cancelled', async () => {
    const abort = new AbortController()
    const s = vi.fn(async (q: string) => { if (q === 'B Two') abort.abort(); return q === 'A One' ? [cand('1', 'One', 'A', 100)] : [] })
    const got = await matchPlaylist(wanted, [s], { signal: abort.signal })
    expect(got.cancelled).toBe(true)
    expect(got.found.map((t) => t.id)).toEqual(['1'])
    expect(s.mock.calls.length).toBeLessThan(3)
  })

  it('the same library song is not added twice when the playlist repeats a track', async () => {
    const s = search({ 'A One': [cand('1', 'One', 'A', 100)] })
    const got = await matchPlaylist([want('One', ['A'], 100), want('One', ['A'], 100)], [s])
    expect(got.found.map((t) => t.id)).toEqual(['1'])
    expect(got.missing).toEqual([])
  })
})
