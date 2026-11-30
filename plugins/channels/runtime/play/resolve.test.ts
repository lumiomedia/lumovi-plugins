import { describe, expect, it, vi } from 'vitest'
import { createLatestGate, createResolver } from './resolve'
import type { PoolItem } from '../data/pool'

const item = (ref: string, play: PoolItem['play']): PoolItem =>
  ({ ref, title: ref, runtimeMin: 10, runtimeKnown: true, year: null, kind: 'movie', source: 'library', genres: [], play })

describe('createResolver', () => {
  it('vägrar spela en post som inte är tillåten (barnprofilen): ingen adress, inget anrop, inte ur cachen', async () => {
    let allowed = true
    const library = vi.fn(async () => ({ url: 'L' }))
    const r = createResolver({ library, stream: vi.fn(async () => null), allow: () => allowed })
    const a = item('a', { type: 'library', key: 'k', mediaType: 'movie' })
    expect(await r.resolve(a)).toEqual({ url: 'L' })
    allowed = false
    expect(await r.resolve(a)).toBeNull()
    expect(await r.resolve(a, ['L'])).toBeNull()
    expect(r.peek('a')).toBe(false)
    expect(library).toHaveBeenCalledTimes(1)
  })

  it('väljer värdfunktion efter play.type', async () => {
    const deps = {
      library: vi.fn(async () => ({ url: 'L' })),
      stream: vi.fn(async () => ({ url: 'S', forceProxy: true })),
    }
    const r = createResolver(deps)
    expect(await r.resolve(item('a', { type: 'library', key: 'k', mediaType: 'movie' }))).toEqual({ url: 'L' })
    expect(await r.resolve(item('b', { type: 'stream', imdbId: 'tt1', mediaType: 'movie' }))).toEqual({ url: 'S', forceProxy: true })
    // En molnpost ur en gammal cache (källan stöds inte längre): ingen adress, inget anrop.
    expect(await r.resolve(item('c', { type: 'cloud', provider: 'x', fileRef: '1|2' } as never))).toBeNull()
    expect(deps.library).toHaveBeenCalledTimes(1)
    expect(deps.stream).toHaveBeenCalledTimes(1)
  })

  it('cachar i 10 min, delar pågående löften och cachar inte null', async () => {
    let now = 0
    const library = vi.fn(async () => ({ url: 'L' }))
    const stream = vi.fn(async () => null)
    const r = createResolver({ library, stream }, () => now)
    const a = item('a', { type: 'library', key: 'k', mediaType: 'movie' })
    await Promise.all([r.resolve(a), r.resolve(a)])
    expect(library).toHaveBeenCalledTimes(1)
    now = 9 * 60_000
    await r.resolve(a)
    expect(library).toHaveBeenCalledTimes(1)
    now = 11 * 60_000
    await r.resolve(a)
    expect(library).toHaveBeenCalledTimes(2)
    const s = item('s', { type: 'stream', imdbId: 'tt', mediaType: 'movie' })
    await r.resolve(s)
    await r.resolve(s)
    expect(stream).toHaveBeenCalledTimes(2)
  })

  it('forget tvingar ny resolve, och ett kastat fel blir null', async () => {
    const library = vi.fn(async () => ({ url: 'L' }))
    const r = createResolver({ library, stream: vi.fn() })
    const a = item('a', { type: 'library', key: 'k', mediaType: 'movie' })
    await r.resolve(a)
    r.forget('a')
    await r.resolve(a)
    expect(library).toHaveBeenCalledTimes(2)
    const failing = createResolver({ library: vi.fn(async () => { throw new Error('x') }), stream: vi.fn() })
    expect(await failing.resolve(a)).toBeNull()
  })

  it('allowCatalog: falskt skickas till värden och cachas för sig', async () => {
    const library = vi.fn(async (_r: unknown, _e?: string[], allow?: boolean) => ({ url: allow === false ? 'utan-vod' : 'med-vod' }))
    const r = createResolver({ library, stream: vi.fn() })
    const a = item('a', { type: 'library', key: 'k', mediaType: 'movie' })
    expect((await r.resolve(a, [], { allowCatalog: false }))?.url).toBe('utan-vod')
    expect((await r.resolve(a, [], { allowCatalog: true }))?.url).toBe('med-vod')
    expect((await r.resolve(a, [], { allowCatalog: false }))?.url).toBe('utan-vod')
    expect(library).toHaveBeenCalledTimes(2)
    expect(r.peek('a', false)).toBe(true)
  })

  it('peek: sant bara för en färsk cachad adress', async () => {
    let now = 0
    const r = createResolver({ library: vi.fn(async () => ({ url: 'L' })), stream: vi.fn() }, () => now)
    const a = item('a', { type: 'library', key: 'k', mediaType: 'movie' })
    expect(r.peek('a')).toBe(false)
    await r.resolve(a)
    expect(r.peek('a')).toBe(true)
    now = 11 * 60_000
    expect(r.peek('a')).toBe(false)
  })
})

describe('createLatestGate', () => {
  it('bara den senaste begäran är aktuell', () => {
    const gate = createLatestGate()
    const first = gate.begin()
    const second = gate.begin()
    expect(gate.isCurrent(first)).toBe(false)
    expect(gate.isCurrent(second)).toBe(true)
  })

  it('nästa version: förbi provade adresser, aldrig ur eller in i cachen; äldre värd utan exclude ger null', async () => {
    const library = vi.fn(async (_r: unknown, exclude?: string[]) => (exclude?.includes('L1') ? { url: 'L2' } : { url: 'L1' }))
    const r = createResolver({ library, stream: vi.fn() })
    const a = item('a', { type: 'library', key: 'k', mediaType: 'movie' })
    expect(await r.resolve(a)).toEqual({ url: 'L1' })
    expect(await r.resolve(a, ['L1'])).toEqual({ url: 'L2' })
    expect(library).toHaveBeenLastCalledWith(expect.anything(), ['L1'])
    // Nästa vanliga uppslag hämtar på nytt (den fallerade adressen ligger inte kvar i cachen).
    await r.resolve(a)
    expect(library).toHaveBeenCalledTimes(3)
    const old = createResolver({ library: vi.fn(async () => ({ url: 'L1' })), stream: vi.fn() })
    expect(await old.resolve(a, ['L1'])).toBeNull()
  })
})
