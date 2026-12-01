import { describe, expect, it, vi } from 'vitest'
import type { WetrakrApi } from './api'
import { pullPlayingList } from './playing'

function setup(o: { stamp?: string | null; stored?: string | null; moviesStatus?: number } = {}) {
  let stored = o.stored ?? null
  const calls: string[] = []
  const api: WetrakrApi = {
    pausedUntil: () => 0,
    async call(_m, path) {
      calls.push(path)
      if (path === '/sync/last_activities') return { ok: true, status: 200, data: { movies: { last_playback_at: o.stamp ?? null } } as never, pagination: null }
      const status = path.endsWith('/movies') ? o.moviesStatus ?? 200 : 200
      return status === 200 ? { ok: true, status, data: [] as never, pagination: null } : { ok: false, status, error: 'x' }
    },
  }
  const importer = vi.fn(async () => ({ applied: 0 }))
  const run = (force = false, knownStamp?: string | null) => pullPlayingList({ api, enabled: true, importer, getStamp: () => stored, setStamp: (s) => { stored = s }, log: () => {}, force, ...(knownStamp !== undefined ? { knownStamp } : {}) })
  return { run, calls, importer, stored: () => stored }
}

describe('pullPlayingList (I3)', () => {
  it('oförändrad stämpel: listan läses inte', async () => {
    const t = setup({ stamp: 'A', stored: 'A' })
    await t.run()
    expect(t.calls).toEqual(['/sync/last_activities'])
  })
  it('ny stämpel och lyckad hämtning: stämpeln sparas', async () => {
    const t = setup({ stamp: 'B', stored: 'A' })
    await t.run()
    expect(t.calls).toContain('/sync/tracking/playing/movies')
    expect(t.stored()).toBe('B')
  })
  it('misslyckad hämtning: stämpeln sparas INTE, nästa gång försöks igen', async () => {
    const t = setup({ stamp: 'B', stored: 'A', moviesStatus: 502 })
    await t.run()
    expect(t.stored()).toBe('A')
  })
  it('Synka nu läser listan även med oförändrad stämpel', async () => {
    const t = setup({ stamp: 'A', stored: 'A' })
    await t.run(true)
    expect(t.calls).toContain('/sync/tracking/playing/movies')
  })
  it('punkt 6: en stämpel från synken återanvänds — inget eget last_activities', async () => {
    const t = setup({ stamp: 'X', stored: 'A' })
    await t.run(false, 'B')
    expect(t.calls).not.toContain('/sync/last_activities')
    expect(t.calls).toContain('/sync/tracking/playing/movies')
    expect(t.stored()).toBe('B')
  })
})
