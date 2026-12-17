import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { useArrowSteps } from './arrow-keys'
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
/*
  Bredden räknas mot scenen runt raden (`container-type` på FlowStage), inte mot
  fönstret: i appen är menyn smalare än i provsidan, och med `100vw - 130px`
  gick de yttersta omslagen ända ut i menyn och fönsterkanten (Jerry
  2026-12-16). Raden är 3,79 omslag bred med lutningen; scenen har 44 px luft
  på var sida, så `+ 44px` lämnar ~22 px till menyn och kanten.
*/
const CF_SIZE = "max(180px, min(340px, calc(100vh - 420px), calc((100cqw + 44px) / 3.79)))"
/** Djupet i 3D-raden. Står i varje omslags egen transform, se `box` nedan. */
const PERSPECTIVE = "perspective(1600px)"
/** Från så här många album går raden runt: det finns alltid omslag på båda sidor. */
export const FLOW_WRAP_MIN = 7
/** Platsen i en rad som går runt (eller stannar i ändarna när den är för kort). */
export function flowIndex(i: number, count: number, wrap = count >= FLOW_WRAP_MIN): number {
  if (count <= 0) return 0
  return wrap ? ((i % count) + count) % count : Math.max(0, Math.min(count - 1, i))
}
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
    const next = flowIndex(i, list.length)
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
/** Så långt (px) ett svep eller en sidoscroll ska gå för att bläddra ett album. */
export const FLOW_STEP_PX = 90

export interface CoverFlowTv {
  /** Mittomslagets sida i scenens designpixlar (TV:ns `vh` är inte skärmens, så storleken är fast). */
  size: number
  /** Lutade omslag (3D) eller platta bredvid varandra. */
  tilt: boolean
  /** OK på raden: spela albumet i mitten (när man bläddrat bort från det som spelas). */
  onActivate?: () => void
  /** ▴ från raden: dit (Spelas nu-lägets Omslag/Delad/Text, som annars inte gick att nå med fjärren). */
  up?: string
}

export function CoverFlow({ list, index, onIndex, tv }: { list: FlowAlbum[]; index: number; onIndex(i: number): void; /** TV: fjärrstyrd rad, se CoverFlowTv. */ tv?: CoverFlowTv }) {
  const { mt } = useMusicText()
  /*
    SVEP OCH SIDOSCROLL (Jerry 2026-12-15: "ska gå att sidoscrolla med touch").
    Ett drag med finger eller mus bläddrar ett album per FLOW_STEP_PX, och
    styrplattans tvåfingersvep (hjulets deltaX) gör detsamma. Ett drag räknas
    inte som ett klick på omslaget man släpper på.
  */
  const rootRef = useRef<HTMLDivElement | null>(null)
  const live = useRef({ index, count: list.length, onIndex })
  live.current = { index, count: list.length, onIndex }
  // Datorn: vänster/höger bläddrar (arrow-keys.ts); coverflow ligger över hemmet och tar då tangenterna från heron.
  useArrowSteps((d) => { const next = flowIndex(live.current.index + d, live.current.count, live.current.count >= FLOW_WRAP_MIN); if (next !== live.current.index) live.current.onIndex(next) }, !tv && list.length > 1)
  const drag = useRef<{ x: number; from: number; moved: boolean } | null>(null)
  // TV går inte runt: i ändarna ska fjärrens vänster/höger kunna lämna raden.
  const wrap = !tv && list.length >= FLOW_WRAP_MIN
  const clamp = (i: number) => flowIndex(i, live.current.count, !tv && live.current.count >= FLOW_WRAP_MIN)
  const onPointerDown = (e: React.PointerEvent) => { if (e.pointerType === 'mouse' && e.button !== 0) return; drag.current = { x: e.clientX, from: live.current.index, moved: false } }
  const onPointerMove = (e: React.PointerEvent) => {
    const d = drag.current
    if (!d) return
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 10) d.moved = true
    const next = clamp(d.from - Math.round(dx / FLOW_STEP_PX))
    if (next !== live.current.index) live.current.onIndex(next)
  }
  const endDrag = () => { const d = drag.current; drag.current = d?.moved ? { ...d, x: NaN } : null; if (d?.moved) setTimeout(() => { drag.current = null }, 0) }
  const onClickCapture = (e: React.MouseEvent) => { if (drag.current?.moved) { e.preventDefault(); e.stopPropagation() } }
  useEffect(() => {
    const el = rootRef.current
    if (!el) return
    let acc = 0
    let idle: ReturnType<typeof setTimeout> | null = null
    const onWheel = (e: WheelEvent) => {
      const dx = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.shiftKey ? e.deltaY : 0
      if (dx === 0) return
      // Annars tar webbläsaren svepet som "bakåt i historiken".
      e.preventDefault()
      acc += dx
      const steps = Math.trunc(acc / FLOW_STEP_PX)
      if (steps !== 0) { acc -= steps * FLOW_STEP_PX; live.current.onIndex(clamp(live.current.index + steps)) }
      if (idle) clearTimeout(idle)
      idle = setTimeout(() => { acc = 0 }, 180)
    }
    el.addEventListener('wheel', onWheel, { passive: false })
    return () => { el.removeEventListener('wheel', onWheel); if (idle) clearTimeout(idle) }
  }, [])
  const slots: ReactNode[] = []
  for (let o = -3; o <= 3; o++) {
    const a = list[wrap ? flowIndex(index + o, list.length, true) : index + o]
    if (!a) continue
    const side = o === 0 ? null : SIDE[Math.abs(o) - 1]!
    const dir = o < 0 ? -1 : 1
    const label = `${a.title} – ${a.artist}`
    const box = {
      position: "absolute" as const, left: "50%", top: "50%",
      width: side ? `calc(${CF} * 0.765)` : CF, height: side ? `calc(${CF} * 0.765)` : CF,
      marginLeft: side ? `calc(${CF} * -0.3825)` : `calc(${CF} / -2)`, marginTop: side ? `calc(${CF} * -0.3825)` : `calc(${CF} / -2)`,
      // TV platt: omslagen står bredvid varandra (0,84 × sidan per steg), ingen 3D. TV dämpar med en mörk hinna i stället för filter (ett filter per omslag blir egna lager på en svag box).
      /*
        DJUPET STÅR I OMSLAGETS EGEN TRANSFORM, inte som `perspective` på raden.
        WebKit (Mac-appen) ritade raden platt tills man rörde den: förälderns
        perspektiv slog inte till vid första ritningen (Jerry 2026-12-16,
        återskapat i WebKit). Alla omslag är centrerade på radens mitt, så
        `perspective()` först i transformen ger exakt samma bild.
      */
      transform: side ? (tv && !tv.tilt ? `translateX(calc(${CF} * ${dir * (0.5 + 0.3825 + 0.06 + (Math.abs(o) - 1) * 0.82)}))` : `${PERSPECTIVE} translateX(calc(${CF} * ${dir * side.x})) rotateY(${-dir * side.deg}deg)`) : "none",
      zIndex: side ? side.z : 5, filter: side && !tv ? `brightness(${side.light})` : "none",
      transition: tv ? "transform 220ms ease" : "transform 260ms ease, filter 260ms ease, width 260ms ease, height 260ms ease, margin 260ms ease",
      borderRadius: side ? 12 : 14, cursor: side ? "pointer" : "default",
    }
    const cover = <Cover sourceId={a.sourceId} coverId={a.coverId} title={a.title} size={side ? 300 : 392} radius={side ? 12 : 14}
      style={{ width: "100%", height: "100%", boxShadow: tv ? "none" : side ? "0 24px 60px rgba(0,0,0,0.55)" : "0 30px 80px rgba(0,0,0,0.65)" }} />
    const dim = tv && side ? <div aria-hidden="true" style={{ position: "absolute", inset: 0, borderRadius: 12, background: `rgba(0,0,0,${(1 - side.light).toFixed(2)})`, pointerEvents: "none" }} /> : null
    slots.push(side
      ? tv
        // TV: sidornas omslag är inte egna stationer — hela raden är en station som fjärrens vänster/höger bläddrar i.
        ? <div key={`${a.sourceId}:${a.id ?? a.title}`} data-testid={`music-flow-side-${o}`} aria-hidden="true" style={box}>{cover}{dim}</div>
        // Skrivbordet: klickbart, men ingen fokusstation — annars får ett sidoomslag appens blå fokusram så fort vyn öppnas. Pilarna är tangentbordets väg.
        : <div key={`${a.sourceId}:${a.id ?? a.title}`} data-testid={`music-flow-side-${o}`} role="button" aria-label={label} onClick={() => onIndex(index + o)} style={box}>{cover}</div>
      : <div key={`${a.sourceId}:${a.id ?? a.title}`} data-testid="music-flow-centre" role="img" aria-label={label} style={box}>{cover}</div>)
  }
  const arrow = (dir: -1 | 1) => (tv || (!wrap && (index + dir < 0 || index + dir >= list.length)) ? null : (
    <div style={{ position: "absolute", [dir < 0 ? "left" : "right"]: 0, top: "50%", marginTop: -20, zIndex: 6 }}>
      <RoundButton testId={dir < 0 ? "music-flow-prev" : "music-flow-next"} label={mt(dir < 0 ? "flowPrev" : "flowNext")} size={40} onPress={() => onIndex(index + dir)} style={{ background: "rgba(0,0,0,0.6)", color: TV.text }}>
        {dir < 0 ? <Icons.ChevronLeft size={18} /> : <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6" /></svg>}
      </RoundButton>
    </div>
  ))
  if (tv) {
    /*
      TV: EN station. Vänster/höger bläddrar; i ändarna släpps tangenten vidare
      så fokus kan gå till menyn eller nästa station. OK spelar albumet i mitten.
    */
    const onKeyDown = (e: React.KeyboardEvent) => {
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") {
        const next = index + (e.key === "ArrowRight" ? 1 : -1)
        if (next < 0 || next >= list.length) return
        e.preventDefault(); e.stopPropagation()
        onIndex(next)
      } else if ((e.key === "Enter" || e.key === " ") && tv.onActivate) {
        e.preventDefault(); e.stopPropagation()
        tv.onActivate()
      }
    }
    const current = list[index]
    return (
      <div ref={rootRef} data-testid="music-flow" data-f="" tabIndex={0} role="listbox" aria-label={current ? `${mt("flowBrowse")}: ${current.title} – ${current.artist}` : mt("flowBrowse")} data-flow-tv={tv.tilt ? "tilt" : "flat"} {...(tv.up ? { "data-f-up": tv.up } : {})}
        onKeyDown={onKeyDown} onKeyUp={(e) => { if (e.key === "ArrowLeft" || e.key === "ArrowRight") e.stopPropagation() }}
        style={{ ["--music-cf" as never]: `${tv.size}px`, position: "relative", width: "100%", height: tv.size + 16, borderRadius: 20, flexShrink: 0, overflow: "hidden" }}>
        {slots}
      </div>
    )
  }
  return (
    <div ref={rootRef} data-testid="music-flow" role="group" aria-label={mt("flowBrowse")}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={endDrag} onPointerLeave={endDrag} onClickCapture={onClickCapture}
      style={{ touchAction: "pan-y", userSelect: "none", ["--music-cf" as never]: CF_SIZE, position: "relative", width: "100%", height: CF, flexShrink: 0 }}>
      {slots}
      {arrow(-1)}
      {arrow(1)}
    </div>
  )
}
