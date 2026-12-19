import type { Album } from '../model'
import { clientFor, listSources } from '../sources/source-store'
import { settleSources } from '../sources/deadline'

/**
 * SAMMA ALBUM PÅ EN ANNAN SERVER (Jerry 2026-12-19: två servrar med samma
 * skivor, jobbet onåbart hemifrån — albumet sa "Can't reach the server").
 * När albumets egen källa inte svarar söks titeln i de andra källorna; den
 * träff som har samma titel och artist är samma skiva. Svaret hålls i minnet
 * sessionen ut; ett "finns inte" sparas inte, så nästa försök frågar igen.
 */
const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')
const found = new Map<string, Album>()

export function _resetTwinsForTest(): void { found.clear() }

export async function findTwinAlbum(sourceId: string, title: string, artist: string): Promise<Album | null> {
  const t = norm(title)
  if (!t) return null
  const key = `${sourceId}\u0000${t}\u0000${norm(artist)}`
  const known = found.get(key)
  if (known) return known
  const others = listSources().filter((s) => s.id !== sourceId)
  const settled = await settleSources(others, (s) => clientFor(s).search(title, 20))
  const a = norm(artist)
  for (const o of settled) {
    if (!o.ok) continue
    // Utan känd artist räcker titeln bara när den är ensam om den i källan.
    const sameTitle = o.value.albums.filter((x) => norm(x.title) === t)
    const hit = a ? sameTitle.find((x) => norm(x.artist) === a) : (sameTitle.length === 1 ? sameTitle[0] : undefined)
    if (hit) { found.set(key, hit); return hit }
  }
  return null
}
