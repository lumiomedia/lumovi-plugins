import { afterEach, describe, expect, it, vi } from 'vitest'
import { loadWaveform, peaksFrom, _resetWaveformsForTest, _setWaveformDepsForTest } from '../waveform'
import type { Track } from '../../model'

const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: 's', title: 'x', artist: 'a', album: 'b', durationSec: 200, ...extra })

afterEach(() => { _resetWaveformsForTest(); _setWaveformDepsForTest(null) })

describe('peaksFrom', () => {
  it('one bar per bucket, the loudest bucket is 1, silence keeps a small floor', () => {
    const ch = new Float32Array(400)
    for (let i = 100; i < 200; i++) ch[i] = 0.5
    for (let i = 200; i < 300; i++) ch[i] = -1
    const bars = peaksFrom([ch], 4)
    expect(bars).toHaveLength(4)
    expect(bars[2]).toBe(1)
    expect(bars[1]).toBeCloseTo(0.5, 1)
    expect(bars[0]).toBeGreaterThan(0)
    expect(bars[0]).toBeLessThan(0.15)
  })
  it('an empty signal gives even bars', () => {
    expect(new Set(peaksFrom([new Float32Array(0)], 5))).toEqual(new Set([0.5]))
  })
})

describe('loadWaveform', () => {
  it('fetches and decodes the song once, then answers from memory', async () => {
    const fetch = vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-length': '1000' }), arrayBuffer: async () => new ArrayBuffer(8) }))
    const ch = new Float32Array(120).fill(0.3)
    const decode = vi.fn(async () => [ch])
    _setWaveformDepsForTest({ fetch: fetch as never, decode, url: () => '/stream/1' })
    const a = await loadWaveform(t('1'), 60)
    const b = await loadWaveform(t('1'), 60)
    expect(a).toHaveLength(60)
    expect(b).toBe(a)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('a very large file, a long song or a failure gives null (the even bars)', async () => {
    const big = vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-length': String(200_000_000) }), arrayBuffer: async () => new ArrayBuffer(8) }))
    const decode = vi.fn(async () => [new Float32Array(10)])
    _setWaveformDepsForTest({ fetch: big as never, decode, url: () => '/s' })
    expect(await loadWaveform(t('2'), 60)).toBeNull()
    expect(decode).not.toHaveBeenCalled()
    expect(await loadWaveform(t('3', { durationSec: 30 * 60 }), 60)).toBeNull()
    _setWaveformDepsForTest({ fetch: (async () => { throw new Error('x') }) as never, decode, url: () => '/s' })
    expect(await loadWaveform(t('4'), 60)).toBeNull()
  })
})

describe('loadWaveform waits for playback', () => {
  const ok = () => vi.fn(async () => ({ ok: true, headers: new Headers({ 'content-length': '1000' }), arrayBuffer: async () => new ArrayBuffer(8) }))
  it('does not download the song until the player has all of it', async () => {
    const fetch = ok()
    let release!: (v: boolean) => void
    const quiet = new Promise<boolean>((r) => { release = r })
    _setWaveformDepsForTest({ fetch: fetch as never, decode: async () => [new Float32Array(120).fill(0.3)], url: () => '/stream/1', whenQuiet: () => quiet })
    const job = loadWaveform(t('1'), 60)
    await new Promise((r) => setTimeout(r, 20))
    expect(fetch).not.toHaveBeenCalled()
    release(true)
    expect(await job).toHaveLength(60)
    expect(fetch).toHaveBeenCalledTimes(1)
  })
  it('never downloads it when the player gave up waiting (a slow link keeps the even bars)', async () => {
    const fetch = ok()
    _setWaveformDepsForTest({ fetch: fetch as never, decode: async () => [new Float32Array(120).fill(0.3)], url: () => '/stream/1', whenQuiet: async () => false })
    expect(await loadWaveform(t('1'), 60)).toBeNull()
    expect(fetch).not.toHaveBeenCalled()
  })
})
