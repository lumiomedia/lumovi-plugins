import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { __resetScopedStorage } from "@/lib/plugin-sdk"
import { saveSource, _setClientFactoryForTest } from "../../sources/source-store"
import { musicPlayer, getPlayerSnapshot, _resetPlayerForTest } from "../../player/engine"
import { NowPlaying } from "../now-playing"
import { setFlowSource } from "../cover-flow-model"
import { AudioSection } from "../sections/audio-page"
import { album, fakeClient, track } from "./fake-client"
import { useFakeAudio } from "./player-fixture"
import { _browseBackdropForTest as getBrowseForTest } from "../backdrop-store"

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const albums = vi.fn(async () => [album("a0", { title: "Aurora" }), album("a1", { title: "Kvällsljus" }), album("a2", { title: "Zenit" })])

beforeEach(async () => {
  __resetScopedStorage()
  saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
  _setClientFactoryForTest(() => fakeClient({ albums }))
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

const open = async (side: "closed" | "queue" | "lyrics", onOpenAlbum = vi.fn()) => {
  musicPlayer.play([track("1"), track("2")], 0, "Kvällsljus")
  await flush()
  const view = render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} side={side} onSide={() => {}} onOpenAlbum={onOpenAlbum}><div data-testid="queue-stub" /></NowPlaying>)
  await flush()
  return { view, onOpenAlbum }
}

describe("now playing cover flow (desktop)", () => {
  it("a closed panel shows the cover flow, with the song that plays under it", async () => {
    await open("closed")
    expect(screen.getByTestId("music-now-playing").getAttribute("data-np-view")).toBe("flow")
    expect(screen.getByTestId("music-flow-centre").getAttribute("aria-label")).toBe("Kvällsljus – Lina Holm")
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Song 1")
    expect(screen.getByTestId("music-np-toggle")).toBeTruthy()
    expect(screen.getByTestId("music-np-tools")).toBeTruthy()
  })

  it("a long row goes round, so there are covers on both sides also at the first album", async () => {
    const many = Array.from({ length: 9 }, (_, i) => album(`m${i}`, { title: `M${i}` }))
    _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async () => many) }))
    musicPlayer.play([track("1", { albumId: "m0", album: "M0" })], 0, "M0")
    await flush()
    render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} side="closed" onSide={() => {}}><div /></NowPlaying>)
    await flush()
    expect(screen.getByTestId("music-flow-centre").getAttribute("aria-label")).toContain("M0")
    expect(screen.getByTestId("music-flow-side--1").getAttribute("aria-label")).toContain("M8")
    expect(screen.getByTestId("music-flow-side-1").getAttribute("aria-label")).toContain("M1")
    fireEvent.click(screen.getByTestId("music-flow-prev"))
    expect(screen.getByTestId("music-flow-centre").getAttribute("aria-label")).toContain("M8")
  })

  it("the depth sits in each cover's own transform (WebKit drew the row flat with perspective on the parent), and side covers are not focus stations", async () => {
    await open("closed")
    const side = screen.getByTestId("music-flow-side-1")
    expect(side.style.transform.startsWith("perspective(1600px)")).toBe(true)
    expect(screen.getByTestId("music-flow").style.perspective).toBe("")
    expect(side.hasAttribute("data-f")).toBe(false)
  })

  it("an open panel is the docked view as before, without cover flow", async () => {
    await open("queue")
    expect(screen.queryByTestId("music-flow")).toBeNull()
    expect(screen.getByTestId("music-np-docked-left")).toBeTruthy()
    expect(screen.getByTestId("queue-stub")).toBeTruthy()
  })

  it("the library is browsed in title order around the album that plays", async () => {
    await open("closed")
    expect(screen.getByTestId("music-flow-side--1").getAttribute("aria-label")).toBe("Aurora – Lina Holm")
    expect(screen.getByTestId("music-flow-side-1").getAttribute("aria-label")).toBe("Zenit – Lina Holm")
  })

  it("browsing shows the other album and its actions, and never changes what plays", async () => {
    await open("closed")
    fireEvent.click(screen.getByTestId("music-flow-next"))
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Zenit")
    expect(screen.getByTestId("music-flow-actions")).toBeTruthy()
    expect(screen.queryByTestId("music-np-tools")).toBeNull()
    expect(screen.queryByTestId("music-flow-next")).toBeNull()
    expect(getPlayerSnapshot().queue.current?.id).toBe("1")
    fireEvent.click(screen.getByTestId("music-flow-back"))
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Song 1")
  })

  it("Play album plays the browsed album and the row follows it", async () => {
    await open("closed")
    fireEvent.click(screen.getByTestId("music-flow-side-1"))
    fireEvent.click(screen.getByTestId("music-flow-play"))
    await flush()
    expect(getPlayerSnapshot().queue.contextLabel).toBe("Album a2")
    expect(screen.queryByTestId("music-flow-actions")).toBeNull()
  })

  it("View album hands the album to the page", async () => {
    const { onOpenAlbum } = await open("closed")
    fireEvent.click(screen.getByTestId("music-flow-side--1"))
    fireEvent.click(screen.getByTestId("music-flow-open"))
    expect(onOpenAlbum).toHaveBeenCalledWith({ id: "a0", sourceId: "src-1", title: "Aurora", artist: "Lina Holm" })
  })

  it("with the queue chosen the row holds the albums of the queue and the library is not asked", async () => {
    albums.mockClear()
    setFlowSource("queue")
    musicPlayer.play([track("1"), track("2", { albumId: "b9", album: "Annat" })], 0, "Mix")
    await flush()
    render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} side="closed" onSide={() => {}}><div /></NowPlaying>)
    await flush()
    expect(screen.getByTestId("music-flow-side-1").getAttribute("aria-label")).toBe("Annat – Lina Holm")
    expect(screen.queryByTestId("music-flow-side--1")).toBeNull()
    expect(albums).not.toHaveBeenCalled()
  })

  it("the choice lives under Audio on the desktop only", async () => {
    const view = render(<AudioSection platform="desktop" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    fireEvent.click(screen.getByTestId("music-audio-flow-recent"))
    expect(screen.getByTestId("music-audio-flow-recent").getAttribute("aria-checked")).toBe("true")
    view.unmount()
    render(<AudioSection platform="phone" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    expect(screen.queryByTestId("music-audio-flow-recent")).toBeNull()
  })

  it("a swipe or a sideways scroll browses the row, and a drag is not a click on the cover it ends on", async () => {
    await open("closed")
    const flow = screen.getByTestId("music-flow")
    // Dra åt vänster: nästa album.
    fireEvent.pointerDown(flow, { clientX: 400, pointerType: "touch" })
    fireEvent.pointerMove(flow, { clientX: 300, pointerType: "touch" })
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Zenit")
    fireEvent.click(screen.getByTestId("music-flow-side--1"))
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Zenit")
    fireEvent.pointerUp(flow, { clientX: 300, pointerType: "touch" })
    await flush()
    // Styrplattans tvåfingersvep åt andra hållet: två album tillbaka.
    fireEvent.wheel(flow, { deltaX: -200, deltaY: 0 })
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Aurora")
    expect(getPlayerSnapshot().queue.current?.id).toBe("1")
  })

  it("the background follows the album in the middle while browsing, and returns with Back", async () => {
    await open("closed")
    const glow = () => document.querySelector<HTMLElement>("[data-music-np-glow]")!.style.backgroundImage
    expect(glow()).toContain("al-a1")
    fireEvent.click(screen.getByTestId("music-flow-next"))
    await flush()
    expect(glow()).toContain("al-a2")
    expect(getBrowseForTest()).toEqual({ sourceId: "src-1", coverId: "al-a2" })
    fireEvent.click(screen.getByTestId("music-flow-back"))
    await flush()
    expect(glow()).toContain("al-a1")
    expect(getBrowseForTest()).toBeNull()
  })
})

describe("now playing cover flow (TV)", () => {
  const openTv = async () => {
    musicPlayer.play([track("1"), track("2")], 0, "Kvällsljus")
    await flush()
    const view = render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} />)
    await flush()
    return view
  }

  it("the Cover mode is a tilted cover flow by default (Jerry 2026-12-17); one remote station, no filters", async () => {
    await openTv()
    const flow = screen.getByTestId("music-flow")
    expect(flow.getAttribute("data-flow-tv")).toBe("tilt")
    expect(flow.hasAttribute("data-f")).toBe(true)
    const side = screen.getByTestId("music-flow-side-1")
    expect(side.hasAttribute("data-f")).toBe(false)
    expect(side.style.transform).toContain("rotateY")
    expect(side.style.filter).toBe("none")
    expect(screen.queryByTestId("music-flow-next")).toBeNull()
    expect(screen.getByTestId("music-flow-title").style.fontSize).toBe("44px")
  })

  it("the remote browses with left and right and OK plays the album in the middle; at the end the key is let through", async () => {
    await openTv()
    const flow = screen.getByTestId("music-flow")
    fireEvent.keyDown(flow, { key: "ArrowRight" })
    expect(screen.getByTestId("music-flow-title").textContent).toBe("Zenit")
    expect(getPlayerSnapshot().queue.current?.id).toBe("1")
    const passed = fireEvent.keyDown(flow, { key: "ArrowRight" })
    expect(passed).toBe(true)
    expect(screen.getByTestId("music-flow-play").style.minHeight).toBe("56px")
    fireEvent.keyDown(flow, { key: "Enter" })
    await flush()
    expect(getPlayerSnapshot().queue.contextLabel).toBe("Album a2")
  })

  it("the menu follows the album browsed with the remote, and lets it go when Now Playing closes (Jerry 2026-12-18)", async () => {
    const view = await openTv()
    fireEvent.keyDown(screen.getByTestId("music-flow"), { key: "ArrowRight" })
    await flush()
    expect(getBrowseForTest()).toEqual({ sourceId: "src-1", coverId: "al-a2" })
    view.unmount()
    expect(getBrowseForTest()).toBeNull()
  })

  it("the setting turns it off (the old cover view) or tilts the covers", async () => {
    const { setTvFlow } = await import("../cover-flow-model")
    setTvFlow("off")
    const view = await openTv()
    expect(screen.queryByTestId("music-flow")).toBeNull()
    expect(screen.getByTestId("music-np-mode-cover")).toBeTruthy()
    view.unmount()
    setTvFlow("tilt")
    render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} />)
    await flush()
    expect(screen.getByTestId("music-flow").getAttribute("data-flow-tv")).toBe("tilt")
    expect(screen.getByTestId("music-flow-side-1").style.transform).toContain("rotateY")
  })

  it("the queue opens the way lyrics do: the split view with the queue in the right column, and no cover flow", async () => {
    musicPlayer.play([track("1"), track("2")], 0, "Kvällsljus")
    await flush()
    const stub = <div data-testid="queue-stub" />
    const view = render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} queueOpen={false}>{null}</NowPlaying>)
    await flush()
    expect(screen.getByTestId("music-flow")).toBeTruthy()
    view.rerender(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} queueOpen>{stub}</NowPlaying>)
    await flush()
    expect(screen.queryByTestId("music-flow")).toBeNull()
    const column = screen.getByTestId("music-np-queue-column")
    expect(column.contains(screen.getByTestId("queue-stub"))).toBe(true)
    // Kön ritas en gång, i kolumnen — inte också som en panel över vyn.
    expect(screen.getAllByTestId("queue-stub")).toHaveLength(1)
    expect(screen.getByText("Song 1")).toBeTruthy()
  })

  it("Split and Lyrics are untouched", async () => {
    await openTv()
    fireEvent.click(screen.getByTestId("music-np-mode-lyrics"))
    expect(screen.queryByTestId("music-flow")).toBeNull()
  })
})
