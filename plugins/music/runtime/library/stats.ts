import type { Track } from '../model'
import { listPlayStats, type PlayStat } from './play-stats'

/**
 * STATISTIK (musikens meny, Jerry 2026-12-14). Allt ur appens egen
 * spelräknare. Inga perioder: räknaren sparar bara första och senaste gången
 * per låt, inte varje spelning.
 */

export function totalPlays(): number { return listPlayStats().reduce((n, s) => n + s.n, 0) }

export function topTracks(n: number): PlayStat[] {
  return [...listPlayStats()].sort((a, b) => b.n - a.n || b.last - a.last).slice(0, n)
}

export function recentlyPlayed(n: number): PlayStat[] {
  return [...listPlayStats()].sort((a, b) => b.last - a.last).slice(0, n)
}

/** Låtarna summerade per nyckel; `seed` är gruppens mest spelade låt (omslag, radio). */
function grouped<K extends string>(keyOf: (t: Track) => K | null): Array<{ key: K; plays: number; seed: Track; last: number; cover?: Track }> {
  // `cover`: gruppens mest spelade låt som har ett omslag.
  const groups = new Map<K, { key: K; plays: number; seed: Track; best: number; last: number; cover?: Track; coverBest: number }>()
  for (const s of listPlayStats()) {
    const key = keyOf(s.t)
    if (!key) continue
    const g = groups.get(key)
    if (!g) groups.set(key, { key, plays: s.n, seed: s.t, best: s.n, last: s.last, ...(s.t.coverId ? { cover: s.t } : {}), coverBest: s.t.coverId ? s.n : -1 })
    else {
      g.plays += s.n
      g.last = Math.max(g.last, s.last)
      if (s.n > g.best) { g.best = s.n; g.seed = s.t }
      if (s.t.coverId && s.n > g.coverBest) { g.coverBest = s.n; g.cover = s.t }
    }
  }
  return [...groups.values()].sort((a, b) => b.plays - a.plays || b.last - a.last)
}

export function topArtists(n: number): Array<{ artist: string; plays: number; seed: Track }> {
  return grouped((t) => t.artist.trim() || null).slice(0, n).map((g) => ({ artist: g.seed.artist, plays: g.plays, seed: g.seed }))
}

const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * Mest spelade album. Först per källa och album-id (en samling med många
 * artister hålls ihop), sedan ihop över källorna på titel och artist: samma
 * album från två servrar, eller en nedladdad kopia, blev två kort, och den
 * ena utan omslag (Jerry 2026-12-19: "album verkar få dubletter").
 * Representanten är den mest spelade låten MED omslag, om någon har ett.
 */
export function topAlbums(n: number): Array<{ album: string; artist: string; plays: number; seed: Track }> {
  const perSource = grouped((t) => (t.album ? `${t.sourceId}\u0000${t.albumId ?? t.album}` : null))
  const merged = new Map<string, { plays: number; last: number; seed: Track; seedPlays: number }>()
  for (const g of perSource) {
    const key = `${norm(g.seed.album)}\u0000${norm(g.seed.artist)}`
    const m = merged.get(key)
    const better = (a: Track, ap: number, b: Track, bp: number) => (!!a.coverId !== !!b.coverId ? !!a.coverId : ap > bp)
    if (!m) merged.set(key, { plays: g.plays, last: g.last, seed: g.cover ?? g.seed, seedPlays: g.plays })
    else {
      m.plays += g.plays
      m.last = Math.max(m.last, g.last)
      const cand = g.cover ?? g.seed
      if (better(cand, g.plays, m.seed, m.seedPlays)) { m.seed = cand; m.seedPlays = g.plays }
    }
  }
  return [...merged.values()].sort((a, b) => b.plays - a.plays || b.last - a.last).slice(0, n)
    .map((g) => ({ album: g.seed.album ?? '', artist: g.seed.artist, plays: g.plays, seed: g.seed }))
}
