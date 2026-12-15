import { afterEach, beforeEach, describe, expect, it } from "vitest"
import { cleanup, render, screen, waitFor } from "@testing-library/react"
import { __resetScopedStorage, __setTvModeForTests } from "@/lib/plugin-sdk"
import { saveSource, _setClientFactoryForTest } from "../../sources/source-store"
import { _resetPoolForTest } from "../../library/pool"
import { MusicHome } from "../music-home"
import { MusicStyles } from "../music-styles"
import { ArtistsSection } from "../sections/artists-page"
import { fakeClient, track } from "./fake-client"

const pool = ["1", "2", "3", "4", "5", "6"].map((n) => track(n, { albumId: `a${n}`, album: `Album ${n}`, genre: "Jazz", year: 2020, coverId: `c${n}` }))
const nav = () => ({ openAlbum: () => {}, openPlaylist: () => {}, openSources: () => {}, openParty: () => {} })

beforeEach(() => {
  __resetScopedStorage(); _resetPoolForTest(); __setTvModeForTests(true)
  saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
  _setClientFactoryForTest(() => fakeClient({ randomSongs: async () => pool, artists: async () => [{ id: "r1", sourceId: "src-1", name: "ABBA", albumCount: 2 }] }))
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); __setTvModeForTests(false) })

describe("TV follows the desktop structure, in TV measures", () => {
  it("home: no header, the bare featured album, pills (56 high, text 21) with party mode", async () => {
    render(<MusicHome platform="tv" framed {...nav()} />)
    const featured = await screen.findByTestId("music-featured")
    expect(featured.hasAttribute("data-featured-bare")).toBe(true)
    expect(screen.queryByTestId("music-stats")).toBeNull()
    const play = screen.getByTestId("music-featured-play")
    expect(play.style.minHeight).toBe("56px")
    expect(play.style.fontSize).toBe("21px")
    expect(play.hasAttribute("data-init")).toBe(true)
    const pill = screen.getByTestId("music-quick-shuffle")
    expect(pill.style.height).toBe("56px")
    expect(pill.style.fontSize).toBe("21px")
    expect(screen.getByTestId("music-open-party").style.height).toBe("56px")
  })

  it("every new control on the home page is a remote station", async () => {
    render(<MusicHome platform="tv" framed {...nav()} />)
    await screen.findByTestId("music-featured")
    await waitFor(() => expect(screen.getByTestId("music-row-random-a1")).toBeTruthy())
    for (const id of ["music-featured-play", "music-featured-queue", "music-featured-view", "music-quick-shuffle", "music-open-party", "music-row-random-a1"]) {
      expect(screen.getByTestId(id).hasAttribute("data-f"), id).toBe(true)
    }
  })

  it("the mini player stands in the top right corner of the home page", async () => {
    render(<MusicHome platform="tv" framed {...nav()} topRight={<div data-testid="mini-stub" />} />)
    await screen.findByTestId("music-featured")
    expect(screen.getByTestId("mini-stub").parentElement!.hasAttribute("data-music-home-corner")).toBe(true)
  })

  it("artists are round portraits with TV text sizes", async () => {
    render(<ArtistsSection platform="tv" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} openArtist={() => {}} />)
    const card = await screen.findByTestId("music-artist-ABBA")
    expect(card.style.flexDirection).toBe("column")
    expect((card.children[1] as HTMLElement).style.fontSize).toBe("23px")
    expect((card.children[2] as HTMLElement).style.fontSize).toBe("19px")
  })
})

describe("vision mode on the phone", () => {
  it("the phone page and the tab bar scale with the rest of the text scale; TV is left alone", () => {
    render(<MusicStyles />)
    const css = document.querySelector("[data-music-styles]")!.textContent ?? ""
    expect(css).toContain("[data-music-root][data-lt-phone=\"1\"]")
    expect(css).toContain(":root[data-large-text]:not([data-tv=")
    expect(css).toContain("zoom: var(--lt-text, 1)")
  })
})
