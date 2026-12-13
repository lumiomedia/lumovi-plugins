import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _resetPlayerForTest } from '../../player/engine'
import { MusicPage } from '../music-page'
import { MusicHome } from '../music-home'
import { SourcesSettings } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}
const nav = { openAlbum: vi.fn(), openPlaylist: vi.fn(), openSources: vi.fn() }

beforeEach(() => { __resetScopedStorage(); _setClientFactoryForTest(() => fakeClient()); __setTvModeForTests(true) })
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
    expect((card.children[1] as HTMLElement).style.fontSize).toBe('23px')
    expect((card.children[2] as HTMLElement).style.fontSize).toBe('19px')
    expect(screen.getByTestId('music-search').style.height).toBe('56px')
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

    it('a centred view is centred in the page itself: no lift, and the header starts at the top', async () => {
      frame(true)
      mountInPage()
      const card = await screen.findByTestId('music-empty-card')
      await waitFor(() => expect(card.style.top).toBe(''))
      expect((card.parentElement as HTMLElement).style.padding).toBe('38px 48px 40px')
    })
  })

  it('desktop keeps its smaller sizes', () => {
    __setTvModeForTests(false)
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    const add = screen.getByTestId('music-src-add')
    expect(add.style.minHeight).toBe('52px')
    fireEvent.click(add)
    expect(screen.getByTestId('music-src-address').style.height).toBe('52px')
  })

  it('the phone is not centred', () => {
    __setTvModeForTests(false)
    render(<SourcesSettings platform="phone" pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-sources').style.margin).toBe('')
  })
})
