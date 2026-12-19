import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { createLocalPlaylist, getLocalPlaylist, listLocalPlaylists } from '../../playlists/local-playlists'
import { TrackList } from '../sections/songs-page'
import { NowPlaying } from '../now-playing'
import { QueuePanel } from '../queue-panel'
import { SearchResults } from '../music-home'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const pick = async (label: string) => { const menus = await screen.findAllByTestId('music-glass-menu'); fireEvent.click(within(menus.at(-1)!).getByText(label)) }

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('add to playlist wherever a song is (Jerry 2026-12-17: "överallt där en låt finns")', () => {
  it('Songs and artist top songs: a visible button on each row makes a new list from the song', async () => {
    render(<TrackList tracks={[track('1'), track('2')]} platform="desktop" label="Songs" />)
    fireEvent.click(screen.getByTestId('music-song-2-playlist'))
    await pick('New playlist…')
    fireEvent.click(await screen.findByTestId('music-new-playlist-save'))
    await waitFor(() => expect(listLocalPlaylists().map((p) => p.title)).toEqual(['Song 2']))
  })

  it('search results: the same button adds to a list of your own', async () => {
    const id = createLocalPlaylist('Mine', [track('9')])
    render(<SearchResults results={{ albums: [], tracks: [track('3')] }} loading={false} phone={false} coverSize={140} openAlbum={() => {}} />)
    fireEvent.click(screen.getByTestId('music-search-track-3-playlist'))
    await pick('Mine')
    await waitFor(() => expect(getLocalPlaylist(id)!.tracks.map((t) => t.id)).toEqual(['9', '3']))
  })

  it('Now Playing: a button beside the heart', async () => {
    musicPlayer.play([track('5'), track('6')], 0)
    await flush()
    render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} />)
    fireEvent.click(screen.getByTestId('music-np-playlist'))
    await pick('New playlist…')
    fireEvent.click(await screen.findByTestId('music-new-playlist-save'))
    await waitFor(() => expect(listLocalPlaylists()[0]!.tracks.map((t) => t.id)).toEqual(['5']))
  })

  it('the queue: a button on each row', async () => {
    musicPlayer.play([track('7')], 0); for (const id of ['8']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    await flush()
    render(<QueuePanel platform="desktop" onClose={() => {}} pushLayer={() => () => {}} />)
    fireEvent.click(screen.getByTestId('music-queue-row-0-playlist'))
    await pick('New playlist…')
    fireEvent.click(await screen.findByTestId('music-new-playlist-save'))
    await waitFor(() => expect(listLocalPlaylists()[0]!.tracks.map((t) => t.id)).toEqual(['8']))
  })

  it('on TV the row has no button; holding it offers Add to playlist (Jerry 2026-12-18)', async () => {
    render(<TrackList tracks={[track('1')]} platform="tv" label="Songs" />)
    expect(screen.queryByTestId('music-song-1-playlist')).toBeNull()
    fireEvent.contextMenu(screen.getByTestId('music-song-1'))
    expect(within(await screen.findByTestId('tv-glass-menu')).getByText('Add to playlist')).toBeTruthy()
  })

  it('a new playlist gets the name you type; cancel makes nothing', async () => {
    render(<TrackList tracks={[track('1')]} platform="desktop" label="Songs" />)
    fireEvent.click(screen.getByTestId('music-song-1-playlist'))
    await pick('New playlist…')
    fireEvent.click(await screen.findByTestId('music-new-playlist-cancel'))
    expect(listLocalPlaylists()).toHaveLength(0)
    fireEvent.click(screen.getByTestId('music-song-1-playlist'))
    await pick('New playlist…')
    fireEvent.change(await screen.findByTestId('music-new-playlist-name'), { target: { value: 'Nattlistan' } })
    fireEvent.click(screen.getByTestId('music-new-playlist-save'))
    expect(listLocalPlaylists().map((p) => p.title)).toEqual(['Nattlistan'])
  })
})
