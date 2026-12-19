import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __openedBrowsePages, __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest, getPlayerSnapshot } from '../../player/engine'
import { GlobalMiniPlayer } from '../global-mini'
import { MusicPage } from '../music-page'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const pageProps = { pageId: 'music', onNavigate: () => {}, onOpenDetails: () => {} }

/** Värdens klocka lånar ut sitt hörn (`[data-tv-corner-slot]`), även på skrivbordet. */
function clockCorner(): HTMLElement {
  const slot = document.createElement('div')
  slot.setAttribute('data-tv-corner-slot', '')
  document.body.appendChild(slot)
  return slot
}
async function asPhone<T>(fn: () => Promise<T>): Promise<T> {
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
  try { return await fn() } finally { Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 }) }
}

beforeEach(() => {
  __resetScopedStorage()
  __openedBrowsePages.length = 0
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); __setTvModeForTests(false); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('global mini player', () => {
  it('keeps a radio topped up for as long as the plugin is on, and stops when it is switched off', async () => {
    const { startRadio } = await import('../../player/radio')
    const similar = vi.fn(async (id: string) => (id === '1' ? [track('2')] : [track('3')]))
    _setClientFactoryForTest(() => fakeClient({ similar }))
    const view = render(<GlobalMiniPlayer />)
    await startRadio(track('1'), 'Radio')
    await waitFor(() => expect(similar).toHaveBeenCalledWith('2', expect.any(Number)))
    view.unmount()
    similar.mockClear()
    await startRadio(track('1'), 'Radio')
    await new Promise((r) => setTimeout(r, 20))
    // Only the call that starts the radio: nobody is topping it up any more.
    expect(similar).toHaveBeenCalledTimes(1)
  })

  it('stays hidden while nothing is queued', () => {
    render(<GlobalMiniPlayer />)
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
  })

  it('desktop: shows in the clock corner on other pages, and steps aside while the music page is open', async () => {
    const slot = clockCorner()
    try {
      render(<GlobalMiniPlayer />)
      musicPlayer.play([track('1')], 0)
      await flush()
      expect(slot.querySelector('[data-testid="music-corner-sign"]')?.textContent).toContain('Song 1')
      const page = render(<MusicPage {...pageProps} />)
      await flush()
      expect(screen.queryByTestId('music-corner-sign')).toBeNull()
      page.unmount()
      await flush()
      expect(screen.getByTestId('music-corner-sign')).toBeTruthy()
    } finally { slot.remove() }
  })

  it('desktop: only where the clock is — no floating mini player on pages without a clock (Jerry 2026-12-14)', async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    expect(screen.queryByTestId('music-corner-sign')).toBeNull()
  })

  it('phone: opening it goes to the music page with Now Playing up', () => asPhone(async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    fireEvent.click(screen.getByTestId('music-mini-open'))
    expect(__openedBrowsePages).toEqual([{ pageId: 'music', params: { np: '1' } }])
  }))

  it('phone: play/pause works from the mini player', () => asPhone(async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    expect(getPlayerSnapshot().playing).toBe(true)
    fireEvent.click(screen.getByTestId('music-mini-toggle'))
    await flush()
    expect(getPlayerSnapshot().playing).toBe(false)
  }))

  it('phone: previous sits beside pause, and the cross closes the player without a trip to the music page', () => asPhone(async () => {
    musicPlayer.play([track('1'), track('2')], 1)
    await flush()
    render(<GlobalMiniPlayer />)
    fireEvent.click(screen.getByTestId('music-mini-prev'))
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    fireEvent.click(screen.getByTestId('music-mini-close'))
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
  }))

  it('leaving Music with the song paused shows no player elsewhere; leaving while it plays keeps it, also through a pause from there', () => asPhone(async () => {
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    act(() => { musicPlayer.pause() })
    const page = render(<MusicPage {...pageProps} />)
    render(<GlobalMiniPlayer />)
    await flush()
    page.unmount()
    await flush()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    // Samma sak, men med musiken igång när man går.
    const again = render(<MusicPage {...pageProps} />)
    await flush()
    act(() => { musicPlayer.toggle() })
    await flush()
    again.unmount()
    await flush()
    expect(screen.getByTestId('music-global-mini')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-mini-toggle'))
    await flush()
    expect(getPlayerSnapshot().playing).toBe(false)
    expect(screen.getByTestId('music-global-mini')).toBeTruthy()
  }))

  it('paused from the player outside Music: after the chosen time (5 min by default) it gives the place back to the clock', () => asPhone(async () => {
    const { setMiniIdle } = await import('../mini-idle')
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    vi.useFakeTimers()
    try {
      act(() => { musicPlayer.pause() })
      act(() => { vi.advanceTimersByTime(4 * 60_000) })
      expect(screen.getByTestId('music-global-mini')).toBeTruthy()
      act(() => { vi.advanceTimersByTime(61_000) })
      expect(screen.queryByTestId('music-global-mini')).toBeNull()
      // Spelar det igen kommer den tillbaka, och "Tills jag stänger den" tar bort gränsen.
      act(() => { setMiniIdle(0); musicPlayer.toggle() })
      await act(async () => { await vi.advanceTimersByTimeAsync(0) })
      expect(screen.getByTestId('music-global-mini')).toBeTruthy()
      act(() => { musicPlayer.pause() })
      act(() => { vi.advanceTimersByTime(60 * 60_000) })
      expect(screen.getByTestId('music-global-mini')).toBeTruthy()
    } finally { vi.useRealTimers() }
  }))

  it('desktop: paused outside Music, the clock corner goes back to the clock after the chosen time (Jerry 2026-12-19)', async () => {
    const slot = clockCorner()
    try {
      render(<GlobalMiniPlayer />)
      musicPlayer.play([track('1')], 0)
      await flush()
      expect(slot.querySelector('[data-testid="music-corner-sign"]')).toBeTruthy()
      vi.useFakeTimers()
      try {
        act(() => { musicPlayer.pause() })
        act(() => { vi.advanceTimersByTime(4 * 60_000) })
        expect(slot.querySelector('[data-testid="music-corner-sign"]')).toBeTruthy()
        act(() => { vi.advanceTimersByTime(61_000) })
        expect(slot.querySelector('[data-testid="music-corner-sign"]')).toBeNull()
      } finally { vi.useRealTimers() }
    } finally { slot.remove() }
  })

  it('desktop: counts wall-clock time, so a Mac that slept (timers stand still) still gives the corner back as soon as the window shows again', async () => {
    const slot = clockCorner()
    try {
      render(<GlobalMiniPlayer />)
      musicPlayer.play([track('1')], 0)
      await flush()
      vi.useFakeTimers()
      try {
        act(() => { musicPlayer.pause() })
        // Datorn sov: klockan gick sex minuter men inga timers hann gå.
        vi.setSystemTime(Date.now() + 6 * 60_000)
        expect(slot.querySelector('[data-testid="music-corner-sign"]')).toBeTruthy()
        act(() => { document.dispatchEvent(new Event('visibilitychange')) })
        expect(slot.querySelector('[data-testid="music-corner-sign"]')).toBeNull()
      } finally { vi.useRealTimers() }
    } finally { slot.remove() }
  })

  it('unmounting (the plugin was turned off) stops the music and empties the queue', async () => {
    const { unmount } = render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    unmount()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(getPlayerSnapshot().playing).toBe(false)
  })

  it('TV: only where the clock is — nothing on pages without a clock (Jerry 2026-12-14)', async () => {
    __setTvModeForTests(true)
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    expect(screen.queryByTestId('music-corner-sign')).toBeNull()
  })

  it('the TV mini player on the music page can be closed, which stops the music', async () => {
    __setTvModeForTests(true)
    render(<MusicPage {...pageProps} />)
    musicPlayer.play([track('1')], 0)
    await flush()
    const mini = await screen.findByTestId('music-mini')
    expect(mini.hasAttribute('data-music-mini-bar')).toBe(true)
    fireEvent.click(screen.getByTestId('music-mini-close'))
    await flush()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(screen.queryByTestId('music-mini')).toBeNull()
  })

  it('on a phone it sits above the Live TV tab bar when one is shown', async () => {
    Object.defineProperty(window, 'innerWidth', { configurable: true, value: 390 })
    try {
      render(<GlobalMiniPlayer />)
      musicPlayer.play([track('1')], 0)
      await flush()
      expect(screen.getByTestId('music-global-mini').querySelector('style')?.textContent).toContain('var(--lumio-phone-tab-bar')
      // Live TV-ramens flikrad (värden skriver dess höjd) — annars hamnade spelaren bakom den.
      expect(screen.getByTestId('music-global-mini').querySelector('style')?.textContent).toContain('var(--library-frame-inset-bottom')
    } finally {
      Object.defineProperty(window, 'innerWidth', { configurable: true, value: 1024 })
    }
  })

  it('steps aside while a video is open, and comes back after', () => asPhone(async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    document.documentElement.setAttribute('data-has-player-open', '')
    await flush()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    document.documentElement.removeAttribute('data-has-player-open')
    await flush()
    expect(screen.getByTestId('music-global-mini')).toBeTruthy()
  }))
})
