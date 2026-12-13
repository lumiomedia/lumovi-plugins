import { afterEach, describe, expect, it, vi } from 'vitest'
import { fetchSpotifyPlaylist, _setImportFetchForTest } from '../spotify'

const ID = '37i9dQZF1DXcBWIGoYBM5M'
const answer = (status: number, body: unknown) => vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })) as unknown as typeof fetch
afterEach(() => _setImportFetchForTest(null))

describe('fetchSpotifyPlaylist', () => {
  it('asks the host for the playlist by its id — the link itself never leaves as an address to fetch', async () => {
    const f = answer(200, { configured: true, name: 'Road trip', image: 'https://i.scdn.co/image/x', total: 2, truncated: false, tracks: [
      { title: 'One', artists: ['A', 'B'], album: 'X', durationSec: 200 },
      { title: 'Two', artists: ['C'], album: 'Y', durationSec: 180.4 },
    ] })
    _setImportFetchForTest(f)
    const got = await fetchSpotifyPlaylist(`https://open.spotify.com/playlist/${ID}?si=abc`)
    expect(got).toEqual({ kind: 'ok', playlist: { name: 'Road trip', image: 'https://i.scdn.co/image/x', total: 2, truncated: false, tracks: [
      { title: 'One', artists: ['A', 'B'], album: 'X', durationSec: 200 },
      { title: 'Two', artists: ['C'], album: 'Y', durationSec: 180.4 },
    ] } })
    expect((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toBe(`/api/music/spotify/playlist?id=${ID}`)
  })

  it('a link that is not a Spotify playlist is refused before anything is sent', async () => {
    const f = answer(200, {})
    _setImportFetchForTest(f)
    expect(await fetchSpotifyPlaylist('https://open.spotify.com/album/abc')).toEqual({ kind: 'bad_link' })
    expect(f).not.toHaveBeenCalled()
  })

  it('tells apart: no Spotify keys in the app, a playlist that is private or gone, Spotify out of reach, and an older app', async () => {
    _setImportFetchForTest(answer(200, { configured: false }))
    expect(await fetchSpotifyPlaylist(`spotify:playlist:${ID}`)).toEqual({ kind: 'not_configured' })
    _setImportFetchForTest(answer(404, { error: 'not_found' }))
    expect(await fetchSpotifyPlaylist(`spotify:playlist:${ID}`)).toEqual({ kind: 'not_found' })
    _setImportFetchForTest(answer(502, { error: 'unreachable' }))
    expect(await fetchSpotifyPlaylist(`spotify:playlist:${ID}`)).toEqual({ kind: 'unreachable' })
    _setImportFetchForTest(answer(404, { error: 'route not found' }))
    expect(await fetchSpotifyPlaylist(`spotify:playlist:${ID}`)).toEqual({ kind: 'unsupported' })
    _setImportFetchForTest(vi.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch)
    expect(await fetchSpotifyPlaylist(`spotify:playlist:${ID}`)).toEqual({ kind: 'unreachable' })
  })

  it('songs without a title or an artist are dropped, and odd fields do not break it', async () => {
    _setImportFetchForTest(answer(200, { configured: true, name: 5, total: 'x', tracks: [{ title: '', artists: ['A'] }, { title: 'Ok', artists: [] }, { title: 'Fine', artists: ['A', 7], album: null, durationSec: 'x' }, null] }))
    const got = await fetchSpotifyPlaylist(`spotify:playlist:${ID}`)
    expect(got).toEqual({ kind: 'ok', playlist: { name: 'Playlist', total: 1, truncated: false, tracks: [{ title: 'Fine', artists: ['A'], album: '' }] } })
  })
})
