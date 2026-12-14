import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'

/**
 * SENAST SPELAT ("Sett i Lumovi", spec §2.3): YouTubes egen historik går inte
 * att hämta officiellt, så listan är vår egen, per profil.
 */
export interface RecentVideo {
  id: string
  title: string
  author: string
  positionSec: number
  durationSec: number
  at: number
}

export const MAX_RECENTS = 30
const KEY = 'tube_recents_v1'
/** Så nära slutet räknas videon som sedd: nästa gång börjar den om. */
const FINISHED_TAIL_SEC = 10

export function listRecents(): RecentVideo[] {
  try {
    const raw: unknown = JSON.parse(getScopedStorageItem(KEY) ?? '[]')
    if (!Array.isArray(raw)) return []
    // Lagringen synkas mellan enheter och versioner: varje fält lagas, inget litas på.
    const text = (v: unknown) => (typeof v === 'string' ? v : '')
    const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : 0)
    const out: RecentVideo[] = []
    for (const v of raw) {
      if (!v || typeof v !== 'object') continue
      const r = v as Record<string, unknown>
      if (typeof r.id !== 'string' || typeof r.at !== 'number') continue
      out.push({ id: r.id, at: r.at, title: text(r.title), author: text(r.author), positionSec: count(r.positionSec), durationSec: count(r.durationSec) })
    }
    return out
  } catch {
    return []
  }
}

function save(list: RecentVideo[]): void {
  try { setScopedStorageItem(KEY, JSON.stringify(list.slice(0, MAX_RECENTS))) } catch { /* fullt: listan är bekvämlighet */ }
}

export function rememberVideo(video: Omit<RecentVideo, 'at'>, now: number = Date.now()): void {
  const list = listRecents()
  const old = list.find((r) => r.id === video.id)
  const durationSec = video.durationSec > 0 ? video.durationSec : old?.durationSec ?? 0
  const finished = durationSec > 0 && durationSec - video.positionSec <= FINISHED_TAIL_SEC
  save([
    {
      id: video.id,
      title: video.title || old?.title || '',
      author: video.author || old?.author || '',
      positionSec: finished ? 0 : Math.max(0, Math.floor(video.positionSec)),
      durationSec,
      at: now,
    },
    ...list.filter((r) => r.id !== video.id),
  ])
}

export function removeRecent(id: string): void {
  save(listRecents().filter((r) => r.id !== id))
}
