import { describe, expect, it, vi } from 'vitest'
import type { WetrakrApi } from './api'
import { createScrobbler } from './tracker'

function setup(opts: { on?: boolean; status?: number; authed?: boolean } = {}) {
  const calls: Array<{ path: string; body: unknown; query: unknown }> = []
  let release: (() => void) | null = null
  const api: WetrakrApi = {
    pausedUntil: () => 0,
    async call(_m, path, o = {}) {
      calls.push({ path, body: o.body, query: o.query })
      if (path === '/scrobble/start' && release === null && calls.length === 1) await new Promise<void>((r) => { release = r; setTimeout(r, 10) })
      const status = opts.status ?? 201
      return status < 400 ? { ok: true, status, data: {} as never, pagination: null } : { ok: false, status, error: 'NOT_FOUND' }
    },
  }
  const log = vi.fn()
  const scrobble = createScrobbler({ api, prefs: { isOn: () => opts.on ?? true, setOn: () => {} }, log, appVersion: '0.1.0', hasAuth: () => opts.authed ?? true })
  return { scrobble, calls, log }
}
const ev = (action: 'start' | 'pause' | 'stop', over = {}) => ({ action, mediaType: 'movie' as const, tmdbId: '155', imdbId: null, season: null, episode: null, progress: 40, ...over })

describe('createScrobbler', () => {
  it('start, paus och stopp går till rätt väg med min_progress 80', async () => {
    const { scrobble, calls } = setup()
    await scrobble(ev('start'))
    await scrobble(ev('pause'))
    await scrobble(ev('stop', { progress: 92 }))
    expect(calls.map((c) => c.path)).toEqual(['/scrobble/start', '/scrobble/pause', '/scrobble/stop'])
    expect(calls.every((c) => (c.query as { min_progress: number }).min_progress === 80)).toBe(true)
  })
  it('avstängt val eller puls skickar inget', async () => {
    const off = setup({ on: false })
    await off.scrobble(ev('start'))
    expect(off.calls).toEqual([])
    const pulse = setup()
    await pulse.scrobble(ev('start', { pulse: true }))
    expect(pulse.calls).toEqual([])
  })
  it('paus eller stopp utan start för titeln skickar inget', async () => {
    const { scrobble, calls } = setup()
    await scrobble(ev('pause'))
    await scrobble(ev('stop'))
    expect(calls).toEqual([])
  })
  it('anropen går i tur och ordning', async () => {
    const { scrobble, calls } = setup()
    const a = scrobble(ev('start'))
    const b = scrobble(ev('stop', { progress: 95 }))
    await Promise.all([a, b])
    expect(calls.map((c) => c.path)).toEqual(['/scrobble/start', '/scrobble/stop'])
  })
  it('titel utan id loggas, inget anrop', async () => {
    const { scrobble, calls, log } = setup()
    await scrobble(ev('start', { tmdbId: null }))
    expect(calls).toEqual([])
    expect(log).toHaveBeenCalledWith(expect.stringContaining('utan id'))
  })
  it('404 loggas med titelns id', async () => {
    const { scrobble, log } = setup({ status: 404 })
    await scrobble(ev('start'))
    expect(log).toHaveBeenCalledWith(expect.stringContaining('155'))
  })
  it('I1: utan inloggning skickas ingenting', async () => {
    const { scrobble, calls } = setup({ authed: false })
    await scrobble(ev('start'))
    expect(calls).toEqual([])
  })
})
