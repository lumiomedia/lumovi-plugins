/**
 * Mätaren bakom prestandarutan (perf-hud.tsx): bilder per sekund, längsta
 * bildruta och senaste frågetid mot kanalindexet. Ren logik utan DOM, så att
 * den går att testa; rutan matar in tidsstämplar från requestAnimationFrame.
 */
export interface PerfSample {
  fps: number
  maxFrameMs: number
}

export interface PerfSampler {
  /** En bildruta ritades vid `now` (ms). Ger ett mätvärde ungefär en gång per sekund, annars null. */
  frame(now: number): PerfSample | null
}

export function createPerfSampler(windowMs = 1000): PerfSampler {
  let last = -1
  let windowStart = -1
  let frames = 0
  let maxFrame = 0
  return {
    frame(now) {
      if (last < 0) { last = now; windowStart = now; return null }
      const delta = now - last
      last = now
      frames += 1
      if (delta > maxFrame) maxFrame = delta
      const span = now - windowStart
      if (span < windowMs) return null
      const sample = { fps: Math.round((frames * 1000) / span), maxFrameMs: Math.round(maxFrame * 10) / 10 }
      windowStart = now
      frames = 0
      maxFrame = 0
      return sample
    },
  }
}

interface QueryTiming { ms: number; label: string }
let lastQuery: QueryTiming | null = null

/** Senaste frågan mot värdens kanal- och guideindex: `label` är vägen utan frågesträng. */
export function noteQueryMs(path: string, ms: number): void {
  lastQuery = { ms: Math.round(ms), label: path.split('?')[0].replace('/api/live-tv/', '') }
}

export function lastQueryTiming(): QueryTiming | null {
  return lastQuery
}

/** Mät ett anrop och anteckna tiden; resultatet och felen går rakt igenom. */
export async function timedQuery<T>(path: string, run: () => Promise<T>): Promise<T> {
  const started = performance.now()
  try {
    return await run()
  } finally {
    noteQueryMs(path, performance.now() - started)
  }
}
