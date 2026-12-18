import { afterEach, beforeEach, describe, expect, it, vi } from "vitest"
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react"
import { __resetScopedStorage } from "@/lib/plugin-sdk"
import { saveSource, _setClientFactoryForTest } from "../../sources/source-store"
import { musicPlayer, _resetPlayerForTest } from "../../player/engine"
import { NowPlaying, setNowPlayingMode } from "../now-playing"
import { setNpStartMode } from "../np-start-mode"
import { AudioSection } from "../sections/audio-page"
import { album, fakeClient, track } from "./fake-client"
import { useFakeAudio } from "./player-fixture"

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: "src-1", kind: "subsonic", label: "NAS", url: "http://nas.local:4533", user: "u" })
  _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async () => [album("a1")]) }))
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

const openTv = async () => {
  musicPlayer.play([track("1"), track("2")], 0, "Kvällsljus")
  await flush()
  const view = render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} />)
  await flush()
  return view
}
const chosen = () => screen.getAllByRole("radio").find((r) => r.getAttribute("data-testid")?.startsWith("music-np-mode-") && r.getAttribute("aria-checked") === "true")?.getAttribute("data-testid")

describe("which mode full screen opens in (Jerry 2026-12-18: Cover by default, not Split)", () => {
  it("opens in Cover by default even after Split was picked last time", async () => {
    const first = await openTv()
    fireEvent.click(screen.getByTestId("music-np-mode-split"))
    expect(chosen()).toBe("music-np-mode-split")
    first.unmount()
    await openTv()
    expect(chosen()).toBe("music-np-mode-cover")
  })

  it("the setting can make it open in Split, or in the mode used last", async () => {
    setNpStartMode("split")
    const a = await openTv()
    expect(chosen()).toBe("music-np-mode-split")
    a.unmount()
    setNpStartMode("last")
    const b = await openTv()
    fireEvent.click(screen.getByTestId("music-np-mode-lyrics"))
    b.unmount()
    await openTv()
    expect(chosen()).toBe("music-np-mode-lyrics")
  })

  it("opening from the lyrics card still opens the lyrics, once", async () => {
    setNowPlayingMode("split")
    const a = await openTv()
    expect(chosen()).toBe("music-np-mode-split")
    a.unmount()
    await openTv()
    expect(chosen()).toBe("music-np-mode-cover")
  })

  it("the choice lives under Audio", async () => {
    render(<AudioSection platform="tv" pushLayer={() => () => {}} openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} />)
    fireEvent.click(screen.getByTestId("music-audio-np-start-split"))
    expect(screen.getByTestId("music-audio-np-start-split").getAttribute("aria-checked")).toBe("true")
    expect(screen.getByTestId("music-audio-np-start-cover").getAttribute("aria-checked")).toBe("false")
    expect(screen.getByTestId("music-audio-np-start-last")).toBeTruthy()
  })
})
