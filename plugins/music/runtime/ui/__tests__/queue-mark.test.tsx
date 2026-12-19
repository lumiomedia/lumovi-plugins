import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { TrackList } from '../sections/songs-page'
import { QueuePanel } from '../queue-panel'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const pushLayer = () => () => {}
const menuLabels = async () => [...within(await screen.findByTestId('tv-glass-menu')).getAllByRole('button')].map((b) => b.textContent)

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

/*
  Jerry 2026-12-19: "när låt läggs till i kö vill jag ha en ikon bredvid
  tidsstämpeln, så ser man att den redan är tillagd. Longpress på en sån ska
  visa ta bort från kö." Gäller alla enheter.
*/
describe('queued songs are marked in song lists', () => {
  for (const platform of ['tv', 'desktop', 'phone'] as const) {
    it(`${platform}: a song the user queued shows the queue mark; album songs do not`, () => {
      act(() => { musicPlayer.play([track('1'), track('2'), track('3')], 0, 'Album') })
      act(() => { musicPlayer.dispatch({ type: 'enqueue', track: track('3') }) })
      render(<TrackList tracks={[track('2'), track('3')]} platform={platform} label="Songs" />)
      expect(within(screen.getByTestId('music-song-3')).queryByTestId('music-queued-mark')).toBeTruthy()
      expect(within(screen.getByTestId('music-song-2')).queryByTestId('music-queued-mark')).toBeNull()
    })
  }

  it('the hold menu of a queued song offers Remove from queue instead of Add to queue', async () => {
    act(() => { musicPlayer.play([track('1'), track('2')], 0, 'Album') })
    act(() => { musicPlayer.dispatch({ type: 'enqueue', track: track('2') }) })
    render(<TrackList tracks={[track('2')]} platform="tv" label="Songs" pushLayer={pushLayer} />)
    fireEvent.contextMenu(screen.getByTestId('music-song-2'))
    const labels = await menuLabels()
    expect(labels).toContain('Remove from queue')
    expect(labels).not.toContain('Add to queue')
    fireEvent.click(within(screen.getByTestId('tv-glass-menu')).getByText('Remove from queue'))
    expect(getPlayerSnapshot().queue.upNext.some((t) => t.queued)).toBe(false)
  })
})

describe('the queue page shows only what the user queued', () => {
  it('playing an album leaves the queue empty, with a message in the middle', () => {
    act(() => { musicPlayer.play([track('1'), track('2'), track('3')], 0, 'Album') })
    render(<QueuePanel platform="tv" page onClose={() => {}} pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-queue-empty')).toBeTruthy()
    expect(screen.queryByTestId('music-queue-row-0')).toBeNull()
    expect(screen.queryByTestId('music-queue-clear')).toBeNull()
  })

  it('a queued song is listed; the album rest is not', () => {
    act(() => { musicPlayer.play([track('1'), track('2'), track('3')], 0, 'Album') })
    act(() => { musicPlayer.dispatch({ type: 'enqueue', track: track('9') }) })
    render(<QueuePanel platform="desktop" page onClose={() => {}} pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-queue-row-0').textContent).toContain('Song 9')
    expect(screen.queryByTestId('music-queue-row-1')).toBeNull()
    expect(screen.queryByTestId('music-queue-empty')).toBeNull()
    // Sidan har sin egen rubrik och ingen Klar-knapp; den som spelas hör till Spelas nu.
    expect(screen.queryByTestId('music-queue-done')).toBeNull()
    expect(screen.queryByTestId('music-queue-current')).toBeNull()
  })
})

describe('the list inside Now Playing shows what is playing (Jerry 2026-12-19: "Playing ska visa albumet som spelas, låtar")', () => {
  it.each(['tv', 'desktop'] as const)('%s: the playing song first, then the rest of the album; no empty note, no Clear without own songs', (platform) => {
    act(() => { musicPlayer.play([track('1'), track('2'), track('3')], 0, 'Album') })
    render(<QueuePanel platform={platform} docked onClose={() => {}} pushLayer={pushLayer} />)
    const current = screen.getByTestId('music-queue-current')
    expect(current.textContent).toContain('Song 1')
    expect(current.getAttribute('data-playing')).toBe('1')
    expect(screen.getByTestId('music-queue-row-0').textContent).toContain('Song 2')
    expect(screen.getByTestId('music-queue-row-1').textContent).toContain('Song 3')
    expect(screen.queryByTestId('music-queue-empty')).toBeNull()
    expect(screen.queryByTestId('music-queue-clear')).toBeNull()
  })

  it('a song you queued stands first, and pressing an album row jumps to that song', () => {
    act(() => { musicPlayer.play([track('1'), track('2'), track('3')], 0, 'Album') })
    act(() => { musicPlayer.dispatch({ type: 'enqueue', track: track('9') }) })
    render(<QueuePanel platform="tv" docked onClose={() => {}} pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-queue-row-0').textContent).toContain('Song 9')
    expect(screen.getByTestId('music-queue-clear')).toBeTruthy()
    act(() => { screen.getByTestId('music-queue-row-2').click() })
    expect(getPlayerSnapshot().queue.current?.id).toBe('3')
  })
})
