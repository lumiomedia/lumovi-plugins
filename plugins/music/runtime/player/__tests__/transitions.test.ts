import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource } from '../../sources/source-store'
import { fadeSecondsFor, getPlayerSnapshot, musicPlayer, _resetPlayerForTest, _setAudioFactoryForTest } from '../engine'
import type { Track } from '../../model'

class FakeAudio extends EventTarget {
  src = ''
  currentTime = 0
  duration = 200
  volume = 1
  paused = true
  preload = ''
  play = vi.fn(async () => { this.paused = false; this.dispatchEvent(new Event('playing')) })
  pause = vi.fn(() => { if (this.paused) return; this.paused = true; this.dispatchEvent(new Event('pause')) })
  removeAttribute = vi.fn((name: string) => { if (name === 'src') this.src = '' })
  load = vi.fn()
  tick(sec: number) { this.currentTime = sec; this.dispatchEvent(new Event('timeupdate')) }
}

let pool: FakeAudio[] = []
let SRC = ''
const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: SRC, title: `T${id}`, artist: 'A', album: 'B', ...extra })
const idOf = (a: FakeAudio) => new URL(a.src, 'http://x').searchParams.get('id')

beforeEach(() => {
  vi.useFakeTimers()
  __resetScopedStorage()
  SRC = saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas.local', user: 'u' }).id
  pool = []
  _setAudioFactoryForTest(() => { const a = new FakeAudio(); pool.push(a); return a as unknown as HTMLAudioElement })
})
afterEach(() => { _resetPlayerForTest(); vi.useRealTimers() })

describe('fadeSecondsFor', () => {
  it('crossfade is 4 s; none and gapless never fade', () => {
    expect(fadeSecondsFor('crossfade', t('1'), t('2'))).toBe(4)
    expect(fadeSecondsFor('none', t('1'), t('2'))).toBe(0)
    expect(fadeSecondsFor('gapless', t('1'), t('2'))).toBe(0)
  })
  it('smart mix keeps an album’s songs gapless and fades between different records', () => {
    expect(fadeSecondsFor('smart', t('1', { albumId: 'a', track: 3 }), t('2', { albumId: 'a', track: 4 }))).toBe(0)
    expect(fadeSecondsFor('smart', t('1', { albumId: 'a', track: 3 }), t('2', { albumId: 'b', track: 1 }))).toBe(6)
  })
})

describe('transitions', () => {
  it('none: one audio element, the next song loads on ended (as before)', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await vi.advanceTimersByTimeAsync(0)
    pool[0]!.tick(199)
    expect(pool).toHaveLength(1)
  })

  it('the volume is the player’s own, is remembered, and a crossfade stays inside it', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await vi.advanceTimersByTimeAsync(0)
    musicPlayer.setVolume(0.5)
    expect(pool[0]!.volume).toBe(0.5)
    expect(getPlayerSnapshot().volume).toBe(0.5)
    musicPlayer.setTransition('crossfade')
    pool[0]!.tick(197)
    await vi.advanceTimersByTimeAsync(2000)
    expect(pool[1]!.volume).toBeLessThanOrEqual(0.5)
    await vi.advanceTimersByTimeAsync(4000)
    expect(pool[1]!.volume).toBe(0.5)
    musicPlayer.setVolume(7)
    expect(getPlayerSnapshot().volume).toBe(1)
    _resetPlayerForTest()
    expect(getPlayerSnapshot().volume).toBe(1)
  })

  it('crossfade: the next song starts 4 s before the end and the volumes cross', async () => {
    musicPlayer.setTransition('crossfade')
    musicPlayer.play([t('1'), t('2')], 0)
    await vi.advanceTimersByTimeAsync(0)
    const first = pool[0]!
    first.tick(150)
    expect(pool).toHaveLength(1)
    first.tick(196.5)
    const second = pool[1]!
    expect(idOf(second)).toBe('2')
    expect(second.play).toHaveBeenCalled()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    await vi.advanceTimersByTimeAsync(2000)
    expect(second.volume).toBeGreaterThan(0.3)
    expect(first.volume).toBeLessThan(0.7)
    await vi.advanceTimersByTimeAsync(2500)
    expect(second.volume).toBe(1)
    expect(first.paused).toBe(true)
    expect(getPlayerSnapshot().playing).toBe(true)
  })

  it('skipping during a fade stops the old song at once', async () => {
    musicPlayer.setTransition('crossfade')
    musicPlayer.play([t('1'), t('2'), t('3')], 0)
    await vi.advanceTimersByTimeAsync(0)
    pool[0]!.tick(197)
    musicPlayer.next()
    await vi.advanceTimersByTimeAsync(0)
    expect(pool[0]!.paused).toBe(true)
    expect(getPlayerSnapshot().queue.current?.id).toBe('3')
  })

  it('gapless: the next song is loaded ahead and starts the moment the first ends', async () => {
    musicPlayer.setTransition('gapless')
    musicPlayer.play([t('1'), t('2')], 0)
    await vi.advanceTimersByTimeAsync(0)
    pool[0]!.tick(185)
    const spare = pool[1]!
    expect(idOf(spare)).toBe('2')
    expect(spare.play).not.toHaveBeenCalled()
    pool[0]!.dispatchEvent(new Event('ended'))
    expect(spare.play).toHaveBeenCalled()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
  })

  it('the choice is remembered', () => {
    musicPlayer.setTransition('smart')
    _resetPlayerForTest()
    expect(getPlayerSnapshot().transition).toBe('smart')
  })
})

describe('sleep timer', () => {
  it('pauses after the chosen minutes and turns itself off', async () => {
    musicPlayer.play([t('1')], 0)
    await vi.advanceTimersByTimeAsync(0)
    musicPlayer.setSleep('15')
    expect(getPlayerSnapshot().sleep.mode).toBe('15')
    expect(getPlayerSnapshot().sleep.endsAt).toBeGreaterThan(Date.now())
    await vi.advanceTimersByTimeAsync(15 * 60_000)
    expect(pool[0]!.paused).toBe(true)
    expect(getPlayerSnapshot().sleep.mode).toBe('off')
  })

  it('"when the song ends" stops instead of going on, and no crossfade starts', async () => {
    musicPlayer.setTransition('crossfade')
    musicPlayer.play([t('1'), t('2')], 0)
    await vi.advanceTimersByTimeAsync(0)
    musicPlayer.setSleep('track')
    pool[0]!.tick(197)
    expect(pool).toHaveLength(1)
    pool[0]!.dispatchEvent(new Event('ended'))
    expect(getPlayerSnapshot().playing).toBe(false)
    expect(getPlayerSnapshot().sleep.mode).toBe('off')
    expect(pool[0]!.play).toHaveBeenCalledTimes(1)
  })

  it('off cancels a running timer', async () => {
    musicPlayer.play([t('1')], 0)
    await vi.advanceTimersByTimeAsync(0)
    musicPlayer.setSleep('30')
    musicPlayer.setSleep('off')
    await vi.advanceTimersByTimeAsync(31 * 60_000)
    expect(pool[0]!.paused).toBe(false)
  })
})
