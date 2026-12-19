import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Profiler } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { MiniPlayer } from '../mini-player'
import { NowPlaying } from '../now-playing'
import { QueuePanel } from '../queue-panel'
import { MusicPage } from '../music-page'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const pushLayer = () => () => {}
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('mini player', () => {
  it('mini player hidden without current', () => {
    const { container } = render(<MiniPlayer platform="desktop" onOpen={() => {}} />)
    expect(container.innerHTML).toBe('')
  })

  it('mini player opens now playing', async () => {
    musicPlayer.play([track('1'), track('2')], 0, 'Kvällsljus')
    await flush()
    const onOpen = vi.fn()
    render(<MiniPlayer platform="desktop" onOpen={onOpen} />)
    expect(screen.getByText('Song 1')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-mini-open'))
    expect(onOpen).toHaveBeenCalled()
    fireEvent.click(screen.getByTestId('music-mini-next'))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
  })
})

describe('now playing', () => {
  it('repeat button cycles off→all→one', async () => {
    musicPlayer.play([track('1')], 0, 'Kvällsljus')
    await flush()
    render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} />)
    expect(screen.getByText('Song 1')).toBeTruthy()
    expect(screen.getAllByText(/Kvällsljus/).length).toBeGreaterThan(0)
    const btn = screen.getByTestId('music-np-repeat')
    fireEvent.click(btn); await flush()
    expect(getPlayerSnapshot().queue.repeat).toBe('all')
    expect(btn.getAttribute('aria-label')).toBe('Repeat all')
    fireEvent.click(btn); await flush()
    expect(getPlayerSnapshot().queue.repeat).toBe('one')
    fireEvent.click(btn); await flush()
    expect(getPlayerSnapshot().queue.repeat).toBe('off')
  })

  it('timeline arrow keys seek by 10 s', async () => {
    musicPlayer.play([track('1')], 0)
    await flush()
    const seek = vi.spyOn(musicPlayer, 'seek')
    render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} />)
    fireEvent.keyDown(screen.getByTestId('music-np-timeline'), { key: 'ArrowRight' })
    expect(seek).toHaveBeenCalledWith(10)
  })
})

describe('queue panel', () => {
  // Datorn och TV:n spelar vid klick och har resten i menyn (Jerry 2026-12-18); knapparna under raden finns på telefonen.
  it('queue select then up moves row (phone)', async () => {
    musicPlayer.play([track('1')], 0); for (const id of ['2', '3', '4']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    await flush()
    render(<QueuePanel platform="phone" onClose={() => {}} pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-queue-row-1'))
    fireEvent.click(screen.getByTestId('music-queue-up'))
    await flush()
    expect(getPlayerSnapshot().queue.upNext.map((t) => t.id)).toEqual(['3', '2', '4'])
  })

  // TV har inga knappar under raden längre (hållmenyn, Jerry 2026-12-18); telefonen behåller dem.
  it('moving a row keeps focus on the move button (phone)', async () => {
    musicPlayer.play([track('1')], 0); for (const id of ['2', '3', '4']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    await flush()
    render(<QueuePanel platform="phone" onClose={() => {}} pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-queue-row-2'))
    const up = screen.getByTestId('music-queue-up')
    up.focus()
    fireEvent.click(up)
    await flush()
    expect(getPlayerSnapshot().queue.upNext.map((t) => t.id)).toEqual(['2', '4', '3'])
    expect(up.isConnected).toBe(true)
    expect(document.activeElement).toBe(up)
    fireEvent.click(up)
    await flush()
    expect(getPlayerSnapshot().queue.upNext.map((t) => t.id)).toEqual(['4', '2', '3'])
    expect(document.activeElement).toBe(up)
  })

  it('queue remove drops row', async () => {
    musicPlayer.play([track('1')], 0); for (const id of ['2', '3']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    await flush()
    render(<QueuePanel platform="phone" onClose={() => {}} pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-queue-row-0'))
    fireEvent.click(screen.getByTestId('music-queue-remove'))
    await flush()
    expect(getPlayerSnapshot().queue.upNext.map((t) => t.id)).toEqual(['3'])
  })
})

describe('layers on the page', () => {
  it('now playing closes itself when the queue runs out', async () => {
    musicPlayer.play([track('1')], 0)
    await flush()
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    fireEvent.click(await screen.findByTestId('music-mini-open'))
    expect(await screen.findByTestId('music-now-playing')).toBeTruthy()
    act(() => musicPlayer.dispatch({ type: 'clear' }))
    await waitFor(() => expect(screen.queryByTestId('music-now-playing')).toBeNull())
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('desktop: Now Playing stands outside the page scroller, so scrolling over it never scrolls it away', async () => {
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    fireEvent.click(await screen.findByTestId('music-mini-open'))
    const np = await screen.findByTestId('music-now-playing')
    const scroller = document.querySelector('[data-music-scroll]')!
    expect(scroller).toBeTruthy()
    expect(scroller.contains(np)).toBe(false)
    expect(scroller.contains(screen.getByTestId('music-mini'))).toBe(true)
    const css = [...document.querySelectorAll('style')].map((el) => el.textContent ?? '').join('\n')
    expect(css).toContain('[data-music-unscaled="page"]>[data-music-scroll]')
    expect(css).toMatch(/\[data-music-unscaled="page"\]\{[^}]*overflow:hidden/)
  })

  it('desktop: the side panel closes and opens again (its own button, or the active tab)', async () => {
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    // Minispelarens Kö öppnar den dockade vyn med kön (omslaget öppnar coverflow).
    fireEvent.click(await screen.findByTestId('music-mini-queue'))
    expect(await screen.findByTestId('music-np-side')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-np-side-close'))
    expect(screen.queryByTestId('music-np-side')).toBeNull()
    expect(screen.queryByTestId('music-queue')).toBeNull()
    // Stängd: flikarna står kvar uppe till höger och öppnar panelen igen.
    fireEvent.click(screen.getByTestId('music-np-tab-queue'))
    expect(screen.getByTestId('music-np-side')).toBeTruthy()
    expect(screen.getByTestId('music-queue')).toBeTruthy()
    // Den aktiva fliken en gång till stänger också.
    fireEvent.click(screen.getByTestId('music-np-tab-queue'))
    expect(screen.queryByTestId('music-np-side')).toBeNull()
  })

  it('desktop: the mini player opens the cover flow, and its X goes to the album that plays', async () => {
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    fireEvent.click(await screen.findByTestId('music-mini-open'))
    expect((await screen.findByTestId('music-now-playing')).getAttribute('data-np-view')).toBe('flow')
    fireEvent.click(screen.getByTestId('music-np-close'))
    await waitFor(() => expect(screen.queryByTestId('music-now-playing')).toBeNull())
    expect(await screen.findByTestId('music-album-page')).toBeTruthy()
    expect(screen.getByTestId('music-mini')).toBeTruthy()
    // Spela på albumsidan stannar kvar på sidan (Jerry 2026-12-15): Spelas nu öppnas inte.
    fireEvent.click(await screen.findByTestId('music-play-all'))
    await flush()
    expect(screen.queryByTestId('music-now-playing')).toBeNull()
    expect(screen.getAllByTestId('music-album-page')).toHaveLength(1)
    fireEvent.click(screen.getByTestId('music-sub-back'))
    await waitFor(() => expect(screen.queryByTestId('music-album-page')).toBeNull())
  })

  it('desktop: Now Playing is one view with the queue beside it; Back closes it in one step', async () => {
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    await waitFor(() => expect(screen.getByTestId('music-mini-open')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-mini-queue'))
    expect(await screen.findByTestId('music-np-docked-left')).toBeTruthy()
    expect(screen.getByTestId('music-queue')).toBeTruthy()
    // Ingen lägesväljare (Omslag/Delad/Text) och ingen Klar-knapp på skrivbordet.
    expect(screen.queryByTestId('music-np-mode-split')).toBeNull()
    expect(screen.queryByTestId('music-queue-done')).toBeNull()
    fireEvent.click(screen.getByTestId('music-np-tab-lyrics'))
    expect(screen.queryByTestId('music-queue')).toBeNull()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await waitFor(() => expect(screen.queryByTestId('music-now-playing')).toBeNull())
  })
})

describe('playback error', () => {
  it('mini player shows a translated playback error', async () => {
    const audio = useFakeAudio()
    musicPlayer.play([track('1')], 0)
    await flush()
    audio.dispatchEvent(new Event('error'))
    await flush()
    render(<MiniPlayer platform="desktop" onOpen={() => {}} />)
    expect(screen.getByRole('alert').textContent).toBe('Couldn’t play the music. Check the source in Sources.')
  })
})

describe('TV and performance', () => {
  afterEach(() => __setTvModeForTests(false))

  it('queue panel does not re-render on time updates', async () => {
    const audio = useFakeAudio()
    musicPlayer.play([track('1')], 0); for (const id of ['2', '3']) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
    await flush()
    let commits = 0
    render(<Profiler id="q" onRender={() => { commits += 1 }}><QueuePanel platform="tv" onClose={() => {}} pushLayer={pushLayer} /></Profiler>)
    const before = commits
    for (let i = 1; i <= 5; i++) {
      audio.currentTime = i
      await act(async () => { audio.dispatchEvent(new Event('timeupdate')) })
    }
    expect(commits).toBe(before)
  })

  it('now playing traps TV focus on play/pause and gives it back on close', async () => {
    __setTvModeForTests(true)
    useFakeAudio()
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    render(<MusicPage pageId="music" onNavigate={vi.fn()} onOpenDetails={vi.fn()} />)
    const open = screen.getByTestId('music-mini-open')
    open.focus()
    fireEvent.click(open)
    const np = screen.getByTestId('music-now-playing')
    expect(np.hasAttribute('data-panel-root')).toBe(true)
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('music-np-toggle')))
    fireEvent.click(screen.getByTestId('music-np-close'))
    await waitFor(() => expect(screen.queryByTestId('music-now-playing')).toBeNull())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('music-mini-open')))
  })
})
