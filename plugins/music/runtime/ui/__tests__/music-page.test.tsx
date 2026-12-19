import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests, BROWSE_BACK_EVENT, TV_SCENE_BOX_ATTR, TV_SCENE_PHONE_ATTR } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { track } from './fake-client'
import { useFakeAudio } from './player-fixture'
import { MusicPage } from '../music-page'
import { requestNowPlaying } from '../music-nav'
import { setNpStartMode } from '../np-start-mode'
import { fakeClient } from './fake-client'

const props = { pageId: 'music', onNavigate: vi.fn(), onOpenDetails: vi.fn() }

/** Källor nås via källmenyn på hemmet (en knapp i stället för en rad chips). */
async function openSourcesPage() {
  fireEvent.click(await screen.findByTestId('music-source-menu'))
  fireEvent.click(await screen.findByText('Manage sources'))
}

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest(); __setTvModeForTests(false) })

describe('MusicPage on the phone', () => {
  function renderInPhoneBox(extra: Record<string, unknown> = {}) {
    const box = document.createElement('div')
    box.setAttribute(TV_SCENE_BOX_ATTR, '1')
    box.setAttribute(TV_SCENE_PHONE_ATTR, '1')
    document.body.appendChild(box)
    return render(<MusicPage {...props} {...extra} />, { container: box })
  }

  it('scrolls by itself inside the host box and ends above the Live TV tab bar', async () => {
    renderInPhoneBox()
    await waitFor(() => expect(document.querySelector('[data-music-root]')?.getAttribute('data-lt-phone')).toBe('1'))
    const css = document.querySelector('style[data-music-phone-layout]')?.textContent ?? ''
    expect(css).toContain('[data-music-root][data-lt-phone="1"]{height:100%;overflow-y:auto;box-sizing:border-box;padding-bottom:max(var(--library-frame-inset-bottom, 0px), var(--lumio-phone-tab-bar, 0px)')
  })

  it('the phone page starts below the system status bar, and nothing scrolls in under it', async () => {
    renderInPhoneBox()
    await waitFor(() => expect(document.querySelector('[data-music-root]')?.getAttribute('data-lt-phone')).toBe('1'))
    const css = document.querySelector('style[data-music-phone-layout]')?.textContent ?? ''
    const guard = 'max(env(safe-area-inset-top, 0px), var(--android-inset-top, 0px))'
    // Samma mått som Live TV:s telefongren (MT.SAFE_TOP_GUARD): env() ensam ger 0 i Android-webviewen.
    expect(css).toContain(`padding-top:${guard}`)
    expect(css).toContain(`[data-music-status-scrim]{position:fixed;top:0;left:0;right:0;height:${guard}`)
    expect(css).toContain(`[data-music-sub-back]{top:calc(12px + ${guard}) !important}`)
    expect(css).toContain(`[data-music-np-top]{top:calc(12px + ${guard}) !important}`)
    expect(document.querySelector('[data-music-status-scrim]')).toBeTruthy()
  })

  it('the document behind the phone page cannot be scrolled (it carried the mini player and the tab bar up with it)', async () => {
    const sdk = await import('@/lib/plugin-sdk')
    const lock = vi.spyOn(sdk, 'lockBodyScroll')
    const unlock = vi.spyOn(sdk, 'unlockBodyScroll')
    const view = renderInPhoneBox()
    await waitFor(() => expect(lock).toHaveBeenCalledTimes(1))
    expect(unlock).not.toHaveBeenCalled()
    view.unmount()
    expect(unlock).toHaveBeenCalledTimes(1)
    lock.mockRestore(); unlock.mockRestore()
  })

  it('the phone page keeps room for the mini player at the end, so the last row can always be scrolled past it', async () => {
    renderInPhoneBox()
    await waitFor(() => expect(document.querySelector('[data-music-root]')?.getAttribute('data-lt-phone')).toBe('1'))
    const room = document.querySelector<HTMLElement>('[data-music-mini-room]')!
    expect(room.style.height).toBe('84px')
    // Utan flexShrink 0 kläms luften ihop till ingenting i den rullande flexkolumnen.
    expect(room.style.flexShrink).toBe('0')
  })

  it('the phone mini player has previous and a cross inside Music too', async () => {
    useFakeAudio()
    renderInPhoneBox()
    await waitFor(() => expect(document.querySelector('[data-music-root]')?.getAttribute('data-lt-phone')).toBe('1'))
    act(() => { musicPlayer.play([track('1'), track('2')], 1) })
    await screen.findByTestId('music-mini')
    expect(screen.getByTestId('music-mini-prev')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-mini-close'))
    await waitFor(() => expect(screen.queryByTestId('music-mini')).toBeNull())
  })

  it('the phone takes the colour of the album that plays: the blurred cover behind the page and in the status strip', async () => {
    useFakeAudio()
    renderInPhoneBox()
    await waitFor(() => expect(document.querySelector('[data-music-root]')?.getAttribute('data-lt-phone')).toBe('1'))
    act(() => { musicPlayer.play([track('1', { coverId: 'al-playing' })], 0) })
    const backdrop = await screen.findByTestId('music-phone-backdrop')
    const layer = backdrop.firstElementChild as HTMLElement
    expect(layer.style.backgroundImage).toContain('al-playing')
    // Samma recept som Spelas nu:s bakgrund.
    expect(layer.style.filter).toContain('blur(110px)')
    expect(layer.style.opacity).toBe('0.9')
    expect((document.querySelector('[data-music-status-scrim]')!.firstElementChild as HTMLElement).style.backgroundImage).toContain('al-playing')
  })

  it('phone: Back on a sub page is the round arrow from the drawing, without a label', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    renderInPhoneBox({ params: { album: 'a1', source: 'src-1' } })
    const back = await screen.findByTestId('music-sub-back')
    expect(back.textContent).toBe('')
    expect(back.style.width).toBe('44px')
    expect(back.style.height).toBe('44px')
    expect(back.getAttribute('aria-label')).toBe('Back')
  })

  it('the phone mini player sits above the tab bar', async () => {
    useFakeAudio()
    renderInPhoneBox()
    await waitFor(() => expect(document.querySelector('[data-music-root]')?.getAttribute('data-lt-phone')).toBe('1'))
    act(() => { musicPlayer.play([track('1')], 0) })
    const mini = await waitFor(() => { const m = screen.getByTestId('music-mini'); return m })
    expect(mini.hasAttribute('data-music-mini-phone')).toBe(true)
    const css = document.querySelector('style[data-music-phone-layout]')?.textContent ?? ''
    expect(css).toContain('[data-music-mini-phone]{bottom:calc(8px + max(var(--library-frame-inset-bottom, 0px)')
  })
})

describe('MusicPage', () => {
  it('opens an album and Back returns home', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-album-a1'))
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
  })

  it('TV: full screen from an album follows the setting, Cover by default — even after Split was picked last time (Jerry 2026-12-18)', async () => {
    __setTvModeForTests(true)
    try {
      musicPlayer.play([track('9')], 0, 'Other')
      render(<MusicPage {...props} />)
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      fireEvent.click(screen.getByTestId('music-album-a1'))
      fireEvent.click(await screen.findByTestId('music-album-fullscreen'))
      fireEvent.click(await screen.findByTestId('music-np-mode-split'))
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      fireEvent.click(await screen.findByTestId('music-album-fullscreen'))
      await waitFor(() => expect(screen.getByTestId('music-np-mode-cover').getAttribute('aria-checked')).toBe('true'))
      cleanup()
      setNpStartMode('split')
      render(<MusicPage {...props} />)
      fireEvent.click(await screen.findByTestId('music-album-a1'))
      fireEvent.click(await screen.findByTestId('music-album-fullscreen'))
      await waitFor(() => expect(screen.getByTestId('music-np-mode-split').getAttribute('aria-checked')).toBe('true'))
    } finally { __setTvModeForTests(false) }
  })

  it('Back on the home view is left to the host', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  describe('Back on the home view on TV leaves the page (never the side menu)', () => {
    const backs = vi.fn()
    beforeEach(() => { backs.mockClear(); __setTvModeForTests(true); window.addEventListener(BROWSE_BACK_EVENT, backs) })
    afterEach(() => window.removeEventListener(BROWSE_BACK_EVENT, backs))

    it('the Back key asks the host to go back and is not passed on', async () => {
      render(<MusicPage {...props} />)
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      window.dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(true)
      expect(backs).toHaveBeenCalledTimes(1)
    })

    it("the Android remote's Back (the host asking for its menu) goes back instead of opening the menu", async () => {
      render(<MusicPage {...props} />)
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      const hostMenu = vi.fn()
      window.addEventListener('lumio-tv-open-menu', hostMenu)
      window.dispatchEvent(new CustomEvent('lumio-tv-open-menu'))
      window.removeEventListener('lumio-tv-open-menu', hostMenu)
      expect(hostMenu).not.toHaveBeenCalled()
      expect(backs).toHaveBeenCalledTimes(1)
    })

    it('with an album open, Back closes the album first and stays on the page', async () => {
      render(<MusicPage {...props} />)
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      fireEvent.click(screen.getByTestId('music-album-a1'))
      await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      expect(backs).not.toHaveBeenCalled()
    })

    it('opened from Live TV, Back returns to Live TV', async () => {
      const { announcePlugin } = await import('../../../../_shared/plugin-presence')
      announcePlugin('com.lumio.live-tv')
      const onNavigate = vi.fn()
      render(<MusicPage {...props} onNavigate={onNavigate} params={{ from: 'live-tv-browse' }} />)
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
      expect(onNavigate).toHaveBeenCalledWith({ pageId: 'live-tv-browse' })
      expect(backs).not.toHaveBeenCalled()
    })
  })

  it('after a new source is added the page goes straight to the music, not back to the list of sources', async () => {
    // Mi Box 2026-12-13 (Jerry): the source was saved but the page stayed on Sources —
    // "an in-between state"; one had to leave Music and come back to see the albums.
    __resetScopedStorage()
    const { _setHostFetchForTest } = await import('../../sources/host-credentials')
    _setHostFetchForTest((async () => ({ ok: true, status: 200, json: async () => ({}) })) as unknown as typeof globalThis.fetch)
    try {
      render(<MusicPage {...props} />)
      fireEvent.click(await screen.findByTestId('music-empty-sources'))
      fireEvent.click(await screen.findByTestId('music-src-add'))
      fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: 'http://nas.local:4533' } })
      fireEvent.change(screen.getByTestId('music-src-user'), { target: { value: 'jerry' } })
      fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: 'pw' } })
      fireEvent.click(screen.getByTestId('music-src-save'))
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      expect(screen.queryByTestId('music-sources')).toBeNull()
      // And Back from there is "leave", not "back into Sources": the layer is gone.
      const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
      window.dispatchEvent(ev)
      expect(ev.defaultPrevented).toBe(false)
    } finally {
      _setHostFetchForTest(null)
    }
  })

  it('editing a source stays on Sources', async () => {
    const { _setHostFetchForTest } = await import('../../sources/host-credentials')
    _setHostFetchForTest((async () => ({ ok: true, status: 200, json: async () => ({}) })) as unknown as typeof globalThis.fetch)
    try {
      render(<MusicPage {...props} />)
      await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
      await openSourcesPage()
      fireEvent.click(await screen.findByTestId('music-src-edit-src-1'))
      fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: 'Renamed' } })
      fireEvent.click(screen.getByTestId('music-src-save'))
      expect(await screen.findByText('Renamed')).toBeTruthy()
      expect(screen.getByTestId('music-sources')).toBeTruthy()
    } finally {
      _setHostFetchForTest(null)
    }
  })

  it('Sources leads to the Spotify import, and Back returns to Sources', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    await openSourcesPage()
    fireEvent.click(await screen.findByTestId('music-open-import'))
    expect(await screen.findByTestId('music-import')).toBeTruthy()
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await waitFor(() => expect(screen.getByTestId('music-sources')).toBeTruthy())
    expect(screen.queryByTestId('music-import')).toBeNull()
  })

  it('a sub page has a visible Back button on the desktop that goes one step back', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    expect(screen.queryByTestId('music-sub-back')).toBeNull()
    await openSourcesPage()
    fireEvent.click(await screen.findByTestId('music-open-import'))
    fireEvent.click(screen.getByTestId('music-sub-back'))
    await waitFor(() => expect(screen.getByTestId('music-sources')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-sub-back'))
    await waitFor(() => expect(screen.queryByTestId('music-sources')).toBeNull())
    expect(screen.queryByTestId('music-sub-back')).toBeNull()
  })

  it('the album starts below the floating Back button on the desktop, so the button never sits on the cover', async () => {
    render(<MusicPage {...props} />)
    fireEvent.click(await screen.findByTestId('music-album-a1'))
    const page = await screen.findByTestId('music-album-page')
    expect(page.style.paddingTop).toBe('84px')
  })

  it('on the TV the remote Back does it, so no Back button on the page', async () => {
    __setTvModeForTests(true)
    render(<MusicPage {...props} />)
    await openSourcesPage()
    await waitFor(() => expect(screen.getByTestId('music-sources')).toBeTruthy())
    expect(screen.queryByTestId('music-sub-back')).toBeNull()
  })

  it('desktop draws in real pixels inside the host scene box: the root takes the scale back and scrolls itself', async () => {
    render(<MusicPage {...props} />)
    const root = document.querySelector<HTMLElement>('[data-music-root]')!
    expect(root.getAttribute('data-music-unscaled')).toBe('page')
    const css = [...document.querySelectorAll('style')].map((el) => el.textContent ?? '').join('\n')
    expect(css).toContain('[data-tv-scene-box="1"] [data-music-unscaled="page"]')
    expect(css).toContain('scale(calc(1 / var(--tv-scene-box-scale, 1)))')
    expect(css).toContain('width:var(--tv-scene-box-vw)')
    // Indraget för menyn ligger redan i värdens <main>; sidan lägger inte på det igen.
    expect(root.style.position).not.toBe('fixed')
  })

  it('TV keeps the scene as it is: no unscaling', async () => {
    __setTvModeForTests(true)
    render(<MusicPage {...props} />)
    expect(document.querySelector('[data-music-root]')!.hasAttribute('data-music-unscaled')).toBe(false)
  })

  it('marks its root for the shared focus styles', () => {
    const { container } = render(<MusicPage {...props} />)
    expect(container.querySelector('[data-live-tv-tv-root][data-music-root]')).not.toBeNull()
  })

  it('Sources opens settings; Back closes the form before the page', async () => {
    render(<MusicPage {...props} />)
    await openSourcesPage()
    await waitFor(() => expect(screen.getByTestId('music-sources')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-src-add'))
    expect(screen.getByTestId('music-src-form')).toBeTruthy()
    const back = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    back()
    await waitFor(() => expect(screen.queryByTestId('music-src-form')).toBeNull())
    expect(screen.getByTestId('music-sources')).toBeTruthy()
    back()
    await waitFor(() => expect(screen.queryByTestId('music-sources')).toBeNull())
  })

  it('a link with np=1 opens Now Playing when something is queued', async () => {
    useFakeAudio()
    musicPlayer.play([track('1')], 0)
    render(<MusicPage {...props} params={{ np: '1' }} />)
    await waitFor(() => expect(screen.getByTestId('music-now-playing')).toBeTruthy())
  })

  it('a link with np=1 but nothing queued just shows the home view', async () => {
    render(<MusicPage {...props} params={{ np: '1' }} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    expect(screen.queryByTestId('music-now-playing')).toBeNull()
  })

  it('a link to an album opens it, and Back returns home', async () => {
    render(<MusicPage {...props} params={{ album: 'a1', source: 'src-1' }} />)
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
  })

  it('a link to a playlist opens it', async () => {
    render(<MusicPage {...props} params={{ playlist: 'p1', source: 'src-1' }} />)
    await waitFor(() => expect(screen.getByText('Song 1')).toBeTruthy())
  })
})

describe('MusicPage with its own menu', () => {
  afterEach(async () => { const nav = await import('../music-nav'); nav._resetMusicNavForTest() })

  it('shows the section the menu picked, and a pick closes an open album', async () => {
    const nav = await import('../music-nav')
    act(() => nav.setMusicFrameActive(true))
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-album-a1'))
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    act(() => nav.setMusicSection('playlists'))
    await waitFor(() => expect(screen.getByTestId('music-section-playlists')).toBeTruthy())
    expect(screen.queryByText('Song 3')).toBeNull()
  })

  it('a section keeps its place after an album: Back returns to the loaded list, not a fresh load', async () => {
    const nav = await import('../music-nav')
    const { album } = await import('./fake-client')
    const albums = vi.fn(async () => [album('z1', { title: 'Zebra' })])
    _setClientFactoryForTest(() => fakeClient({ albums }))
    act(() => nav.setMusicFrameActive(true))
    render(<MusicPage {...props} />)
    act(() => nav.setMusicSection('albums'))
    fireEvent.click(await screen.findByTestId('music-album-z1'))
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    await waitFor(() => expect(screen.queryByText('Song 3')).toBeNull())
    expect(screen.getByTestId('music-album-z1')).toBeTruthy()
    expect(albums).toHaveBeenCalledTimes(1)
  })

  it('the menu Queue opens the queue page, not Now Playing, also while an album plays (Jerry 2026-12-19: "queue hoppade till playing, det ska den inte")', async () => {
    useFakeAudio()
    const nav = await import('../music-nav')
    nav._resetMusicNavForTest()
    const seen: boolean[] = []
    const Probe = () => { seen.push(nav.useMusicQueuePageOpen()); return null }
    render(<><MusicPage {...props} /><Probe /></>)
    act(() => { musicPlayer.play([track('1'), track('2')], 0) })
    act(() => nav.requestMusicQueue())
    const page = await screen.findByTestId('music-queue-page')
    expect(screen.queryByTestId('music-now-playing')).toBeNull()
    // Albumets låtar är inte köade: bara beskedet.
    expect(page.querySelector('[data-testid="music-queue-empty"]')).toBeTruthy()
    await waitFor(() => expect(seen[seen.length - 1]).toBe(true))
    // Något man själv köat står på sidan, utan att man lämnar den.
    act(() => { musicPlayer.dispatch({ type: 'enqueue', track: track('9') }) })
    await waitFor(() => expect(page.querySelector('[data-testid="music-queue-row-0"]')?.textContent).toContain('Song 9'))
    expect(page.querySelector('[data-testid="music-queue-empty"]')).toBeNull()
    // Ett annat val i menyn lämnar sidan, och Kö är inte längre posten man står i.
    act(() => nav.setMusicSection('albums'))
    await waitFor(() => expect(screen.queryByTestId('music-queue-page')).toBeNull())
    await waitFor(() => expect(seen[seen.length - 1]).toBe(false))
    nav._resetMusicNavForTest()
  })

  it('Queue from inside Now Playing closes the player and lands on the queue page', async () => {
    useFakeAudio()
    const nav = await import('../music-nav')
    nav._resetMusicNavForTest()
    render(<MusicPage {...props} />)
    act(() => { musicPlayer.play([track('1'), track('2')], 0) })
    act(() => nav.requestNowPlaying(true))
    await screen.findByTestId('music-now-playing')
    act(() => nav.requestMusicQueue())
    await screen.findByTestId('music-queue-page')
    await waitFor(() => expect(screen.queryByTestId('music-now-playing')).toBeNull())
    nav._resetMusicNavForTest()
  })

  it('remembers where it was opened from, and a section in the link opens it', async () => {
    const nav = await import('../music-nav')
    render(<MusicPage {...props} params={{ from: 'live-tv-browse', section: 'stats' }} />)
    expect(nav.getMusicNav().from).toBe('live-tv-browse')
    await waitFor(() => expect(screen.getByTestId('music-section-stats')).toBeTruthy())
  })

  it('with the menu, home has no search field or sources button (they live in the menu)', async () => {
    const nav = await import('../music-nav')
    act(() => nav.setMusicFrameActive(true))
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    expect(screen.queryByTestId('music-search')).toBeNull()
    expect(screen.queryByTestId('music-source-menu')).toBeNull()
  })

  it('without the menu, home keeps them as today', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-search')).toBeTruthy())
    expect(screen.getByTestId('music-source-menu')).toBeTruthy()
  })

  it('TV: Back on a section goes home first, then leaves', async () => {
    __setTvModeForTests(true)
    const nav = await import('../music-nav')
    const onNavigate = vi.fn()
    render(<MusicPage {...props} onNavigate={onNavigate} params={{ from: 'live-tv-browse' }} />)
    act(() => nav.setMusicSection('stats'))
    await waitFor(() => expect(screen.getByTestId('music-section-stats')).toBeTruthy())
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    await waitFor(() => expect(nav.getMusicNav().section).toBe('home'))
    expect(onNavigate).not.toHaveBeenCalled()
  })

  it('TV: Back with focus in the menu runs only the menu Back, not the page Back too', async () => {
    __setTvModeForTests(true)
    const nav = await import('../music-nav')
    const { MusicFrame } = await import('../music-frame')
    const { announcePlugin } = await import('../../../../_shared/plugin-presence')
    announcePlugin('com.lumio.live-tv')
    const onNavigate = vi.fn()
    render(<><MusicFrame platform="tv" onNavigate={onNavigate} onExit={vi.fn()} onInset={vi.fn()} /><MusicPage {...props} onNavigate={onNavigate} params={{ from: 'live-tv-browse' }} /></>)
    act(() => nav.setMusicSection('albums'))
    await waitFor(() => expect(screen.getByTestId('music-section-albums')).toBeTruthy())
    const item = screen.getByTestId('music-rail-albums')
    act(() => { item.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    expect(onNavigate).toHaveBeenCalledTimes(1)
    expect(onNavigate).toHaveBeenCalledWith({ pageId: 'live-tv-browse' })
    expect(nav.getMusicNav().section).toBe('albums')
  })

  it('TV: Back on home after opening from the Live TV library frame leaves through the host, never to a missing page', async () => {
    __setTvModeForTests(true)
    const backs = vi.fn()
    window.addEventListener(BROWSE_BACK_EVENT, backs)
    const onNavigate = vi.fn()
    render(<MusicPage {...props} onNavigate={onNavigate} params={{ from: 'live-tv-library' }} />)
    act(() => { window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })) })
    window.removeEventListener(BROWSE_BACK_EVENT, backs)
    expect(onNavigate).not.toHaveBeenCalled()
    expect(backs).toHaveBeenCalledTimes(1)
  })
})

describe('the Playing item in the side menu (Jerry 2026-12-17: "händer inget när jag trycker på den")', () => {
  useFakeAudio()
  it('on TV it opens Now Playing and puts focus on play/pause; the hero request without it still only opens on the desktop', async () => {
    __setTvModeForTests(true)
    musicPlayer.play([track('1'), track('2')], 0)
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    act(() => requestNowPlaying(false))
    expect(screen.queryByTestId('music-now-playing')).toBeNull()
    act(() => requestNowPlaying(true))
    await waitFor(() => expect(screen.getByTestId('music-now-playing')).toBeTruthy())
    await waitFor(() => expect(document.activeElement).toBe(screen.getByTestId('music-np-toggle')))
  })
})

describe('every music page starts at the top (Jerry 2026-12-18: "gick in på songs, hamnade långt ner")', () => {
  it('switching section scrolls the page and the host scroller back up', async () => {
    const { setMusicSection } = await import('../music-nav')
    const scroller = document.createElement('div')
    scroller.setAttribute('data-scroll', '')
    document.body.appendChild(scroller)
    render(<MusicPage {...props} />, { container: scroller })
    await act(async () => { setMusicSection('home') })
    const root = document.querySelector<HTMLElement>('[data-music-root]')!
    scroller.scrollTop = 600
    root.scrollTop = 500
    await act(async () => { setMusicSection('songs') })
    expect(scroller.scrollTop).toBe(0)
    expect(root.scrollTop).toBe(0)
    scroller.remove()
  })
})

describe('Queue with nothing queued (Jerry 2026-12-19: "klick på kö gör inget när den är tom")', () => {
  it.each(['tv', 'desktop'] as const)('%s: nothing playing — Queue still opens a page with the empty note focused on its + Add songs, which goes to Songs', async (mode) => {
    if (mode === 'tv') __setTvModeForTests(true)
    const { requestMusicQueue, getMusicNav, _resetMusicNavForTest } = await import('../music-nav')
    _resetMusicNavForTest()
    render(<MusicPage {...props} />)
    await screen.findByTestId('music-source-menu')
    act(() => { requestMusicQueue() })
    const page = await screen.findByTestId('music-queue-page')
    expect(page.querySelector('[data-testid="music-queue-empty"]')).toBeTruthy()
    const add = screen.getByTestId('music-queue-add-songs')
    expect(add.textContent).toContain('Add songs')
    expect(add.hasAttribute('data-init')).toBe(true)
    if (mode === 'tv') await waitFor(() => expect(document.activeElement?.getAttribute('data-testid')).toBe('music-queue-add-songs'))
    // Ett andra tryck öppnar inte en sida till.
    act(() => { requestMusicQueue() })
    expect(screen.getAllByTestId('music-queue-page')).toHaveLength(1)
    fireEvent.click(add)
    await waitFor(() => expect(screen.queryByTestId('music-queue-page')).toBeNull())
    expect(getMusicNav().section).toBe('songs')
    _resetMusicNavForTest()
  })
})
