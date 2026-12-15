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
