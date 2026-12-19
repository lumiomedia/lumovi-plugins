import { MusicStyles } from '../music-styles'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { MiniPlayer } from '../mini-player'
import { NowPlaying } from '../now-playing'
import { QueuePanel } from '../queue-panel'
import { useFakeAudio } from './player-fixture'
import { MusicPage } from '../music-page'
import { MusicHome } from '../music-home'
import { SourcesSettings } from '../sources-settings'
import { fakeClient, track } from './fake-client'

const pushLayer = () => () => {}
const nav = { openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn() }

beforeEach(() => { __resetScopedStorage(); _setClientFactoryForTest(() => fakeClient()); __setTvModeForTests(true); useFakeAudio() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest(); __setTvModeForTests(false) })

/*
  The music views on TV (Mi Box 2026-12-13): everything sat in the top left
  corner, in text smaller than Live TV's, on a black slab that cut a seam
  through the app's own background under the menu button.
*/
describe('music on TV: centred, Live TV type sizes, the app background', () => {
  it('the page paints no background of its own, and lets a view centre itself', () => {
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    const root = document.querySelector('[data-music-root]') as HTMLElement
    expect(root.style.background).toBe('')
    expect(root.style.display).toBe('flex')
    expect(root.style.flexDirection).toBe('column')
    // The album backdrop sits at z-index -1: it must stay above the app's own page.
    expect(root.style.isolation).toBe('isolate')
  })

  it('no sources yet: the card stands in the middle with centred text', () => {
    render(<MusicHome platform="tv" {...nav} />)
    const card = screen.getByTestId('music-empty-card')
    expect(card.style.margin).toBe('auto')
    expect(card.style.textAlign).toBe('center')
    // Mid-screen, not mid-box: the host's page box starts 136 px down.
    expect(card.style.top).toBe('-60px')
    // The heading lines up with the menu button (48), not 40.
    expect((card.parentElement as HTMLElement).style.padding).toBe('32px 48px 40px')
  })

  it('the sources view is a centred column, also with the form open', () => {
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    const view = screen.getByTestId('music-sources')
    expect(view.style.margin).toBe('auto')
    expect(view.style.textAlign).toBe('center')
    expect(view.style.top).toBe('-60px')
    fireEvent.click(screen.getByTestId('music-src-add'))
    expect(screen.getByTestId('music-sources').style.margin).toBe('auto')
    // The form itself reads left to right.
    expect(screen.getByTestId('music-src-form').style.textAlign).toBe('left')
  })

  it("text fields and buttons use Live TV's TV sizes", () => {
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    const add = screen.getByTestId('music-src-add')
    expect(add.style.minHeight).toBe('56px')
    expect(add.style.fontSize).toBe('21px')
    fireEvent.click(add)
    const field = screen.getByTestId('music-src-address')
    expect(field.style.height).toBe('72px')
    expect(field.style.fontSize).toBe('23px')
    expect((field.parentElement as HTMLElement).querySelector('span')!.style.fontSize).toBe('21px')
  })

  it('album rows leave room for the focus frame, and cards use the TV text sizes', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    render(<MusicHome platform="tv" {...nav} />)
    const card = await screen.findByTestId('music-album-a1')
    const row = card.parentElement as HTMLElement
    // The scroller clips what sticks out: without padding the frame lost its top and left.
    expect(row.style.padding).toBe('10px')
    expect(row.style.margin).toBe('-10px')
    expect(card.style.width).toBe('240px')
    // Musikens egen märkning: appens [data-card-caption] döljs i TV-läget (heron speglar titeln där), och då syntes inga spellistnamn (Jerry 2026-12-18).
    expect(card.querySelector('[data-card-caption]')).toBeNull()
    const caption = card.querySelector('[data-music-card-caption]')!
    // Samma mall som skrivbordet: versalraden (19) först, sedan titeln (23).
    expect((caption.children[1] as HTMLElement).style.fontSize).toBe('23px')
    expect((caption.children[0] as HTMLElement).style.fontSize).toBe('19px')
    expect(screen.getByTestId('music-search').style.height).toBe('56px')
  })

  it('Albums grid on TV: the ARTIST · YEAR line is smaller than in the rows, so narrow columns do not wrap it (Jerry 2026-12-19)', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    const { AlbumsSection } = await import('../sections/albums-page')
    vi.stubGlobal('IntersectionObserver', undefined)
    const { album } = await import('./fake-client')
    _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async () => [album('a1', { artist: 'Nick Cave & The Bad Seeds', year: 1996 })]) }))
    render(<AlbumsSection platform="tv" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} pushLayer={() => () => {}} />)
    await waitFor(() => expect(document.querySelector('[data-music-grid] [data-music-card]')).toBeTruthy())
    const card = document.querySelector('[data-music-grid] [data-music-card]')!
    vi.unstubAllGlobals()
    const caption = card.querySelector('[data-music-card-caption]')!
    expect((caption.children[0] as HTMLElement).style.fontSize).toBe('16px')
    expect((caption.children[0] as HTMLElement).style.letterSpacing).toBe('0.08em')
    expect((caption.children[1] as HTMLElement).style.fontSize).toBe('23px')
  })

  describe("inside Live TV's rail (the host draws the frame and reports its width)", () => {
    const frame = (on: boolean) => {
      if (on) document.documentElement.style.setProperty('--library-frame-inset', '152px')
      else document.documentElement.style.removeProperty('--library-frame-inset')
    }
    afterEach(() => frame(false))
    const mountInPage = () => {
      const page = document.createElement('div')
      page.setAttribute('data-tv-browse-page', 'music')
      document.body.appendChild(page)
      const view = render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />, { container: page })
      return { page, view }
    }

    it('the page fills the screen beside the rail: no band on top for the menu button', async () => {
      frame(true)
      const { page } = mountInPage()
      await waitFor(() => expect(page.getAttribute('data-music-fill')).toBe('1'))
      const rule = document.querySelector('[data-music-root] style[data-music-fill-rule]')!.textContent!
      expect(rule).toContain('position: fixed !important')
      expect(rule).toContain('left: var(--library-frame-inset, 0px) !important')
    })

    it('without the rail the page stays in the host\'s box, under the menu button', async () => {
      const { page } = mountInPage()
      await screen.findByTestId('music-empty-card')
      expect(page.hasAttribute('data-music-fill')).toBe(false)
    })

    it('the mark is taken off again when the page closes', async () => {
      frame(true)
      const { page, view } = mountInPage()
      await waitFor(() => expect(page.getAttribute('data-music-fill')).toBe('1'))
      view.unmount()
      expect(page.hasAttribute('data-music-fill')).toBe(false)
    })

    it('now playing and the queue stand beside the rail, not under it', async () => {
      // Seen in the TV-size review 2026-12-14: the rail covered the left edge and cut the cover.
      frame(true)
      saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
      musicPlayer.play([track('1'), track('2')], 0)
      await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
      const { page } = mountInPage()
      await waitFor(() => expect(page.getAttribute('data-music-fill')).toBe('1'))
      fireEvent.click(await screen.findByTestId('music-mini-open'))
      expect((await screen.findByTestId('music-now-playing')).getAttribute('data-beside-rail')).toBe('1')
      expect(document.querySelector('[data-music-root] style[data-music-fill-rule]')!.textContent).toContain('[data-beside-rail="1"] { left: var(--library-frame-inset, 0px) !important; }')
      // Spelas nu har en egen spelare: bottenlisten döljs under den (Jerry 2026-12-19).
      expect(document.querySelector('[data-music-mini-tv-push]')!.getAttribute('aria-hidden')).toBe('true')
    })

    it('on an album page the mini player is the bottom bar, as on the desktop (the old pill lay over the album title)', async () => {
      frame(true)
      saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
      musicPlayer.play([track('1'), track('2')], 0)
      await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
      mountInPage()
      fireEvent.click(await screen.findByTestId('music-album-a1'))
      await screen.findByText('Song 3')
      const mini = screen.getByTestId('music-mini')
      expect(mini.hasAttribute('data-music-mini-bar')).toBe(true)
      expect(mini.style.position).toBe('sticky')
      expect(mini.style.bottom).toBe('0px')
      expect(document.querySelector('[data-music-mini-corner]')).toBeNull()
    })

    it('on TV the bottom bar tells the focus engine to keep the focused item above it, and the page gets room at the end (Spotify import, Jerry 2026-12-17)', async () => {
      frame(true)
      saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
      musicPlayer.play([track('1'), track('2')], 0)
      await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
      mountInPage()
      await screen.findByTestId('music-mini')
      // Raden (112) plus luft, så ett fokuserat korts nederkant inte hamnar bakom spelaren (Audio, Jerry 2026-12-18).
      expect(document.documentElement.getAttribute('data-tv-reveal-bottom')).toBe('152')
      const room = document.querySelector('[data-music-root] [data-music-mini-room]')!
      expect(room).not.toBeNull()
      // Luften står FÖRE listen, och listen trycks ner till botten på en kort sida (Jerry 2026-12-18: "hamnar en bit ut").
      const push = document.querySelector<HTMLElement>('[data-music-mini-tv-push]')!
      expect(room.nextElementSibling).toBe(push)
      expect(push.style.marginTop).toBe('auto')
      // Fokus i själva listen: reserven släpps, annars rullade sidan 80 px per tryck åt sidan (Jerry 2026-12-19).
      act(() => { screen.getByTestId('music-mini-next').focus() })
      expect(Number(document.documentElement.getAttribute('data-tv-reveal-bottom'))).toBeLessThan(0)
      act(() => { screen.getByTestId('music-mini-open').focus() })
      expect(Number(document.documentElement.getAttribute('data-tv-reveal-bottom'))).toBeLessThan(0)
      // Tillbaka ute på sidan gäller reserven igen.
      const outside = document.createElement('button')
      document.body.appendChild(outside)
      act(() => { outside.focus() })
      expect(document.documentElement.getAttribute('data-tv-reveal-bottom')).toBe('152')
      outside.remove()
      cleanup()
      expect(document.documentElement.hasAttribute('data-tv-reveal-bottom')).toBe(false)
    })

    it("in the desktop app's TV mode the bar is pinned to the window bottom beside the rail, with room after the page (Jerry 2026-12-17: står mitt på sidan)", async () => {
      ;(window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ = true
      try {
        frame(true)
        saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
        musicPlayer.play([track('1'), track('2')], 0)
        await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
        mountInPage()
        const mini = await screen.findByTestId('music-mini')
        const dock = mini.parentElement as HTMLElement
        expect(dock.parentElement).toBe(document.body)
        expect(dock.style.position).toBe('fixed')
        expect(dock.style.bottom).toBe('0px')
        // happy-dom tappar var() ur style-objektet; kontrollen görs på källan.
        // @ts-ignore -- pluginets tsconfig saknar Nodes typer; testet körs i Node.
        const { readFileSync } = (await import('node:fs')) as { readFileSync(p: string, e: string): string }
        expect(readFileSync('runtime/ui/mini-player.tsx', 'utf8')).toContain("data-music-mini-dock=\"\" style={{ position: 'fixed', left: 'var(--library-frame-inset, 0px)', right: 0, bottom: 0")
        expect(mini.style.position).toBe('relative')
        expect(document.querySelector('[data-music-root] [data-music-mini-room]')).not.toBeNull()
      } finally { delete (window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ }
    })

    it('a centred view is centred in the page itself: no lift, and the header starts at the top', async () => {
      frame(true)
      mountInPage()
      const card = await screen.findByTestId('music-empty-card')
      await waitFor(() => expect(card.style.top).toBe(''))
      expect((card.parentElement as HTMLElement).style.padding).toBe('38px 48px 40px')
    })
  })

  describe('now playing, the queue and the mini player on TV', () => {
    const start = async () => {
      saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
      musicPlayer.play([track('1'), track('2')], 0)
      await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
    }

    it('now playing (v2): big round controls, 56 px chips with 21 px text, a 40 px timeline line, and no full-screen blur', async () => {
      await start()
      render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} />)
      expect(screen.getByTestId('music-np-shuffle').style.width).toBe('60px')
      expect(screen.getByTestId('music-np-toggle').style.width).toBe('96px')
      expect(screen.getByTestId('music-np-sleep').style.minHeight).toBe('56px')
      expect(screen.getByTestId('music-np-sleep').style.fontSize).toBe('21px')
      expect(screen.getByTestId('music-np-timeline').style.height).toBe('40px')
      expect(screen.getByTestId('music-np-next').style.width).toBe('72px')
      // 90 px of blur over the whole screen is too heavy for the Mi Box.
      expect((document.querySelector('[data-music-np-glow]') as HTMLElement).style.filter).toBe('')
    })

    it('desktop keeps the blurred glow', async () => {
      __setTvModeForTests(false)
      await start()
      render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} />)
      expect((document.querySelector('[data-music-np-glow]') as HTMLElement).style.filter).toContain('blur')
      expect(screen.getByTestId('music-np-shuffle').style.width).toBe('40px')
    })

    it('the queue: row text 23/19, 56 px actions, and no backdrop blur', async () => {
      await start()
      musicPlayer.dispatch({ type: 'enqueue', track: track('9') })
      render(<QueuePanel platform="tv" onClose={() => {}} pushLayer={pushLayer} />)
      expect(screen.getByTestId('music-queue-done').style.minHeight).toBe('56px')
      expect(screen.getByText('Song 9').style.fontSize).toBe('23px')
      expect(screen.getByTestId('music-queue').style.backdropFilter ?? '').toBe('')
    })

    it('the mini player bar is 112 high with 23 px titles, 56 px buttons and a cross; no volume (the remote has it)', async () => {
      await start()
      render(<MiniPlayer platform="tv" onOpen={() => {}} />)
      expect(screen.getByTestId('music-mini').style.height).toBe('112px')
      expect(screen.getByText('Song 1').style.fontSize).toBe('23px')
      expect(screen.getByTestId('music-mini-toggle').style.width).toBe('60px')
      expect(screen.getByTestId('music-mini-prev').style.width).toBe('56px')
      expect(screen.getByTestId('music-mini-close')).toBeTruthy()
      expect(screen.queryByTestId('music-mini-volume')).toBeNull()
    })

    it('covered by Now Playing (it has its own player): the bar is hidden but keeps its room; the desktop TV dock is not drawn (Jerry 2026-12-19)', async () => {
      await start()
      const { unmount } = render(<MiniPlayer platform="tv" onOpen={() => {}} covered />)
      const push = document.querySelector<HTMLElement>('[data-music-mini-tv-push]')!
      expect(push.getAttribute('aria-hidden')).toBe('true')
      expect(push.style.visibility).toBe('hidden')
      expect(document.querySelector('[data-music-mini-room]')).toBeTruthy()
      unmount()
      ;(window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ = true
      try {
        const v = render(<MiniPlayer platform="tv" onOpen={() => {}} covered />)
        expect(document.querySelector('[data-music-mini-dock]')).toBeNull()
        expect(document.querySelector('[data-music-mini-room]')).toBeTruthy()
        v.rerender(<MiniPlayer platform="tv" onOpen={() => {}} />)
        expect(document.querySelector('[data-music-mini-dock]')).toBeTruthy()
      } finally { delete (window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ }
    })

    it('holding ▾ for two seconds anywhere jumps to the bar’s play button (Jerry 2026-12-19)', async () => {
      await start()
      vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
      const now = vi.spyOn(Date, 'now').mockReturnValue(1000)
      const row = document.createElement('div')
      row.tabIndex = 0
      document.body.appendChild(row)
      render(<MiniPlayer platform="tv" onOpen={() => {}} />)
      row.focus()
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }))
      now.mockReturnValue(3100)
      row.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', repeat: true, bubbles: true, cancelable: true }))
      expect(document.activeElement).toBe(screen.getByTestId('music-mini-toggle'))
      row.remove()
      vi.restoreAllMocks()
    })
  })

  it('desktop keeps its smaller sizes', () => {
    __setTvModeForTests(false)
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    const add = screen.getByTestId('music-src-add')
    expect(add.style.minHeight).toBe('40px')
    fireEvent.click(add)
    expect(screen.getByTestId('music-src-address').style.height).toBe('40px')
  })

  it('the phone is not centred', () => {
    __setTvModeForTests(false)
    render(<SourcesSettings platform="phone" pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-sources').style.margin).toBe('')
  })

  it('the coverflow on TV has no blue frame around the row; the album in the middle glows instead', () => {
    render(<MusicStyles />)
    const css = Array.from(document.querySelectorAll('style')).map((el) => el.textContent ?? '').join('\n')
    expect(css).toMatch(/\[data-testid="music-flow"\]\[data-f\]\[data-fcur="1"\] \{ box-shadow: none !important; outline: none !important; \}/)
    expect(css).toMatch(/\[data-testid="music-flow-centre"\] \{ box-shadow: 0 0 0 3px/)
  })

  it('Up from the coverflow on TV reaches the Cover / Split / Lyrics buttons, and Down from them comes back', async () => {
    const { CoverFlow } = await import('../cover-flow')
    render(<CoverFlow list={[{ sourceId: 's', id: 'a', title: 'A', artist: 'X' }, { sourceId: 's', id: 'b', title: 'B', artist: 'Y' }] as never} index={0} onIndex={() => {}} tv={{ size: 400, tilt: false, up: '[data-testid^="music-np-mode-"][aria-checked="true"]' }} />)
    expect(screen.getByTestId('music-flow').getAttribute('data-f-up')).toBe('[data-testid^="music-np-mode-"][aria-checked="true"]')
    // @ts-ignore -- pluginets tsconfig saknar Nodes typer; testet körs i Node.
    const { readFileSync } = (await import('node:fs')) as { readFileSync(p: string, e: string): string }
    const src = readFileSync('runtime/ui/now-playing.tsx', 'utf8')
    expect(src).toContain('up: NP_MODE_SELECTED')
    // Med kön öppen på TV går ▾ till spelaren (Jerry 2026-12-18); annars coverflowen.
    expect(src).toMatch(/'data-testid': `music-np-mode-\$\{m\}`, 'data-f-down': tvQueue \? '\[data-testid="music-np-toggle"\]' : '\[data-testid="music-flow"\]/)
  })

  it('the mix tickets on TV draw their focus inside the card (the ticket notches are a mask that cuts everything outside)', () => {
    render(<MusicStyles />)
    const css = Array.from(document.querySelectorAll('style')).map((el) => el.textContent ?? '').join('\n')
    expect(css).toMatch(/\[data-tv="1"\] \[data-music-mix-flat\]\[data-f\]\[data-fcur="1"\] \{ outline: 3px solid rgb\(var\(--accent-500\)\) !important; outline-offset: -3px !important;/)
  })
})
