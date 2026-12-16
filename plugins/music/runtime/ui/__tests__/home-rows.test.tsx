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

  it("the card animation choice is carried by each card, and vinyl gives every card a record", async () => {
    const { MusicPage } = await import("../music-page")
    const { setCardFx } = await import("../card-fx")
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient())
    render(<MusicPage pageId="music" onNavigate={() => {}} onOpenDetails={() => {}} />)
    const card = await screen.findByTestId("music-album-a1")
    expect(card.getAttribute("data-fx")).toBe("glare")
    act(() => setCardFx("vinyl"))
    expect(card.getAttribute("data-fx")).toBe("vinyl")
    expect(card.querySelector("[data-music-vinyl]")).toBeTruthy()
  })

  it("a row can have its own animation; the others keep the standard one", async () => {
    const { setHomeRowFx } = await import("../home-rows")
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient({ playlists: async () => [{ id: "p1", sourceId: "src-1", title: "List", songCount: 3 }] }))
    render(<MusicHome platform="desktop" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    const card = await screen.findByTestId("music-album-a1")
    act(() => setHomeRowFx("recent", "vinyl"))
    expect(card.getAttribute("data-fx")).toBe("vinyl")
    expect((await screen.findByTestId("music-playlist-p1")).getAttribute("data-fx")).toBe("glare")
    act(() => setHomeRowFx("recent", null))
    expect(card.getAttribute("data-fx")).toBe("glare")
    expect(getHomeLayout().fx).toEqual({})
  })

  it("Expand: the cover keeps its size and a glass panel with the album's facts and a Play button folds out", async () => {
    const { setHomeRowFx } = await import("../home-rows")
    const { getPlayerSnapshot, _resetPlayerForTest } = await import("../../player/engine")
    const { useFakeAudio } = await import("./player-fixture")
    useFakeAudio()
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient({ newestAlbums: async () => [album("a1", { title: "Kvällsljus", genre: "Jazz", year: 2021, songCount: 9, durationSec: 2400 })] }))
    setHomeRowFx("recent", "expand")
    render(<MusicHome platform="desktop" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    const card = await screen.findByTestId("music-album-a1")
    expect(card.getAttribute("data-fx")).toBe("expand")
    const panel = card.querySelector<HTMLElement>("[data-music-expand]")!
    expect(panel.textContent).toContain("Lina Holm")
    expect(panel.textContent).toContain("2021")
    expect(panel.textContent).toContain("Jazz")
    expect(panel.textContent).toContain("9 songs")
    expect(panel.textContent).toContain("40 min")
    fireEvent.click(screen.getByTestId("music-album-a1-play"))
    await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe("1"))
    _resetPlayerForTest()
  })

  it("each row has an Animation choice in the settings", async () => {
    render(<HomeRowsSettings platform="desktop" />)
    fireEvent.click(screen.getByTestId("music-homerow-fx-random"))
    fireEvent.click(await screen.findByTestId("music-menu-expand"))
    expect(getHomeLayout().fx).toEqual({ random: "expand" })
    expect(screen.getByTestId("music-homerow-fx-random").textContent).toContain("Expand")
    // Rader utan omslagskort (utvalt album, snabbval, mixar, stämningar) har inget val.
    expect(screen.queryByTestId("music-homerow-fx-quick")).toBeNull()
  })

  it("touch has no hover: a long press shows the row's animation, a press elsewhere closes it", async () => {
    const { setHomeRowFx } = await import("../home-rows")
    const { setHeldCard } = await import("../card-fx")
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient())
    setHomeRowFx("recent", "expand")
    render(<MusicHome platform="phone" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    const card = await screen.findByTestId("music-album-a1")
    // Expandera gäller också telefonens mindre kort.
    expect(card.getAttribute("data-fx")).toBe("expand")
    // Telefonens låga kort: Spela är en ikon i hörnet, så texten får höjden.
    const play = screen.getByTestId("music-album-a1-play")
    expect(play.hasAttribute("data-play-icon")).toBe(true)
    expect(play.textContent).toBe("")
    expect(play.style.position).toBe("absolute")
    expect(card.hasAttribute("data-hold")).toBe(true)
    expect(card.hasAttribute("data-fx-on")).toBe(false)
    act(() => setHeldCard("music-album-a1"))
    expect(card.getAttribute("data-fx-on")).toBe("1")
    fireEvent.pointerDown(document.body)
    expect(card.hasAttribute("data-fx-on")).toBe(false)
  })

  it("phone: the quick picks are four icon buttons in one row, and the mixes are tickets as on the desktop", async () => {
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient({ randomSongs: async () => Array.from({ length: 40 }, (_, i) => track(String(i + 1), { albumId: `x${i % 5}`, year: 2000 + (i % 20), genre: i % 2 ? "Jazz" : "Rock" })) }))
    render(<MusicHome platform="phone" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    // Fyra runda ikonknappar i en rad som fyller bredden, namnet under.
    const quick = await screen.findByTestId("music-quick-shuffle")
    expect(screen.getByTestId("music-quick-row").style.gridTemplateColumns).toBe("repeat(4, minmax(0, 1fr))")
    expect(quick.hasAttribute("data-music-quick-icon")).toBe(true)
    expect(quick.style.flexDirection).toBe("column")
    expect(quick.textContent).toBe("Shuffle all")
    const mix = await waitFor(() => { const m = document.querySelector<HTMLElement>("[data-music-mix-flat]"); expect(m).toBeTruthy(); return m! })
    expect(mix.style.width).toBe("236px")
    expect(mix.textContent).toContain("№ 01")
  })

  it("phone: Continue listening takes the full width; with several the row scrolls sideways and the next card shows", async () => {
    const { rememberPlayed } = await import("../recent")
    saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
    _setClientFactoryForTest(() => fakeClient())
    rememberPlayed({ kind: "album", id: "r1", sourceId: "src-1", title: "One", subtitle: "A" })
    const one = render(<MusicHome platform="phone" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    expect((await screen.findByTestId("music-continue-r1")).style.flex).toBe("0 0 100%")
    one.unmount()
    rememberPlayed({ kind: "album", id: "r2", sourceId: "src-1", title: "Two", subtitle: "B" })
    render(<MusicHome platform="phone" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    expect((await screen.findByTestId("music-continue-r2")).style.flex).toBe("0 0 calc(100% - 36px)")
    expect(screen.getByTestId("music-continue-row").style.overflowX).toBe("auto")
  })
})
