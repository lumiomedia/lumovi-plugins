import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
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
