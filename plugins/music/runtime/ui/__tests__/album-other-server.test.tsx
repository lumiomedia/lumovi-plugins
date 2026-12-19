import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _resetSourceHealthForTest, _setSourceDeadlineForTest, isSourceDown, withSourceDeadline } from '../../sources/deadline'
import { SourceError } from '../../model'
import { AlbumView } from '../album-view'
import { Cover } from '../cover'
import { _resetTwinsForTest } from '../../library/twins'
import { album, fakeClient, track } from './fake-client'

/*
  Jerry 2026-12-19 (skrivbordet): två servrar med samma skivor, jobbet onåbart
  hemifrån. Albumet sa "Can't reach the server" och omslagen stod tomma, fast
  hemmaservern hade samma album.
*/
const WORK = { id: 'work', kind: 'subsonic' as const, label: 'Work', url: 'http://work.example:4533', user: 'u' }
const HOME = { id: 'home', kind: 'subsonic' as const, label: 'Home', url: 'http://home.local:4533', user: 'u' }
const pushLayer = () => () => {}
const never = (): Promise<never> => new Promise(() => {})

beforeEach(() => { __resetScopedStorage(); saveSource(WORK); saveSource(HOME); _setSourceDeadlineForTest(20); _resetTwinsForTest() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _setSourceDeadlineForTest(null); _resetSourceHealthForTest(); vi.restoreAllMocks() })

const clients = (workAlbum: () => Promise<never>) => {
  const homeCopy = album('h1', { sourceId: 'home', title: 'Against the Grain', artist: 'Bad Religion' })
  const home = fakeClient({
    search: vi.fn(async () => ({ albums: [album('h0', { sourceId: 'home', title: 'Against the Grain Live', artist: 'Someone Else' }), homeCopy], tracks: [] })),
    album: vi.fn(async () => ({ album: homeCopy, tracks: [track('1', { sourceId: 'home', title: 'Modern Man' })] })),
  })
  const work = fakeClient({ album: vi.fn(workAlbum), search: vi.fn(never) })
  _setClientFactoryForTest((s) => (s.id === 'home' ? home : work))
  return { home, work }
}

describe('an album whose server does not answer', () => {
  it('opens from the other server that has the same album (title and artist), instead of "Can\'t reach the server"', async () => {
    const { home } = clients(never)
    render(<AlbumView kind="album" id="w1" sourceId="work" hint={{ title: 'Against the Grain', artist: 'Bad Religion' }} platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Modern Man')).toBeTruthy())
    expect(home.album).toHaveBeenCalledWith('h1')
    expect(screen.queryByText('Can’t reach the server')).toBeNull()
  })

  it('a server that refuses at once falls back the same way', async () => {
    clients(async () => { throw new SourceError('unreachable', 'down') })
    render(<AlbumView kind="album" id="w1" sourceId="work" hint={{ title: 'Against the Grain', artist: 'Bad Religion' }} platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Modern Man')).toBeTruthy())
  })

  it('still says it cannot reach the server when no other server has the album', async () => {
    const { home } = clients(never)
    ;(home.search as ReturnType<typeof vi.fn>).mockResolvedValue({ albums: [], tracks: [] })
    render(<AlbumView kind="album" id="w1" sourceId="work" hint={{ title: 'Against the Grain', artist: 'Bad Religion' }} platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Can’t reach the server')).toBeTruthy())
  })
})

describe('a cover whose server is down', () => {
  it('draws the placeholder at once instead of an image that never arrives', async () => {
    _setClientFactoryForTest(() => fakeClient())
    await expect(withSourceDeadline(never(), 'work')).rejects.toThrow()
    expect(isSourceDown('work')).toBe(true)
    render(<><Cover sourceId="work" coverId="c1" title="Against the Grain" size={100} /><div data-testid="ok"><Cover sourceId="home" coverId="c2" title="Fine" size={100} /></div></>)
    expect(screen.getAllByTestId('music-cover-placeholder')).toHaveLength(1)
    expect(screen.getByTestId('ok').querySelector('img')).toBeTruthy()
  })
})
