import type { MusicSource, Track } from '../model'
import { clientFor } from '../sources/source-store'
import { withSourceDeadline } from '../sources/deadline'

/**
 * Ett slumpat urval ur biblioteket (underlaget till mixar, stämningar,
 * tidsmaskinen och Slumpat album). Hämtas en gång per dag och källuppsättning,
 * bara i minnet. En källa som inte svarar hoppas över.
 */
const PER_SOURCE = 150
let cached: { key: string; tracks: Promise<Track[]> } | null = null

const today = () => new Date().toDateString()

export function loadPool(sources: MusicSource[]): Promise<Track[]> {
  const key = `${today()}|${sources.map((s) => `${s.id}:${s.url}`).join(',')}`
  if (cached && cached.key === key) return cached.tracks
  const tracks = (async () => {
    const per = await Promise.all(sources.map((s) => {
      try { return withSourceDeadline(clientFor(s).randomSongs(PER_SOURCE)).catch(() => [] as Track[]) } catch { return Promise.resolve([] as Track[]) }
    }))
    const out: Track[] = []
    for (let i = 0; per.some((l) => i < l.length); i++) for (const l of per) if (i < l.length) out.push(l[i]!)
    return out
  })()
  cached = { key, tracks }
  return tracks
}

export function _resetPoolForTest(): void { cached = null }
