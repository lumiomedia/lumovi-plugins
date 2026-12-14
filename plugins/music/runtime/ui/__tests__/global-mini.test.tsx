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

  it('shows on other pages while music plays, and steps aside while the music page is open', async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    expect(screen.getByTestId('music-global-mini').textContent).toContain('Song 1')
    const page = render(<MusicPage {...pageProps} />)
    await flush()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    page.unmount()
    await flush()
    expect(screen.getByTestId('music-global-mini')).toBeTruthy()
  })

  it('opening it goes to the music page with Now Playing up', async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    fireEvent.click(screen.getByTestId('music-mini-open'))
    expect(__openedBrowsePages).toEqual([{ pageId: 'music', params: { np: '1' } }])
  })

  it('play/pause works from the mini player', async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    expect(getPlayerSnapshot().playing).toBe(true)
    fireEvent.click(screen.getByTestId('music-mini-toggle'))
    await flush()
    expect(getPlayerSnapshot().playing).toBe(false)
  })

  it('unmounting (the plugin was turned off) stops the music and empties the queue', async () => {
    const { unmount } = render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    unmount()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(getPlayerSnapshot().playing).toBe(false)
  })

  it('on TV it is a quiet indicator that never takes remote focus', async () => {
    __setTvModeForTests(true)
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    const mini = screen.getByTestId('music-global-mini')
    expect(mini.textContent).toContain('Song 1')
    expect(mini.querySelector('[tabindex]')).toBeNull()
    expect(mini.getAttribute('tabindex')).toBeNull()
  })

  it('on TV the indicator follows the TV type scale and is black glass, not the old grey', async () => {
    // Mi Box 2026-12-13 (Jerry): "the mini player in the corner is tiny".
    __setTvModeForTests(true)
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    const mini = screen.getByTestId('music-global-mini')
    expect((screen.getByText('Song 1') as HTMLElement).style.fontSize).toBe('23px')
    expect(mini.style.background).toBe('rgba(8, 8, 10, 0.82)')
    expect(mini.style.minHeight).toBe('84px')
  })

  it('the TV mini player on the music page can be closed, which stops the music', async () => {
    __setTvModeForTests(true)
    render(<MusicPage {...pageProps} />)
    musicPlayer.play([track('1')], 0)
    await flush()
    const mini = await screen.findByTestId('music-mini')
    expect(mini.style.background).toBe('rgba(8, 8, 10, 0.82)')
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

  it('steps aside while a video is open, and comes back after', async () => {
    render(<GlobalMiniPlayer />)
    musicPlayer.play([track('1')], 0)
    await flush()
    document.documentElement.setAttribute('data-has-player-open', '')
    await flush()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    document.documentElement.removeAttribute('data-has-player-open')
    await flush()
    expect(screen.getByTestId('music-global-mini')).toBeTruthy()
  })
})
