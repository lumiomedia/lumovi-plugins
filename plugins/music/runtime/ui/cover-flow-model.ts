import type { Album, Track } from "../model"
import { listPlayStats } from "../library/play-stats"
import { jsonStore } from "../library/store-util"
import type { QueueState } from "../player/queue"

/**
 * COVERFLOW I SPELAS NU (skrivbordet, Jerry 2026-12-15). Vad omslagen bläddrar
 * bland är ett val under Ljud: kön, senast spelade eller hela biblioteket.
 * Att bläddra byter aldrig det som spelas.
 */
export type FlowSource = "queue" | "recent" | "library"
export const FLOW_SOURCES: FlowSource[] = ["library", "recent", "queue"]

/** Ett album i raden. `id` saknas när källan inte har album-id (då går det inte att öppna). */
export interface FlowAlbum { id?: string; sourceId: string; title: string; artist: string; coverId?: string }

const store = jsonStore<FlowSource>("music_np_flow_v1", "library", (v): v is FlowSource => v === "queue" || v === "recent" || v === "library")
export const getFlowSource = store.read
export const setFlowSource = store.write
export const useFlowSource = store.use

const keyOf = (a: FlowAlbum) => `${a.sourceId}\u0000${a.id ?? `name:${a.title.trim().toLowerCase()}`}`
export const sameFlowAlbum = (a: FlowAlbum, b: FlowAlbum) => keyOf(a) === keyOf(b)

export function albumOfTrack(t: Track): FlowAlbum {
  return { ...(t.albumId ? { id: t.albumId } : {}), sourceId: t.sourceId, title: t.album || t.title, artist: t.artist, ...(t.coverId ? { coverId: t.coverId } : {}) }
}

export function albumOfAlbum(a: Album): FlowAlbum {
  return { id: a.id, sourceId: a.sourceId, title: a.title, artist: a.artist, ...(a.coverId ? { coverId: a.coverId } : {}) }
}

function unique(list: FlowAlbum[]): FlowAlbum[] {
  const seen = new Set<string>()
  return list.filter((a) => { const k = keyOf(a); if (seen.has(k)) return false; seen.add(k); return true })
}

/** Albumen i kön, vart och ett en gång, i den ordning de spelas. */
export function queueAlbums(q: QueueState): FlowAlbum[] {
  return unique([...q.history, ...(q.current ? [q.current] : []), ...q.upNext].map(albumOfTrack))
}

/** Senast spelade album ur appens egen spelräknare, nyast först. */
export function recentAlbums(max: number): FlowAlbum[] {
  return unique([...listPlayStats()].sort((a, b) => b.last - a.last).map((s) => albumOfTrack(s.t))).slice(0, max)
}

/** Raden med albumet som spelas säkert med, och platsen det står på. */
export function flowList(albums: FlowAlbum[], current: FlowAlbum): { list: FlowAlbum[]; index: number } {
  const list = unique(albums)
  const at = list.findIndex((a) => sameFlowAlbum(a, current))
  if (at >= 0) return { list: list.map((a, i) => (i === at ? current : a)), index: at }
  return { list: [current, ...list], index: 0 }
}

/**
 * COVERFLOW PÅ TV (Jerry 2026-12-15: "hade velat ha det, kanske som en
 * setting"). Lutningen är riktig 3D på sju omslag och är inte uppmätt på en
 * svag TV-box, så valet är användarens: av, platt (omslagen bredvid varandra,
 * ingen 3D — förval) eller lutad som på skrivbordet.
 */
export type TvFlow = "off" | "flat" | "tilt"
export const TV_FLOWS: TvFlow[] = ["flat", "tilt", "off"]
const tvStore = jsonStore<TvFlow>("music_np_flow_tv_v1", "flat", (v): v is TvFlow => v === "off" || v === "flat" || v === "tilt")
export const getTvFlow = tvStore.read
export const setTvFlow = tvStore.write
export const useTvFlow = tvStore.use
