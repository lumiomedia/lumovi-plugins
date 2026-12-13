import { describe, expect, it, vi } from 'vitest'
import { buildSportCtx } from './sport-ctx'
import { fakeCtx, fxMatch, fxSource } from './__sport-fixture'

const H = 3_600_000
const now = Date.now()
const archived = { name: 'Arena', url: 'http://p.test:8080/live/u/p/77.ts', logo: null, group: 'Sport', tvgId: null, archive: { days: 3, streamId: 77, base: 'http://p.test:8080', username: 'u', password: 'p' } }

function ctxWith(channel: typeof archived | null) {
  const base = fakeCtx({ now })
  const key = `${archived.name}::${archived.url}`
  if (channel) (base.model.byKey as Map<string, unknown>).set(key, channel)
  const ctx = buildSportCtx({ model: base.model, nav: base.nav, tt: base.tt, locale: 'en-GB', follows: [], overrides: {}, settings: base.settings, reminders: [], openMatch: vi.fn(), openFollowPicker: vi.fn() })
  return { ctx, nav: base.nav, key }
}

describe('titta från början i sportflödet', () => {
  it('pågående match på en kanal med arkiv: spelar arkivet från programmets start', () => {
    const { ctx, nav, key } = ctxWith(archived)
    const m = fxMatch({ start: now - 30 * 60_000, sources: [fxSource('Arena', { channelKey: key, url: archived.url, programmeStart: now - 35 * 60_000, programmeStop: now + H })] })
    const play = ctx.fromStart(m)
    expect(play).not.toBeNull()
    play!()
    const arg = (nav.play as ReturnType<typeof vi.fn>).mock.calls[0]![0]
    expect(arg.channel.name).toBe('Arena')
    expect(String(arg.url)).toContain('/timeshift/')
  })
  it('kanal utan arkiv eller match som inte börjat: ingen knapp', () => {
    const { ctx, key } = ctxWith(null)
    const live = fxMatch({ start: now - 30 * 60_000, sources: [fxSource('Arena', { channelKey: key, programmeStart: now - 35 * 60_000, programmeStop: now + H })] })
    expect(ctx.fromStart(live)).toBeNull()
    const { ctx: ctx2, key: key2 } = ctxWith(archived)
    const later = fxMatch({ start: now + H, sources: [fxSource('Arena', { channelKey: key2, programmeStart: now + H, programmeStop: now + 3 * H })] })
    expect(ctx2.fromStart(later)).toBeNull()
  })
})
