import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react"
import { __resetScopedStorage } from "@/lib/plugin-sdk"
import { saveSource, _setClientFactoryForTest } from "../../sources/source-store"
import { AlbumsSection, filterAlbums, sortAlbums } from "../sections/albums-page"
import { album, fakeClient } from "./fake-client"

const A = [
  album("a", { title: "Alfa", artist: "Zed", year: 2001, durationSec: 100 }),
  album("b", { title: "Beta", artist: "Abel", year: 2020, durationSec: 900, genre: "Jazz" }),
  album("c", { title: "Cesar", artist: "Moa", year: undefined, durationSec: undefined }),
]
const ids = (l: { id: string }[]) => l.map((x) => x.id).join("")

beforeEach(() => { __resetScopedStorage(); saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" }) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe("albums: sort and filter", () => {
  it("sorts by artist, year and length; albums without the value come last", () => {
    expect(ids(sortAlbums(A, "title"))).toBe("abc")
    expect(ids(sortAlbums(A, "artist"))).toBe("bca")
    expect(ids(sortAlbums(A, "newest"))).toBe("bac")
    expect(ids(sortAlbums(A, "oldest"))).toBe("abc")
    expect(ids(sortAlbums(A, "longest"))).toBe("bac")
  })

  it("filters on title, artist, year and genre", () => {
    expect(ids(filterAlbums(A, "abel"))).toBe("b")
    expect(ids(filterAlbums(A, "2001"))).toBe("a")
    expect(ids(filterAlbums(A, "jazz"))).toBe("b")
    expect(ids(filterAlbums(A, "  "))).toBe("abc")
  })

  it("the page sorts and filters the list, and fetches the rest of the library when it needs all of it", async () => {
    const first = Array.from({ length: 60 }, (_, i) => album(`p${i}`, { title: `M ${String(i).padStart(2, "0")}`, year: 2000 }))
    const albums = vi.fn(async (offset: number) => (offset === 0 ? first : [album("late", { title: "Zzz", artist: "Abel", year: 2024 })]))
    _setClientFactoryForTest(() => fakeClient({ albums }))
    render(<AlbumsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    await screen.findByTestId("music-album-p0")
    expect(albums).toHaveBeenCalledTimes(1)
    fireEvent.change(screen.getByTestId("music-albums-filter"), { target: { value: "abel" } })
    await waitFor(() => expect(screen.getByTestId("music-album-late")).toBeTruthy())
    expect(screen.queryByTestId("music-album-p0")).toBeNull()
    fireEvent.change(screen.getByTestId("music-albums-filter"), { target: { value: "nothing here" } })
    expect(screen.getByTestId("music-albums-none")).toBeTruthy()
  })
})

describe("albums: filter row and grid", () => {
  it("lists genres most common first and decades newest first", async () => {
    const { genresOf, decadesOf } = await import("../sections/albums-page")
    const list = [album("1", { genre: "Jazz", year: 1999 }), album("2", { genre: "Rock", year: 2021 }), album("3", { genre: "rock", year: 2024 }), album("4", { genre: undefined, year: undefined })]
    expect(genresOf(list)).toEqual(["Rock", "Jazz"])
    expect(decadesOf(list)).toEqual([2020, 1990])
    expect(ids(filterAlbums(list, { genre: "ROCK" }))).toBe("23")
    expect(ids(filterAlbums(list, { decade: 1990 }))).toBe("1")
  })

  it("a genre picked in the filter row narrows the grid, and Reset brings everything back", async () => {
    _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async (offset: number) => (offset === 0 ? [album("j", { title: "Blue", genre: "Jazz" }), album("r", { title: "Loud", genre: "Rock" })] : [])) }))
    render(<AlbumsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    await screen.findByTestId("music-album-j")
    expect(screen.queryByTestId("music-albums-reset")).toBeNull()
    fireEvent.click(screen.getByTestId("music-albums-genre"))
    fireEvent.click(await screen.findByText("Jazz"))
    await waitFor(() => expect(screen.queryByTestId("music-album-r")).toBeNull())
    expect(screen.getByTestId("music-albums-genre").textContent).toContain("Jazz")
    fireEvent.click(screen.getByTestId("music-albums-reset"))
    expect(await screen.findByTestId("music-album-r")).toBeTruthy()
  })

  it("phone: two columns where each card fills its column", async () => {
    _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async (offset: number) => (offset === 0 ? [album("j"), album("k")] : [])) }))
    render(<AlbumsSection platform="phone" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    const card = await screen.findByTestId("music-album-j")
    expect(document.querySelector<HTMLElement>("[data-music-grid]")!.style.gridTemplateColumns).toBe("repeat(2, minmax(0, 1fr))")
    expect(card.style.width).toBe("100%")
    expect(card.querySelector<HTMLElement>("img, [data-music-cover]")?.style.width ?? "100%").toBe("100%")
  })

  it("Per row sets the number of columns of the desktop grid and is remembered", async () => {
    _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async (offset: number) => (offset === 0 ? [album("j")] : [])) }))
    const view = render(<AlbumsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    await screen.findByTestId("music-album-j")
    const grid = () => document.querySelector<HTMLElement>("[data-music-grid]")!
    expect(grid().getAttribute("data-music-grid-cols")).toBe("auto")
    fireEvent.click(screen.getByTestId("music-albums-columns"))
    fireEvent.click(await screen.findByText("8"))
    expect(grid().getAttribute("data-music-grid-cols")).toBe("8")
    expect(screen.getByTestId("music-album-j").style.width).toBe("100%")
    view.unmount()
    render(<AlbumsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    await screen.findByTestId("music-album-j")
    expect(grid().getAttribute("data-music-grid-cols")).toBe("8")
  })
})

describe("playlists and artists: the same row, each with its own grid size", () => {
  it("Per row is remembered separately for albums, playlists and artists", async () => {
    const { getGridColumns, setGridColumns } = await import("../grid-prefs")
    setGridColumns("playlists", 5)
    setGridColumns("artists", 9)
    expect(getGridColumns("albums")).toBe(0)
    expect(getGridColumns("playlists")).toBe(5)
    expect(getGridColumns("artists")).toBe(9)
  })

  it("Playlists has the filter row: Per row sets only its own grid, and the search narrows the list", async () => {
    const { PlaylistsSection, sortPlaylists } = await import("../sections/playlists-page")
    const { getGridColumns } = await import("../grid-prefs")
    const { playlist } = await import("./fake-client")
    _setClientFactoryForTest(() => fakeClient({ playlists: vi.fn(async () => [playlist("p1", { title: "Morning", songCount: 3 }), playlist("p2", { title: "Late drive", songCount: 40 })]) }))
    render(<PlaylistsSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    await screen.findByTestId("music-playlist-p1")
    fireEvent.click(screen.getByTestId("music-playlists-columns"))
    fireEvent.click(await screen.findByText("7"))
    expect(document.querySelector("[data-music-grid]")!.getAttribute("data-music-grid-cols")).toBe("7")
    expect(getGridColumns("playlists")).toBe(7)
    expect(getGridColumns("albums")).toBe(0)
    fireEvent.change(screen.getByTestId("music-playlists-filter"), { target: { value: "late" } })
    expect(screen.queryByTestId("music-playlist-p1")).toBeNull()
    expect(screen.getByTestId("music-playlist-p2")).toBeTruthy()
    fireEvent.click(screen.getByTestId("music-playlists-reset"))
    expect(screen.getByTestId("music-playlist-p1")).toBeTruthy()
    expect(sortPlaylists([playlist("a", { title: "B", songCount: 1 }), playlist("b", { title: "A", songCount: 9 })], "songs").map((p) => p.id)).toEqual(["b", "a"])
  })
})
