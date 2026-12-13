import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource } from '../../sources/source-store'
import { musicPlayer, getPlayerSnapshot, _resetPlayerForTest, _setAudioFactoryForTest } from '../engine'
import type { Track } from '../../model'

class FakeAudio extends EventTarget {
  src = ''
  currentTime = 0
  duration = 200
  paused = true
  play = vi.fn(async () => { this.paused = false; this.dispatchEvent(new Event('playing')) })
  pause = vi.fn(() => { this.paused = true; this.dispatchEvent(new Event('pause')) })
  removeAttribute = vi.fn((name: string) => { if (name === 'src') this.src = '' })
  load = vi.fn()
}

let audio: FakeAudio
let SRC_ID = ''
const t = (id: string): Track => ({ id, sourceId: SRC_ID, title: `T${id}`, artist: 'A', album: 'B' })
const flush = () => new Promise((r) => setTimeout(r, 0))

beforeEach(() => {
  __resetScopedStorage()
  SRC_ID = saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', password: 'p' }).id
  audio = new FakeAudio()
  _setAudioFactoryForTest(() => audio as unknown as HTMLAudioElement)
})
afterEach(() => {
  _resetPlayerForTest()
  document.documentElement.removeAttribute('data-has-player-open')
})

describe('music engine', () => {
  it('play sets src from streamUrl and calls play()', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await flush()
    expect(audio.src).toMatch(/^http:\/\/nas\.local:4533\/rest\/stream\?/)
    expect(new URL(audio.src).searchParams.get('id')).toBe('1')
    expect(audio.play).toHaveBeenCalled()
    expect(getPlayerSnapshot().playing).toBe(true)
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
  })

  it('ended advances', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await flush()
    audio.dispatchEvent(new Event('ended'))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    expect(new URL(audio.src).searchParams.get('id')).toBe('2')
  })

  it('ended with repeat one restarts the same track', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    musicPlayer.dispatch({ type: 'cycleRepeat' })
    musicPlayer.dispatch({ type: 'cycleRepeat' })
    await flush()
    audio.currentTime = 199
    audio.dispatchEvent(new Event('ended'))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    expect(audio.currentTime).toBe(0)
    expect(audio.play).toHaveBeenCalledTimes(2)
  })

  it('error skips, three in a row stops', async () => {
    musicPlayer.play([t('1'), t('2'), t('3'), t('4')], 0)
    await flush()
    audio.play.mockImplementation(async () => { /* laddar aldrig */ })
    audio.dispatchEvent(new Event('error'))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    audio.dispatchEvent(new Event('error'))
    await flush()
    audio.dispatchEvent(new Event('error'))
    await flush()
    const snap = getPlayerSnapshot()
    expect(snap.playing).toBe(false)
    expect(snap.error).toBeTruthy()
    expect(snap.error).not.toMatch(/nas\.local|t=|s=/)
  })

  it('prev after 3s restarts', async () => {
    musicPlayer.play([t('1'), t('2')], 1)
    await flush()
    audio.currentTime = 42
    musicPlayer.prev()
    expect(audio.currentTime).toBe(0)
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    audio.currentTime = 1
    musicPlayer.prev()
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
  })

  it('pauses when a video player opens', async () => {
    musicPlayer.play([t('1')], 0)
    await flush()
    window.dispatchEvent(new CustomEvent('lumio-player-open', { detail: { open: true } }))
    expect(audio.pause).toHaveBeenCalled()
    expect(getPlayerSnapshot().playing).toBe(false)
  })

  it('pauses when the host marks a player open on <html>', async () => {
    musicPlayer.play([t('1')], 0)
    await flush()
    document.documentElement.setAttribute('data-has-player-open', '1')
    await flush()
    expect(audio.pause).toHaveBeenCalled()
  })

  it('media key next advances', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await flush()
    window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'next' } }))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'playpause' } }))
    expect(audio.pause).toHaveBeenCalled()
  })

  it('a track from a removed source is skipped without crashing', async () => {
    musicPlayer.play([{ ...t('1'), sourceId: 'gone' }, t('2')], 0)
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
  })
})
