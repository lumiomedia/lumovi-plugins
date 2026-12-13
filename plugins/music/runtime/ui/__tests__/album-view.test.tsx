import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer } from '../../player/engine'
import { AlbumView } from '../album-view'
import { fakeClient, track } from './fake-client'

const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' }
const pushLayer = () => () => {}

beforeEach(() => { __resetScopedStorage(); saveSource(SRC) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); vi.restoreAllMocks() })

describe('AlbumView', () => {
  it('shows header and tracks', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    expect(screen.getByText('Album a1')).toBeTruthy()
    expect(screen.getByText('ALBUM')).toBeTruthy()
    expect(screen.getByText(/Lina Holm · 2024 · 3 songs · 10 min/)).toBeTruthy()
  })

  it('album click on track plays from that index', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-2'))
    expect(play).toHaveBeenCalledWith(expect.arrayContaining([expect.objectContaining({ id: '1' })]), 2, 'Album a1')
    fireEvent.click(screen.getByTestId('music-play-all'))
    expect(play).toHaveBeenLastCalledWith(expect.any(Array), 0, 'Album a1')
  })

  it('renders track without duration and cover', async () => {
    _setClientFactoryForTest(() => fakeClient({ album: vi.fn(async () => ({ album: { id: 'a9', sourceId: 'src-1', title: 'Bare', artist: 'X' }, tracks: [track('1', { durationSec: undefined, coverId: undefined })] })) }))
    render(<AlbumView kind="album" id="a9" sourceId="src-1" platform="phone" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 1')).toBeTruthy())
    expect(screen.getByTestId('music-track-0').textContent).toContain('–:–')
    expect(screen.getAllByTestId('music-cover-placeholder').length).toBeGreaterThan(0)
  })

  it('dots menu offers play next and enqueue', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const dispatch = vi.spyOn(musicPlayer, 'dispatch').mockImplementation(() => {})
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-dots-1'))
    const menu = await screen.findByTestId('tv-glass-menu')
    expect(menu.textContent).toContain('Play next')
    expect(menu.textContent).toContain('Add to queue')
    fireEvent.click(screen.getByText('Add to queue'))
    expect(dispatch).toHaveBeenCalledWith({ type: 'enqueue', track: expect.objectContaining({ id: '2' }) })
  })

  it('OK on the dots opens the menu without playing the row', async () => {
    _setClientFactoryForTest(() => fakeClient())
    const play = vi.spyOn(musicPlayer, 'play').mockImplementation(() => {})
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.keyDown(screen.getByTestId('music-track-dots-0'), { key: 'Enter' })
    expect(await screen.findByTestId('tv-glass-menu')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-track-dots-0'))
    expect(play).not.toHaveBeenCalled()
  })

  it('phone uses a bottom sheet for the menu', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-track-dots-0'))
    expect(await screen.findByTestId('music-track-sheet')).toBeTruthy()
    expect(screen.queryByTestId('tv-glass-menu')).toBeNull()
  })

  it('playlist loads through playlist()', async () => {
    const client = fakeClient()
    _setClientFactoryForTest(() => client)
    render(<AlbumView kind="playlist" id="p1" sourceId="src-1" platform="tv" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('PLAYLIST')).toBeTruthy())
    expect(client.playlist).toHaveBeenCalledWith('p1')
  })
})
