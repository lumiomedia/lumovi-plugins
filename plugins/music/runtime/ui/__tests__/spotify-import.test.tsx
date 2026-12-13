import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _setImportFetchForTest } from '../../import/spotify'
import { listLocalPlaylists } from '../../playlists/local-playlists'
import { SpotifyImport } from '../spotify-import'
import { fakeClient, track } from './fake-client'

const LINK = 'https://open.spotify.com/playlist/37i9dQZF1DXcBWIGoYBM5M'
const host = (status: number, body: unknown) => _setImportFetchForTest(vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })) as unknown as typeof fetch)
const PLAYLIST = { configured: true, name: 'Road trip', total: 2, truncated: false, tracks: [
  { title: 'Song 1', artists: ['Lina Holm'], album: 'Kvällsljus', durationSec: 198 },
  { title: 'Nowhere To Be Found', artists: ['Someone Else'], album: 'X', durationSec: 200 },
] }

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async (q: string) => ({ albums: [], tracks: q.includes('Song 1') ? [track('1')] : [] })) }))
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _setImportFetchForTest(null); __setTvModeForTests(false) })

const fetchPlaylist = async () => {
  fireEvent.change(screen.getByTestId('music-import-link'), { target: { value: LINK } })
  fireEvent.click(screen.getByTestId('music-import-fetch'))
  await screen.findByText('Road trip')
}

describe('Spotify import', () => {
  it('fetch, preview, match, and a playlist of the songs that were found', async () => {
    host(200, PLAYLIST)
    const onCreated = vi.fn()
    render(<SpotifyImport platform="desktop" onCreated={onCreated} />)
    await fetchPlaylist()
    expect(screen.getByText('2 songs')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-import-match'))
    expect(await screen.findByText('1 of 2 found in your library')).toBeTruthy()
    // What is missing is listed, so the user knows what to look for.
    expect(screen.getByText('Not in your library')).toBeTruthy()
    expect(screen.getByText('Nowhere To Be Found')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-import-create'))
    const saved = listLocalPlaylists()
    expect(saved.length).toBe(1)
    expect(saved[0]!.title).toBe('Road trip')
    expect(saved[0]!.origin).toBe('spotify')
    expect(saved[0]!.tracks.map((t) => t.id)).toEqual(['1'])
    expect(onCreated).toHaveBeenCalledWith(saved[0]!.id)
  })

  it('nothing found: says so, and offers no empty playlist', async () => {
    host(200, { ...PLAYLIST, tracks: [PLAYLIST.tracks[1]] })
    render(<SpotifyImport platform="desktop" onCreated={() => {}} />)
    await fetchPlaylist()
    fireEvent.click(screen.getByTestId('music-import-match'))
    expect(await screen.findByText('None of the songs are in your library')).toBeTruthy()
    expect(screen.queryByTestId('music-import-create')).toBeNull()
  })

  it('each failure has its own words', async () => {
    render(<SpotifyImport platform="desktop" onCreated={() => {}} />)
    fireEvent.change(screen.getByTestId('music-import-link'), { target: { value: 'https://open.spotify.com/album/x' } })
    fireEvent.click(screen.getByTestId('music-import-fetch'))
    expect((await screen.findByRole('alert')).textContent).toBe('That is not a link to a Spotify playlist')
    for (const [status, body, words] of [
      [200, { configured: false }, 'Add your Spotify client ID and secret in the app’s settings to import playlists'],
      [404, { error: 'not_found' }, 'Playlist not found. Only public playlists can be imported.'],
      [502, { error: 'unreachable' }, 'Can’t reach Spotify'],
      [404, { error: 'route not found' }, 'This needs a newer version of the app'],
    ] as const) {
      host(status, body)
      fireEvent.change(screen.getByTestId('music-import-link'), { target: { value: LINK } })
      fireEvent.click(screen.getByTestId('music-import-fetch'))
      await waitFor(() => expect(screen.getByRole('alert').textContent).toBe(words))
    }
  })

  it('matching can be cancelled and started again', async () => {
    host(200, PLAYLIST)
    let release: () => void = () => {}
    _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async () => { await new Promise<void>((r) => { release = r }); return { albums: [], tracks: [track('1')] } }) }))
    render(<SpotifyImport platform="desktop" onCreated={() => {}} />)
    await fetchPlaylist()
    fireEvent.click(screen.getByTestId('music-import-match'))
    expect(await screen.findByTestId('music-import-progress')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-import-cancel'))
    release()
    // Back at the preview, ready to go again.
    expect(await screen.findByTestId('music-import-match')).toBeTruthy()
    expect(screen.queryByTestId('music-import-create')).toBeNull()
  })

  it('on TV the link field and buttons use the TV sizes', async () => {
    __setTvModeForTests(true)
    render(<SpotifyImport platform="tv" onCreated={() => {}} />)
    const field = screen.getByTestId('music-import-link')
    expect(field.style.height).toBe('72px')
    expect(field.style.fontSize).toBe('23px')
    expect(screen.getByTestId('music-import-fetch').style.minHeight).toBe('56px')
    expect(screen.getByTestId('music-import').style.margin).toBe('auto')
  })
})
