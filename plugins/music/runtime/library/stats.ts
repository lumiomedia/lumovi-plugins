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
function grouped<K extends string>(keyOf: (t: Track) => K | null): Array<{ key: K; plays: number; seed: Track; last: number }> {
  const groups = new Map<K, { key: K; plays: number; seed: Track; best: number; last: number }>()
  for (const s of listPlayStats()) {
    const key = keyOf(s.t)
    if (!key) continue
    const g = groups.get(key)
    if (!g) groups.set(key, { key, plays: s.n, seed: s.t, best: s.n, last: s.last })
    else {
      g.plays += s.n
      g.last = Math.max(g.last, s.last)
      if (s.n > g.best) { g.best = s.n; g.seed = s.t }
    }
  }
  return [...groups.values()].sort((a, b) => b.plays - a.plays || b.last - a.last)
}

export function topArtists(n: number): Array<{ artist: string; plays: number; seed: Track }> {
  return grouped((t) => t.artist.trim() || null).slice(0, n).map((g) => ({ artist: g.seed.artist, plays: g.plays, seed: g.seed }))
}

export function topAlbums(n: number): Array<{ album: string; artist: string; plays: number; seed: Track }> {
  return grouped((t) => (t.album ? `${t.sourceId}\u0000${t.albumId ?? t.album}` : null)).slice(0, n)
    .map((g) => ({ album: g.seed.album ?? '', artist: g.seed.artist, plays: g.plays, seed: g.seed }))
}
