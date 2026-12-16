import type { MusicSource, Track } from '../model'
import { clientFor } from '../sources/source-store'
import { withSourceDeadline } from '../sources/deadline'
import { cacheGet, cachePut } from './disk-cache'

/**
 * Ett slumpat urval ur biblioteket (underlaget till mixar, stämningar,
 * tidsmaskinen och Slumpat album). Hämtas en gång per dag och källuppsättning
 * och sparas i listcachen, så mixarna står kvar efter en omstart samma dag.
 * En källa som inte svarar hoppas över.
 */
const PER_SOURCE = 150
let cached: { key: string; tracks: Promise<Track[]> } | null = null

const today = () => new Date().toDateString()

export function loadPool(sources: MusicSource[]): Promise<Track[]> {
  const key = `${today()}|${sources.map((s) => `${s.id}:${s.url}`).join(',')}`
  if (cached && cached.key === key) return cached.tracks
  const tracks = (async () => {
    const saved = await cacheGet<Track[]>(`pool|${key}`)
    if (saved && saved.length > 0) return saved
    const per = await Promise.all(sources.map((s) => {
      try { return withSourceDeadline(clientFor(s).randomSongs(PER_SOURCE), s.id).catch(() => [] as Track[]) } catch { return Promise.resolve([] as Track[]) }
    }))
    const out: Track[] = []
    for (let i = 0; per.some((l) => i < l.length); i++) for (const l of per) if (i < l.length) out.push(l[i]!)
    if (out.length > 0) cachePut(`pool|${key}`, out)
    return out
  })()
  cached = { key, tracks }
  return tracks
}

export function _resetPoolForTest(): void { cached = null }
