import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __fireProfileChanged, __hostMediaKeyListenerCount, __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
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
  SRC_ID = saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' }).id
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
    expect(audio.src.startsWith(`/api/music/rest/${SRC_ID}/stream?`)).toBe(true)
    expect(new URL(audio.src, 'http://app.local').searchParams.get('id')).toBe('1')
    expect(audio.play).toHaveBeenCalled()
    expect(getPlayerSnapshot().playing).toBe(true)
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
  })

  it('the stream address gets the song’s stream hint (Plex part key)', async () => {
    const streamUrl = vi.fn((id: string, hint?: string) => `http://x/${id}?h=${hint ?? ''}`)
    _setClientFactoryForTest(() => ({ streamUrl, coverUrl: () => '' }) as never)
    try {
      musicPlayer.play([{ ...t('1'), stream: '/library/parts/7/file.flac' }], 0)
      await flush()
      expect(streamUrl).toHaveBeenCalledWith('1', '/library/parts/7/file.flac')
    } finally {
      _setClientFactoryForTest(null)
    }
  })

  it('a downloaded song plays from the device, also when its source is gone', async () => {
    const { _setOfflineFetchForTest, refreshMusicOffline } = await import('../../offline/music-offline')
    const meta = (trackId: string, sourceId: string) => ({ kind: 'music', title: 'x', artist: 'a', album: 'b', sourceId, trackId, position: 0, collection: { kind: 'album', id: 'al', sourceId, title: 'b' } })
    _setOfflineFetchForTest((async () => ({ ok: true, status: 200, json: async () => ({ items: [
      { id: 'o1', key: `music:${SRC_ID}:1`, file: 'o1.flac', status: 'done', meta: meta('1', SRC_ID) },
      { id: 'o2', key: 'music:gone:2', file: 'o2.mp3', status: 'done', meta: meta('2', 'gone') },
    ] }) })) as unknown as typeof fetch)
    try {
      await refreshMusicOffline()
      musicPlayer.play([t('1'), { ...t('2'), sourceId: 'gone' }], 0)
      await flush()
      expect(audio.src).toBe('/api/offline/file/o1.flac')
      musicPlayer.dispatch({ type: 'next' })
      await flush()
      expect(audio.src).toBe('/api/offline/file/o2.mp3')
    } finally {
      _setOfflineFetchForTest(null)
    }
  })

  it('ended advances', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await flush()
    audio.dispatchEvent(new Event('ended'))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    expect(new URL(audio.src, 'http://app.local').searchParams.get('id')).toBe('2')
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
    expect(snap.error).toBe('playback')
  })

  it('after three errors, play retries the current track', async () => {
    musicPlayer.play([t('1'), t('2'), t('3'), t('4')], 0)
    await flush()
    audio.play.mockImplementation(async () => { /* laddar aldrig */ })
    for (let i = 0; i < 3; i++) { audio.dispatchEvent(new Event('error')); await flush() }
    expect(audio.src).toBe('')
    const calls = audio.play.mock.calls.length
    musicPlayer.toggle()
    await flush()
    expect(audio.src).toContain('id=3')
    expect(audio.play.mock.calls.length).toBe(calls + 1)
    expect(getPlayerSnapshot().error).toBeUndefined()
  })

  it('a failing last track leaves an error instead of vanishing silently', async () => {
    musicPlayer.play([t('1')], 0)
    await flush()
    audio.dispatchEvent(new Event('error'))
    await flush()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(getPlayerSnapshot().error).toBe('playback')
  })

  it('media keys are ignored while a video player is open', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await flush()
    document.documentElement.setAttribute('data-has-player-open', '1')
    await flush()
    audio.play.mockClear()
    window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'playpause' } }))
    window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'next' } }))
    await flush()
    expect(audio.play).not.toHaveBeenCalled()
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    document.documentElement.removeAttribute('data-has-player-open')
    window.dispatchEvent(new CustomEvent('lumio-player-open', { detail: { open: true } }))
    window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'playpause' } }))
    await flush()
    expect(audio.play).not.toHaveBeenCalled()
    window.dispatchEvent(new CustomEvent('lumio-player-open', { detail: { open: false } }))
    window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'playpause' } }))
    await flush()
    expect(audio.play).toHaveBeenCalled()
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

  it('switching profile stops the music and clears the queue', async () => {
    musicPlayer.play([t('1'), t('2')], 0)
    await flush()
    __fireProfileChanged()
    await flush()
    expect(audio.pause).toHaveBeenCalled()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(getPlayerSnapshot().queue.upNext).toEqual([])
    expect(getPlayerSnapshot().queue.history).toEqual([])
    expect(audio.src).toBe('')
  })

  it('any video playing with sound pauses the music; a muted one does not', async () => {
    musicPlayer.play([t('1')], 0)
    await flush()
    const muted = document.createElement('video')
    muted.muted = true
    document.body.appendChild(muted)
    muted.dispatchEvent(new Event('play'))
    expect(audio.pause).not.toHaveBeenCalled()
    // Trailern får ljud medan den spelar.
    Object.defineProperty(muted, 'paused', { value: false, configurable: true })
    muted.muted = false
    muted.dispatchEvent(new Event('volumechange'))
    expect(audio.pause).toHaveBeenCalledTimes(1)
    muted.remove()

    musicPlayer.toggle()
    await flush()
    const loud = document.createElement('video')
    document.body.appendChild(loud)
    loud.dispatchEvent(new Event('play'))
    expect(audio.pause).toHaveBeenCalledTimes(2)
    loud.remove()
  })

  it('media keys are registered with the host only while something is queued', async () => {
    expect(__hostMediaKeyListenerCount()).toBe(0)
    musicPlayer.play([t('1')], 0)
    await flush()
    expect(__hostMediaKeyListenerCount()).toBe(1)
    musicPlayer.dispatch({ type: 'clear' })
    await flush()
    expect(__hostMediaKeyListenerCount()).toBe(0)
  })

  it('repeat all with a single track plays it again instead of going silent', async () => {
    musicPlayer.play([t('1')], 0)
    musicPlayer.dispatch({ type: 'cycleRepeat' })
    expect(getPlayerSnapshot().queue.repeat).toBe('all')
    await flush()
    audio.currentTime = 199
    audio.dispatchEvent(new Event('ended'))
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    expect(audio.currentTime).toBe(0)
    expect(audio.play).toHaveBeenCalledTimes(2)
  })

  it('the same track twice in a row plays twice', async () => {
    musicPlayer.play([t('1'), t('1'), t('2')], 0)
    await flush()
    audio.currentTime = 199
    audio.dispatchEvent(new Event('ended'))
    await flush()
    expect(audio.currentTime).toBe(0)
    expect(audio.play).toHaveBeenCalledTimes(2)
  })

  it('two sources with the same track id are different tracks', async () => {
    const other = saveSource({ kind: 'subsonic', label: 'Cloud', url: 'https://music.example', user: 'u' }).id
    musicPlayer.play([t('1'), { ...t('1'), sourceId: other }], 0)
    await flush()
    audio.dispatchEvent(new Event('ended'))
    await flush()
    expect(audio.src.startsWith(`/api/music/rest/${other}/stream?`)).toBe(true)
  })

  it('system media controls are only claimed while something is queued', async () => {
    const handlers = new Map<string, unknown>()
    const session = { metadata: null, playbackState: 'none', setActionHandler: (a: string, h: unknown) => { if (h) handlers.set(a, h); else handlers.delete(a) } }
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session })
    try {
      musicPlayer.play([t('1')], 0)
      await flush()
      expect(handlers.has('play')).toBe(true)
      musicPlayer.dispatch({ type: 'clear' })
      await flush()
      expect(handlers.size).toBe(0)
    } finally {
      delete (navigator as { mediaSession?: unknown }).mediaSession
    }
  })

  it('one key press reaching both the host bridge and the media session toggles once', async () => {
    const handlers = new Map<string, () => void>()
    const session = { metadata: null, playbackState: 'none', setActionHandler: (a: string, h: (() => void) | null) => { if (h) handlers.set(a, h); else handlers.delete(a) } }
    Object.defineProperty(navigator, 'mediaSession', { configurable: true, value: session })
    try {
      musicPlayer.play([t('1')], 0)
      await flush()
      expect(getPlayerSnapshot().playing).toBe(true)
      window.dispatchEvent(new CustomEvent('lumio-media-key', { detail: { action: 'playpause' } }))
      handlers.get('pause')?.()
      handlers.get('play')?.()
      await flush()
      expect(getPlayerSnapshot().playing).toBe(false)
    } finally {
      delete (navigator as { mediaSession?: unknown }).mediaSession
    }
  })
})
