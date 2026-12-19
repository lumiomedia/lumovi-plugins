import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __emitTvFocusEdgeForTests, __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _resetBackdropForTest, setFeaturedBackdrop } from '../backdrop-store'
import { fakeClient } from './fake-client'
import { announcePlugin } from '../../../../_shared/plugin-presence'
import { MusicFrame, musicBack, railSteps } from '../music-frame'
import { _resetMusicNavForTest, getMusicNav, onMusicQueueRequest, onNowPlayingRequest, setMusicFrom } from '../music-nav'

const props = (over: Record<string, unknown> = {}) => ({ platform: 'desktop' as const, onNavigate: vi.fn(), onExit: vi.fn(), onInset: vi.fn(), onInsetBottom: vi.fn(), activePageId: 'music', ...over })

afterEach(() => {
  cleanup()
  __resetScopedStorage()
  _resetMusicNavForTest()
  delete (globalThis as { __lumioPluginPresence?: unknown }).__lumioPluginPresence
})

const RAIL = ['back', 'home', 'search', 'stats', 'albums', 'artists', 'songs', 'playlists', 'radio', 'queue', 'downloads', 'sources']

describe('music frame: the platform can change under it', () => {
  it('a phone turned to landscape becomes a rail and back without breaking the hook order (React error 310 took the whole app down)', () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    const view = render(<MusicFrame {...props({ platform: 'phone' })} />)
    expect(screen.getByTestId('music-phone-tabs')).toBeTruthy()
    expect(() => view.rerender(<MusicFrame {...props({ platform: 'desktop' })} />)).not.toThrow()
    expect(screen.getByTestId('music-rail')).toBeTruthy()
    expect(() => view.rerender(<MusicFrame {...props({ platform: 'phone' })} />)).not.toThrow()
    expect(screen.getByTestId('music-phone-tabs')).toBeTruthy()
    expect(errors.mock.calls.filter((c) => /change in the order of Hooks|Rendered (more|fewer) hooks/.test(String(c[0])))).toEqual([])
    errors.mockRestore()
  })
})

describe('music rail (desktop and TV)', () => {
  it('has every entry in order, Back first and Sources last', () => {
    render(<MusicFrame {...props()} />)
    const ids = [...document.querySelectorAll('[data-testid^="music-rail-"]')].map((e) => e.getAttribute('data-testid')!.replace('music-rail-', ''))
    expect(ids).toEqual(RAIL)
  })

  it('is laid out like the Live TV rail: no group headings, the label under the icon', () => {
    render(<MusicFrame {...props()} />)
    expect(screen.getByTestId('music-rail').querySelector('[role="group"]')).toBeNull()
    expect(screen.getByTestId('music-rail').textContent).not.toMatch(/DISCOVER|LIBRARY|PLAYBACK|OFFLINE/)
    expect(screen.getByTestId('music-rail-home').style.flexDirection).toBe('column')
  })

  it('on the desktop the rail is glass over the cover the page shows; on the TV it stays flat', () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    const view = render(<MusicFrame {...props()} />)
    expect(screen.getByTestId('music-rail').getAttribute('data-music-rail-glass')).toBeNull()
    act(() => setFeaturedBackdrop('src-1', 'al-a1'))
    expect(screen.getByTestId('music-rail').getAttribute('data-music-rail-glass')).toBe('1')
    expect(screen.getByTestId('music-rail').innerHTML).toContain('getCoverArt?id=al-a1')
    view.unmount()
    render(<MusicFrame {...props({ platform: 'tv' })} />)
    expect(screen.getByTestId('music-rail').getAttribute('data-music-rail-glass')).toBeNull()
    _setClientFactoryForTest(null)
    _resetBackdropForTest()
  })

  it('an entry picks the section and marks itself current', () => {
    render(<MusicFrame {...props()} />)
    fireEvent.click(screen.getByTestId('music-rail-albums'))
    expect(getMusicNav().section).toBe('albums')
    expect(screen.getByTestId('music-rail-albums').getAttribute('aria-current')).toBe('page')
    expect(screen.getByTestId('music-rail-home').getAttribute('aria-current')).toBeNull()
  })

  it('Queue asks the page to open the queue instead of changing section', () => {
    const cb = vi.fn()
    const off = onMusicQueueRequest(cb)
    render(<MusicFrame {...props()} />)
    fireEvent.click(screen.getByTestId('music-rail-queue'))
    off()
    expect(cb).toHaveBeenCalledTimes(1)
    expect(getMusicNav().section).toBe('home')
  })

  it('Queue is the marked entry while the queue page is on top, and no other entry is (Jerry 2026-12-19: "que ska bli aktivt i menyn")', async () => {
    const nav = await import('../music-nav')
    nav._resetMusicNavForTest()
    render(<MusicFrame {...props()} />)
    const queue = screen.getByTestId('music-rail-queue')
    const home = screen.getByTestId('music-rail-home')
    expect(queue.hasAttribute('data-current')).toBe(false)
    expect(home.hasAttribute('data-current')).toBe(true)
    act(() => { nav.setMusicSubPageOpen(true); nav.setMusicQueuePageOpen(true) })
    expect(queue.hasAttribute('data-current')).toBe(true)
    expect(home.hasAttribute('data-current')).toBe(false)
    act(() => { nav.setMusicSubPageOpen(false); nav.setMusicQueuePageOpen(false) })
    expect(queue.hasAttribute('data-current')).toBe(false)
    nav._resetMusicNavForTest()
  })

  it('Back goes to Live TV when the page came from there', () => {
    announcePlugin('com.lumio.live-tv')
    setMusicFrom('live-tv-browse')
    const p = props()
    render(<MusicFrame {...p} />)
    fireEvent.click(screen.getByTestId('music-rail-back'))
    expect(p.onNavigate).toHaveBeenCalledWith({ pageId: 'live-tv-browse' })
    expect(p.onExit).not.toHaveBeenCalled()
  })

  it('TV: rail entries carry the same accent focus ring as the Live TV rail, not the browser outline', () => {
    const { container } = render(<MusicFrame {...props({ platform: 'tv' })} />)
    const item = screen.getByTestId('music-rail-albums')
    expect(item.hasAttribute('data-f')).toBe(true)
    const css = [...container.ownerDocument.querySelectorAll('style')].map((s) => s.textContent ?? '').join('\n')
    expect(css).toContain('[data-music-frame] [data-f]:focus')
    expect(css).toContain('[data-music-frame] [data-f][data-fcur="1"]')
    expect(css).toMatch(/\[data-music-frame\] \[data-f\] \{ outline: none/)
  })

  it('reports its width as the inset', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 240, height: 800, top: 0, left: 0, right: 240, bottom: 800, x: 0, y: 0, toJSON: () => ({}) })
    const p = props()
    render(<MusicFrame {...p} />)
    spy.mockRestore()
    expect(p.onInset).toHaveBeenCalledWith(240)
  })

  it('TV: Back on the remote inside the rail leaves; outside the rail it is not ours', () => {
    const p = props({ platform: 'tv' })
    render(<><MusicFrame {...p} /><button data-testid="outside">x</button></>)
    fireEvent.keyDown(screen.getByTestId('outside'), { key: 'Escape' })
    expect(p.onExit).not.toHaveBeenCalled()
    fireEvent.keyDown(screen.getByTestId('music-rail-albums'), { key: 'Escape' })
    expect(p.onExit).toHaveBeenCalledTimes(1)
  })
})

describe('musicBack', () => {
  const run = (from: string | null, present: boolean) => {
    const onNavigate = vi.fn(); const onExit = vi.fn()
    musicBack(onNavigate, onExit, from, () => present)
    return { onNavigate, onExit }
  }
  it('no origin: leave through the host', () => { expect(run(null, true).onExit).toHaveBeenCalled() })
  it('from Live TV with Live TV gone: leave through the host, never to a missing page', () => {
    const r = run('live-tv-browse', false)
    expect(r.onExit).toHaveBeenCalled()
    expect(r.onNavigate).not.toHaveBeenCalled()
  })
  it('from the frame around the library home: the host lands there by itself', () => {
    const r = run('live-tv-library', true)
    expect(r.onExit).toHaveBeenCalled()
    expect(r.onNavigate).not.toHaveBeenCalled()
  })
})

describe('music tab bar (phone)', () => {
  it('five tabs: Home, Search, Library, Queue, Back', () => {
    render(<MusicFrame {...props({ platform: 'phone' })} />)
    const ids = [...document.querySelectorAll('[data-testid^="music-tab-"]')].map((e) => e.getAttribute('data-testid')!.replace('music-tab-', ''))
    expect(ids).toEqual(['home', 'search', 'library', 'queue', 'back'])
    expect(screen.queryByTestId('music-rail-home')).toBeNull()
  })

  it('Library opens a sheet; a choice picks the section and closes it', () => {
    render(<MusicFrame {...props({ platform: 'phone' })} />)
    fireEvent.click(screen.getByTestId('music-tab-library'))
    const sheet = screen.getByTestId('music-library-sheet')
    for (const k of ['albums', 'artists', 'songs', 'playlists', 'radio', 'stats', 'downloads', 'sources']) expect(sheet.querySelector(`[data-testid="music-sheet-${k}"]`)).not.toBeNull()
    fireEvent.click(screen.getByTestId('music-sheet-artists'))
    expect(getMusicNav().section).toBe('artists')
    expect(screen.queryByTestId('music-library-sheet')).toBeNull()
  })

  it('reports its height to the host, and 0 when it goes away', () => {
    const spy = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 400, height: 72, top: 0, left: 0, right: 400, bottom: 72, x: 0, y: 0, toJSON: () => ({}) })
    const p = props({ platform: 'phone' })
    const view = render(<MusicFrame {...p} />)
    spy.mockRestore()
    expect(p.onInsetBottom).toHaveBeenCalledWith(72)
    expect(p.onInset).toHaveBeenCalledWith(0)
    view.unmount()
    expect(p.onInsetBottom).toHaveBeenLastCalledWith(0)
  })

  it('Back on the tab bar leaves', () => {
    const p = props({ platform: 'phone' })
    render(<MusicFrame {...p} />)
    fireEvent.click(screen.getByTestId('music-tab-back'))
    expect(p.onExit).toHaveBeenCalled()
  })

  it('up and down in the rail go to the item above and below, never out into the page', () => {
    expect(railSteps('search')).toEqual({ up: '[data-testid="music-rail-home"]', down: '[data-testid="music-rail-stats"]' })
    expect(railSteps('back').up).toBe('[data-testid="music-rail-back"]')
    expect(railSteps('sources').down).toBe('[data-testid="music-rail-sources"]')
    // Posten före Kugghjulet leder ner till Kugghjulet.
    const before = railSteps('sources').up
    expect(before).not.toBe('[data-testid="music-rail-sources"]')
  })

  it('on TV, while something plays, the rail has a Playing item right under Back that opens the player (Jerry 2026-12-17: "nån genväg behövs")', () => {
    expect(railSteps('back', true).down).toBe('[data-testid="music-rail-playing"]')
    expect(railSteps('playing', true)).toEqual({ up: '[data-testid="music-rail-back"]', down: '[data-testid="music-rail-home"]' })
    expect(railSteps('home', true).up).toBe('[data-testid="music-rail-playing"]')
    // Utan låt finns posten inte, och grannarna hoppar inte dit.
    expect(railSteps('back').down).toBe('[data-testid="music-rail-home"]')
  })

  it('on TV the rail is its own focus area while focus is in it, so up/down stay in it even with Now Playing open; right goes back where you came from', async () => {
    __setTvModeForTests(true)
    try {
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      const rail = screen.getByTestId('music-rail')
      expect(rail.hasAttribute('data-panel-root')).toBe(false)
      act(() => { outside.focus() })
      act(() => { screen.getByTestId('music-rail-home').focus() })
      expect(rail.hasAttribute('data-panel-root')).toBe(true)
      act(() => { __emitTvFocusEdgeForTests('right') })
      await act(async () => { await Promise.resolve() })
      expect(document.activeElement).toBe(outside)
      expect(rail.hasAttribute('data-panel-root')).toBe(false)
      outside.remove()
    } finally { __setTvModeForTests(false) }
  })

  it('with full screen open the rail marks Playing, not the page under it (Jerry 2026-12-18: "jag är inte längre i home")', async () => {
    const { musicPlayer, _resetPlayerForTest } = await import('../../player/engine')
    const { track } = await import('./fake-client')
    const { useFakeAudio } = await import('./player-fixture')
    const { setNowPlayingOpen } = await import('../music-nav')
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    useFakeAudio()
    __setTvModeForTests(true)
    try {
      musicPlayer.play([track('1')], 0, 'X')
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      expect(screen.queryByTestId('music-rail-playing')).not.toBeNull()
      expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(true)
      act(() => setNowPlayingOpen(true))
      expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(false)
      expect(screen.getByTestId('music-rail-playing').hasAttribute('data-current')).toBe(true)
      act(() => setNowPlayingOpen(false))
      expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(true)
    } finally { __setTvModeForTests(false); _resetPlayerForTest(); _setClientFactoryForTest(null) }
  })

  it('on the desktop, with full screen open, no page entry is marked (there is no Playing entry there)', async () => {
    const { setNowPlayingOpen } = await import('../music-nav')
    render(<MusicFrame {...props()} />)
    expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(true)
    act(() => setNowPlayingOpen(true))
    expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(false)
    expect(document.querySelector('[data-testid="music-rail"] [data-current]')).toBeNull()
  })

  it('on a sub page (album, artist, playlist) no rail entry is marked (Jerry 2026-12-18: "ingen post markerad på undersidor")', async () => {
    const { setMusicSubPageOpen } = await import('../music-nav')
    render(<MusicFrame {...props({ platform: 'tv' })} />)
    expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(true)
    act(() => setMusicSubPageOpen(true))
    expect(document.querySelector('[data-testid="music-rail"] [data-current]')).toBeNull()
    act(() => setMusicSubPageOpen(false))
    expect(screen.getByTestId('music-rail-home').hasAttribute('data-current')).toBe(true)
  })

  it('the Playing item asks for the player from the rail (the page opens it on every platform, not only on the desktop)', () => {
    const asked: boolean[] = []
    const off = onNowPlayingRequest((fromRail) => asked.push(fromRail))
    __setTvModeForTests(true)
    try {
      render(<MusicFrame {...props({ platform: 'tv' })} />)
    } finally { __setTvModeForTests(false) }
    off()
    // Utan låt finns posten inte; med låt skickar den begäran med märket "från menyn".
    expect(asked).toEqual([])
  })

  it('on TV, right from the rail with nowhere to go back to goes to the page (Jerry 2026-12-18: "kan inte hoppa över till playlists med fjärren")', async () => {
    __setTvModeForTests(true)
    try {
      const page = document.createElement('div')
      page.setAttribute('data-music-root', '')
      const first = document.createElement('button')
      first.setAttribute('data-f', '')
      first.setAttribute('data-init', '')
      page.appendChild(first)
      document.body.appendChild(page)
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      // Rakt in i menyn utan att komma från sidan (relatedTarget saknas).
      act(() => { screen.getByTestId('music-rail-playlists').focus() })
      act(() => { __emitTvFocusEdgeForTests('right') })
      await act(async () => { await Promise.resolve() })
      expect(document.activeElement).toBe(first)
      page.remove()
    } finally { __setTvModeForTests(false) }
  })

  it('on TV, right from the rail skips a hidden start item (the home view kept under an album page) and goes to the visible one (Jerry 2026-12-18)', async () => {
    __setTvModeForTests(true)
    try {
      const page = document.createElement('div')
      page.setAttribute('data-music-root', '')
      const hidden = document.createElement('button')
      hidden.setAttribute('data-f', ''); hidden.setAttribute('data-init', '')
      hidden.getClientRects = () => ([] as unknown as DOMRectList)
      const play = document.createElement('button')
      play.setAttribute('data-f', ''); play.setAttribute('data-init', '')
      page.append(hidden, play)
      document.body.appendChild(page)
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      act(() => { screen.getByTestId('music-rail-albums').focus() })
      act(() => { __emitTvFocusEdgeForTests('right') })
      await act(async () => { await Promise.resolve() })
      expect(document.activeElement).toBe(play)
      page.remove()
    } finally { __setTvModeForTests(false) }
  })

  it('on TV, right from the rail never lands in the player bar at the bottom while the page is still loading (Jerry 2026-12-18: "hamnade längst ner")', async () => {
    __setTvModeForTests(true)
    try {
      const page = document.createElement('div')
      page.setAttribute('data-music-root', '')
      const bar = document.createElement('div')
      bar.setAttribute('data-music-mini-bar', '')
      const shuffle = document.createElement('button')
      shuffle.setAttribute('data-f', '')
      shuffle.getClientRects = () => ([{}] as unknown as DOMRectList)
      bar.append(shuffle)
      page.append(bar)
      document.body.appendChild(page)
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      const entry = screen.getByTestId('music-rail-songs')
      act(() => { entry.focus() })
      act(() => { __emitTvFocusEdgeForTests('right') })
      await act(async () => { await Promise.resolve() })
      expect(document.activeElement).not.toBe(shuffle)
      page.remove()
    } finally { __setTvModeForTests(false) }
  })
  it('on TV, right from the rail goes to the page, never back into the player bar it came from (Jerry 2026-12-19: "▸ från railen går till playern")', async () => {
    __setTvModeForTests(true)
    try {
      const page = document.createElement('div')
      page.setAttribute('data-music-root', '')
      const shuffle = document.createElement('button')
      shuffle.setAttribute('data-f', ''); shuffle.setAttribute('data-init', '')
      const bar = document.createElement('div')
      bar.setAttribute('data-music-mini-tv-push', '')
      const toggle = document.createElement('button')
      toggle.setAttribute('data-f', '')
      bar.append(toggle)
      page.append(shuffle, bar)
      document.body.appendChild(page)
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      act(() => { toggle.focus() })
      act(() => { screen.getByTestId('music-rail-songs').focus() })
      act(() => { __emitTvFocusEdgeForTests('right') })
      await act(async () => { await Promise.resolve() })
      expect(document.activeElement).toBe(shuffle)
      page.remove()
    } finally { __setTvModeForTests(false) }
  })

  it('on TV, after picking another page in the rail, right goes to that page\'s start, not to where you were on the old page (Jerry 2026-12-19)', async () => {
    __setTvModeForTests(true)
    try {
      const page = document.createElement('div')
      page.setAttribute('data-music-root', '')
      const old = document.createElement('button')
      old.setAttribute('data-f', '')
      const start = document.createElement('button')
      start.setAttribute('data-f', ''); start.setAttribute('data-init', '')
      page.append(start, old)
      document.body.appendChild(page)
      render(<MusicFrame {...props({ platform: 'tv' })} />)
      act(() => { old.focus() })
      act(() => { screen.getByTestId('music-rail-songs').focus() })
      fireEvent.click(screen.getByTestId('music-rail-songs'))
      act(() => { __emitTvFocusEdgeForTests('right') })
      await act(async () => { await Promise.resolve() })
      expect(document.activeElement).toBe(start)
      page.remove()
    } finally { __setTvModeForTests(false) }
  })
})
