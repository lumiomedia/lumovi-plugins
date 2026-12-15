import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Icons, TV, station } from "../../../_shared/tv-kit/tv-ui"
import type { Album, Track } from "../model"
import { useMusicText } from "../music-strings"
import { musicPlayer } from "../player/engine"
import type { QueueState } from "../player/queue"
import { loadAlbums, type PageCursor } from "../library/catalog"
import { usePlayStats } from "../library/play-stats"
import { clientFor, listSources } from "../sources/source-store"
import { Cover } from "./cover"
import { albumOfAlbum, albumOfTrack, flowList, queueAlbums, recentAlbums, sameFlowAlbum, useFlowSource, type FlowAlbum } from "./cover-flow-model"
import { rememberPlayed } from "./recent"
import { RoundButton } from "./v2-parts"

/** Mittomslagets sida. Följer fönstrets höjd, så raden under alltid får plats. */
const CF = "var(--music-cf)"
const CF_SIZE = "max(200px, min(392px, calc(100vh - 508px)))"
/** Sidornas plats, lutning och ljus (ritningen: 360/490/610 px vid 392 px omslag). */
const SIDE = [
  { x: 0.918, deg: 52, light: 0.72, z: 3 },
  { x: 1.25, deg: 56, light: 0.52, z: 2 },
  { x: 1.556, deg: 58, light: 0.38, z: 1 },
]
/** Biblioteket hämtas en sida i taget, högst så här många album. */
const LIBRARY_MAX = 600

/** Hela biblioteket, sida för sida i bakgrunden. Tomt tills första sidan kommit. */
function useLibraryAlbums(on: boolean): Album[] {
  const [items, setItems] = useState<Album[]>([])
  useEffect(() => {
    if (!on) return
    let off = false
    void (async () => {
      let cursor: PageCursor = {}
      let all: Album[] = []
      for (;;) {
        let page
        try { page = await loadAlbums(listSources(), cursor) } catch { return }
        if (off) return
        all = [...all, ...page.items]
        setItems(all)
        if (!page.more || page.items.length === 0 || all.length >= LIBRARY_MAX) return
        cursor = page.next
      }
    })()
    return () => { off = true }
  }, [on])
  return items
}

const byTitle = (a: FlowAlbum, b: FlowAlbum) => a.title.localeCompare(b.title, undefined, { sensitivity: "base" })

/** Raden att bläddra i, platsen som visas, och om man lämnat det som spelas. */
export function useCoverFlow(track: Track, queue: QueueState) {
  const source = useFlowSource()
  usePlayStats()
  const library = useLibraryAlbums(source === "library")
  const current = useMemo(() => albumOfTrack(track), [track.sourceId, track.albumId, track.album, track.coverId, track.artist])
  const { list, index: home } = useMemo(() => {
    if (source === "queue") return flowList(queueAlbums(queue), current)
    if (source === "recent") return flowList(recentAlbums(40), current)
    // Sidorna kommer sorterade var för sig: sortera om, så albumet som spelas står bland sina grannar.
    const all = library.map(albumOfAlbum)
    const sorted = (all.some((a) => sameFlowAlbum(a, current)) ? all : [...all, current]).sort(byTitle)
    return flowList(sorted, current)
  }, [source, queue, library, current])
  const [browsed, setBrowsed] = useState<FlowAlbum | null>(null)
  // Ny låt från ett annat album: raden går tillbaka till det som spelas.
  useEffect(() => { setBrowsed(null) }, [current])
  const at = browsed ? list.findIndex((a) => sameFlowAlbum(a, browsed)) : -1
  const index = at >= 0 ? at : home
  const go = (i: number) => {
    const next = Math.max(0, Math.min(list.length - 1, i))
    setBrowsed(next === home ? null : list[next] ?? null)
  }
  return { list, index, home, away: index !== home, album: list[index] ?? current, go, backToPlaying: () => setBrowsed(null) }
}

/** Spela ett album ur raden. Falskt när källan inte svarar eller albumet är tomt. */
export async function playFlowAlbum(a: FlowAlbum): Promise<boolean> {
  if (!a.id) return false
  const src = listSources().find((s) => s.id === a.sourceId)
  if (!src) return false
  try {
    const r = await clientFor(src).album(a.id)
    if (r.tracks.length === 0) return false
    musicPlayer.play(r.tracks, 0, r.album.title)
    rememberPlayed({ kind: "album", id: a.id, sourceId: a.sourceId, title: r.album.title, subtitle: r.album.artist, ...(r.album.coverId ? { coverId: r.album.coverId } : {}) })
    return true
  } catch { return false }
}

/** Omslagen: ett skarpt i mitten, tre lutade och nedtonade på var sida. */
export function CoverFlow({ list, index, onIndex }: { list: FlowAlbum[]; index: number; onIndex(i: number): void }) {
  const { mt } = useMusicText()
  const slots: ReactNode[] = []
  for (let o = -3; o <= 3; o++) {
    const a = list[index + o]
    if (!a) continue
    const side = o === 0 ? null : SIDE[Math.abs(o) - 1]!
    const dir = o < 0 ? -1 : 1
    const label = `${a.title} – ${a.artist}`
    const box = {
      position: "absolute" as const, left: "50%", top: "50%",
      width: side ? `calc(${CF} * 0.765)` : CF, height: side ? `calc(${CF} * 0.765)` : CF,
      marginLeft: side ? `calc(${CF} * -0.3825)` : `calc(${CF} / -2)`, marginTop: side ? `calc(${CF} * -0.3825)` : `calc(${CF} / -2)`,
      transform: side ? `translateX(calc(${CF} * ${dir * side.x})) rotateY(${-dir * side.deg}deg)` : "none",
      zIndex: side ? side.z : 5, filter: side ? `brightness(${side.light})` : "none",
      transition: "transform 260ms ease, filter 260ms ease, width 260ms ease, height 260ms ease, margin 260ms ease",
      borderRadius: side ? 12 : 14, cursor: side ? "pointer" : "default",
    }
    const cover = <Cover sourceId={a.sourceId} coverId={a.coverId} title={a.title} size={side ? 300 : 392} radius={side ? 12 : 14}
      style={{ width: "100%", height: "100%", boxShadow: side ? "0 24px 60px rgba(0,0,0,0.55)" : "0 30px 80px rgba(0,0,0,0.65)" }} />
    slots.push(side
      ? <div key={`${a.sourceId}:${a.id ?? a.title}`} {...station(() => onIndex(index + o), undefined, { "data-testid": `music-flow-side-${o}`, "aria-label": label })} style={box}>{cover}</div>
      : <div key={`${a.sourceId}:${a.id ?? a.title}`} data-testid="music-flow-centre" role="img" aria-label={label} style={box}>{cover}</div>)
  }
  const arrow = (dir: -1 | 1) => (index + dir < 0 || index + dir >= list.length ? null : (
    <div style={{ position: "absolute", [dir < 0 ? "left" : "right"]: 0, top: "50%", marginTop: -24, zIndex: 6 }}>
      <RoundButton testId={dir < 0 ? "music-flow-prev" : "music-flow-next"} label={mt(dir < 0 ? "flowPrev" : "flowNext")} size={48} onPress={() => onIndex(index + dir)} style={{ background: "rgba(0,0,0,0.6)", color: TV.text }}>
        {dir < 0 ? <Icons.ChevronLeft size={22} /> : <svg width={22} height={22} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
      </RoundButton>
    </div>
  ))
  return (
    <div data-testid="music-flow" role="group" aria-label={mt("flowBrowse")}
      style={{ ["--music-cf" as never]: CF_SIZE, position: "relative", width: "100%", height: CF, perspective: 1600, flexShrink: 0 }}>
      {slots}
      {arrow(-1)}
      {arrow(1)}
    </div>
  )
}
