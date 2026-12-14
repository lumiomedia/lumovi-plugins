import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { SourceError } from '../../model'
import { _setOfflineFetchForTest, refreshMusicOffline } from '../../offline/music-offline'
import { setMusicSupporter } from '../../plus'
import { AlbumView } from '../album-view'
import { MusicHome } from '../music-home'
import { fakeClient } from './fake-client'

const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const pushLayer = () => () => {}

let items: Array<Record<string, unknown>> = []
let posted: Array<Record<string, unknown>> = []
let plus = true
beforeEach(() => {
  __resetScopedStorage()
  saveSource(SRC)
  items = []
  posted = []
  plus = true
  setMusicSupporter({ hasFeature: (id: string) => plus && id === 'musicOffline', subscribe: () => () => {}, status: async () => null })
  _setOfflineFetchForTest((async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') {
      const body = JSON.parse(String(init.body)) as Record<string, unknown>
      posted.push(body)
      const item = { id: `o${items.length + 1}`, key: body.key, file: `o${items.length + 1}.mp3`, status: 'queued', meta: body.meta }
      items.push(item)
      return { ok: true, status: 200, json: async () => ({ item }) }
    }
    return { ok: true, status: 200, json: async () => ({ items }) }
  }) as unknown as typeof fetch)
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _setOfflineFetchForTest(null); setMusicSupporter(undefined); vi.restoreAllMocks() })

describe('offline music in the album view', () => {
  it('Download queues every track; progress, then "Downloaded", removable from the … menu', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(await screen.findByTestId('music-download'))
    await waitFor(() => expect(posted).toHaveLength(3))
    await waitFor(() => expect(screen.getByTestId('music-download').textContent).toContain('0 of 3'))
    for (const i of items) i.status = 'done'
    await refreshMusicOffline()
    await waitFor(() => expect(screen.getByTestId('music-download-done').textContent).toContain('Downloaded'))
    fireEvent.click(screen.getByTestId('music-album-more'))
    expect(await screen.findByText('Remove download')).toBeTruthy()
  })

  it('music already on the device has no Download button', async () => {
    saveSource({ id: 'loc-1', kind: 'local', label: 'Musik', url: '/m', user: '' })
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="loc-1" platform="desktop" pushLayer={pushLayer} />)
    await screen.findByTestId('music-play-all')
    expect(screen.queryByTestId('music-download')).toBeNull()
  })

  it('without Plus the button says so and downloads nothing', async () => {
    plus = false
    _setClientFactoryForTest(() => fakeClient())
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    const btn = await screen.findByTestId('music-download')
    expect(btn.textContent).toContain('Plus')
    fireEvent.click(btn)
    expect(await screen.findByText(/Offline music is part of Lumovi Plus/)).toBeTruthy()
    expect(posted).toEqual([])
  })

  it('a downloaded album opens and plays without the server', async () => {
    const collection = { kind: 'album', id: 'a1', sourceId: 'src-1', title: 'Album a1', artist: 'Lina Holm' }
    items = [1, 2].map((n) => ({ id: `o${n}`, key: `music:src-1:${n}`, file: `o${n}.mp3`, status: 'done', meta: { kind: 'music', title: `Song ${n}`, artist: 'Lina Holm', album: 'Album a1', sourceId: 'src-1', trackId: String(n), track: n, position: n, collection } }))
    await refreshMusicOffline()
    _setClientFactoryForTest(() => fakeClient({ album: vi.fn(async () => { throw new SourceError('unreachable', 'x') }) }))
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="desktop" pushLayer={pushLayer} />)
    expect(await screen.findByText('Song 2')).toBeTruthy()
    expect(screen.getByText('Album a1')).toBeTruthy()
  })
})

describe('the Downloaded shelf on the music home', () => {
  it('shows downloaded albums, also when the server is down', async () => {
    const collection = { kind: 'album', id: 'a1', sourceId: 'src-1', title: 'Album a1', artist: 'Lina Holm' }
    items = [{ id: 'o1', key: 'music:src-1:1', file: 'o1.mp3', status: 'done', meta: { kind: 'music', title: 'Song 1', artist: 'Lina Holm', album: 'Album a1', sourceId: 'src-1', trackId: '1', position: 0, collection } }]
    _setClientFactoryForTest(() => fakeClient({ newestAlbums: vi.fn(async () => { throw new SourceError('unreachable', 'x') }) }))
    const openAlbum = vi.fn()
    render(<MusicHome platform="desktop" openAlbum={openAlbum} openPlaylist={() => {}} openSources={() => {}} />)
    expect(await screen.findByText('Downloaded')).toBeTruthy()
    fireEvent.click(await screen.findByTestId('music-offline-a1'))
    expect(openAlbum).toHaveBeenCalledWith(expect.objectContaining({ id: 'a1', sourceId: 'src-1', title: 'Album a1' }))
  })
})
