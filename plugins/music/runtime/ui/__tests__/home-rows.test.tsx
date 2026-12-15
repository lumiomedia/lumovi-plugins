import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _resetPoolForTest } from '../../library/pool'
import { HOME_ROWS, decadeRows, genreRows, getHomeLayout, moveHomeRow, normalizeLayout, randomAlbums, toggleHomeRow, visibleRows } from '../home-rows'
import { HomeRowsSettings } from '../home-rows-settings'
import { MusicHome } from '../music-home'
import { album, fakeClient, track } from './fake-client'

beforeEach(() => { __resetScopedStorage(); _resetPoolForTest() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe('home rows: layout', () => {
  it('starts with every row shown, in the built-in order', () => {
    expect(visibleRows(getHomeLayout())).toEqual([...HOME_ROWS])
  })

  it('a row can be hidden and shown again, and moved up and down', () => {
    toggleHomeRow('mixes')
    expect(visibleRows(getHomeLayout())).not.toContain('mixes')
    toggleHomeRow('mixes')
    expect(visibleRows(getHomeLayout())).toContain('mixes')
    moveHomeRow('recent', -1)
    const order = getHomeLayout().order
    expect(order.indexOf('recent')).toBe(HOME_ROWS.indexOf('recent') - 1)
    moveHomeRow('featured', -1)
    expect(getHomeLayout().order[0]).toBe('featured')
  })

  it('a saved layout from another version is repaired: unknown ids go, new rows are added last', () => {
    const l = normalizeLayout({ order: ['mixes', 'gone', 'mixes', 'featured'], hidden: ['gone', 'moods'] })
    expect(l.order.slice(0, 2)).toEqual(['mixes', 'featured'])
    expect(l.order).toHaveLength(HOME_ROWS.length)
    expect(l.hidden).toEqual(['moods'])
  })
})

describe('home rows: content', () => {
  const list = [
    ...['a', 'b', 'c', 'd'].map((id) => album(id, { genre: 'Jazz', year: 1994 })),
    ...['e', 'f', 'g'].map((id) => album(id, { genre: 'Rock', year: 2021 })),
    album('h', { genre: 'Folk', year: 1971 }),
  ]

  it('genre rows: the largest genres, and only those with enough albums', () => {
    expect(genreRows(list).map((g) => [g.label, g.albums.length])).toEqual([['Jazz', 4], ['Rock', 3]])
  })

  it('decade rows: newest decade first', () => {
    expect(decadeRows(list).map((d) => d.key)).toEqual([2020, 1990])
  })

  it('random albums are the same all day and change the next', () => {
    const many = Array.from({ length: 30 }, (_, i) => album(`r${i}`))
    const day = new Date(2026, 11, 15, 9).getTime()
    expect(randomAlbums(many, day).map((a) => a.id)).toEqual(randomAlbums(many, day + 3_600_000).map((a) => a.id))
    expect(randomAlbums(many, day).map((a) => a.id)).not.toEqual(randomAlbums(many, day + 86_400_000).map((a) => a.id))
  })
})

describe('home rows: the page and its settings', () => {
  const pool = [
    ...['1', '2', '3', '4'].map((n) => track(n, { albumId: `j${n}`, album: `Jazz ${n}`, genre: 'Jazz', year: 1994, coverId: `c${n}` })),
    ...['5', '6', '7'].map((n) => track(n, { albumId: `r${n}`, album: `Rock ${n}`, genre: 'Rock', year: 2021, coverId: `c${n}` })),
  ]
  const nav = () => ({ openAlbum: () => {}, openPlaylist: () => {}, openSources: () => {} })
  const setup = () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient({ randomSongs: async () => pool }))
  }

  it('the home page shows a row per genre and decade, and hides a row that is switched off', async () => {
    setup()
    const view = render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-row-genre-jazz')).toBeTruthy())
    expect(screen.getByTestId('music-row-decade-1990')).toBeTruthy()
    expect(screen.getByTestId('music-row-random')).toBeTruthy()
    view.unmount()
    toggleHomeRow('genres')
    render(<MusicHome platform="desktop" {...nav()} />)
    await waitFor(() => expect(screen.getByTestId('music-row-decade-1990')).toBeTruthy())
    expect(screen.queryByTestId('music-row-genre-jazz')).toBeNull()
  })

  it('rows follow the saved order', async () => {
    setup()
    for (let i = 0; i < HOME_ROWS.length; i++) moveHomeRow('decades', -1)
    render(<MusicHome platform="desktop" {...nav()} />)
    const decade = await screen.findByTestId('music-row-decade-1990')
    const random = screen.getByTestId('music-row-random')
    expect(decade.compareDocumentPosition(random) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('the settings list switches rows on and off and moves them', () => {
    render(<HomeRowsSettings platform="desktop" />)
    const sw = screen.getByTestId('music-homerow-toggle-moods')
    expect(sw.getAttribute('aria-checked')).toBe('true')
    fireEvent.click(sw)
    expect(screen.getByTestId('music-homerow-toggle-moods').getAttribute('aria-checked')).toBe('false')
    expect(getHomeLayout().hidden).toEqual(['moods'])
    fireEvent.click(screen.getByTestId('music-homerow-up-quick'))
    expect(getHomeLayout().order[0]).toBe('quick')
    fireEvent.click(screen.getByTestId('music-homerows-reset'))
    expect(getHomeLayout().order[0]).toBe('featured')
    expect(getHomeLayout().hidden).toEqual([])
  })
})

describe("settings: one place for sources, audio and the home page", () => {
  it("the gear opens Settings with its own menu; a tab switches the page", async () => {
    const { MusicPage } = await import("../music-page")
    const { setMusicSection, _resetMusicNavForTest } = await import("../music-nav")
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    act(() => setMusicSection("sources"))
    expect(await screen.findByTestId("music-settings-menu")).toBeTruthy()
    expect(screen.getByTestId("music-settings-tab-sources").getAttribute("aria-selected")).toBe("true")
    fireEvent.click(screen.getByTestId("music-settings-tab-audio"))
    expect(await screen.findByTestId("music-section-audio")).toBeTruthy()
    fireEvent.click(screen.getByTestId("music-settings-tab-layout"))
    expect(await screen.findByTestId("music-section-home-rows")).toBeTruthy()
    _resetMusicNavForTest()
  })

  it("the card animation choice marks the page root, and vinyl gives every card a record", async () => {
    const { MusicPage } = await import("../music-page")
    const { setCardFx } = await import("../card-fx")
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient())
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    const root = document.querySelector<HTMLElement>("[data-music-root]")!
    expect(root.getAttribute("data-music-card-fx")).toBe("glare")
    act(() => setCardFx("vinyl"))
    expect(root.getAttribute("data-music-card-fx")).toBe("vinyl")
    const card = await screen.findByTestId("music-album-a1")
    expect(card.querySelector("[data-music-vinyl]")).toBeTruthy()
  })
})
