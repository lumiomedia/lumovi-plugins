import { describe, expect, it } from 'vitest'
import { createPerfSampler, lastQueryTiming, noteQueryMs, timedQuery } from './perf-meter'

describe('perf-meter', () => {
  it('ger bilder per sekund och längsta bildruta en gång per fönster', () => {
    const s = createPerfSampler(1000)
    expect(s.frame(0)).toBeNull()
    let out = null
    // 49 jämna rutor om 20 ms och en hackig om 120 ms.
    let t = 0
    for (let i = 0; i < 44; i++) { t += 20; out = s.frame(t) ?? out }
    expect(out).toBeNull()
    t += 120
    out = s.frame(t)
    expect(out).toEqual({ fps: 45, maxFrameMs: 120 })
  })

  it('börjar om efter varje mätvärde', () => {
    const s = createPerfSampler(100)
    s.frame(0)
    expect(s.frame(100)).toEqual({ fps: 10, maxFrameMs: 100 })
    expect(s.frame(150)).toBeNull()
    expect(s.frame(200)).toEqual({ fps: 20, maxFrameMs: 50 })
  })

  it('antecknar senaste frågan utan frågesträng', () => {
    noteQueryMs('/api/live-tv/epg/now?list=abc', 41.6)
    expect(lastQueryTiming()).toEqual({ ms: 42, label: 'epg/now' })
  })

  it('mäter även anrop som kastar', async () => {
    await expect(timedQuery('/api/live-tv/query', async () => { throw new Error('boom') })).rejects.toThrow('boom')
    expect(lastQueryTiming()?.label).toBe('query')
  })
})
