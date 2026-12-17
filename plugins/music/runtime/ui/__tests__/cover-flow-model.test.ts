import { beforeEach, describe, expect, it } from "vitest"
import { __resetScopedStorage } from "@/lib/plugin-sdk"
import { recordPlay } from "../../library/play-stats"
import { EMPTY_QUEUE } from "../../player/queue"
import { albumOfTrack, flowList, getFlowSource, queueAlbums, recentAlbums, sameFlowAlbum, setFlowSource } from "../cover-flow-model"
import { track } from "./fake-client"

beforeEach(() => { __resetScopedStorage() })

const a = (n: string, albumId: string) => track(n, { albumId, album: `Album ${albumId}`, coverId: `c-${albumId}` })

describe("cover flow model", () => {
  it("the queue gives each album once, in playing order", () => {
    const q = { ...EMPTY_QUEUE, history: [a("1", "x")], current: a("2", "x"), upNext: [a("3", "y"), a("4", "x"), a("5", "z")] }
    expect(queueAlbums(q).map((x) => x.id)).toEqual(["x", "y", "z"])
  })

  it("songs without an album id are grouped by the album name", () => {
    const q = { ...EMPTY_QUEUE, current: track("1", { albumId: undefined, album: "Demo" }), upNext: [track("2", { albumId: undefined, album: "Demo" })] }
    const list = queueAlbums(q)
    expect(list).toHaveLength(1)
    expect(list[0]!.id).toBeUndefined()
    expect(list[0]!.title).toBe("Demo")
  })

  it("recently played lists albums newest first", () => {
    recordPlay(a("1", "x"), 1000)
    recordPlay(a("2", "y"), 3000)
    recordPlay(a("3", "x"), 2000)
    expect(recentAlbums(10).map((x) => x.id)).toEqual(["y", "x"])
  })

  it("the album that plays is always in the list, and the centre starts on it", () => {
    const current = albumOfTrack(a("9", "now"))
    const { list, index } = flowList([albumOfTrack(a("1", "x")), albumOfTrack(a("2", "y"))], current)
    expect(list[index]).toBe(current)
    expect(list).toHaveLength(3)
    const again = flowList([albumOfTrack(a("1", "x")), albumOfTrack(a("7", "now")), albumOfTrack(a("2", "y"))], current)
    expect(again.index).toBe(1)
    expect(again.list).toHaveLength(3)
    expect(sameFlowAlbum(again.list[1]!, current)).toBe(true)
  })

  it("the album you open stands in the middle with albums on both sides, also when it is first in the library (Jerry 2026-12-17)", () => {
    const ids = ["a", "b", "c", "d", "e", "f", "g"]
    const albums = ids.map((id, i) => albumOfTrack(a(String(i), id)))
    const first = flowList(albums, albums[0]!)
    expect(first.index).toBe(3)
    expect(first.list.map((x) => x.id)).toEqual(["e", "f", "g", "a", "b", "c", "d"])
    const last = flowList(albums, albums[6]!)
    expect(last.index).toBe(3)
    expect(last.list[3]!.id).toBe("g")
    // Ett album som inte finns i raden hamnar också i mitten.
    const outside = flowList(albums, albumOfTrack(a("99", "zz")))
    expect(outside.list).toHaveLength(8)
    expect(outside.list[outside.index]!.id).toBe("zz")
    expect(outside.index).toBe(4)
  })

  it("the choice of what to browse is remembered, and starts on the library", () => {
    expect(getFlowSource()).toBe("library")
    setFlowSource("queue")
    expect(getFlowSource()).toBe("queue")
  })
})
