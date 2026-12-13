import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { mountScrobbler, scrobbleDue, type ScrobbleTarget } from '../scrobbler'
import { fakeClient, track } from '../../ui/__tests__/fake-client'
import { useFakeAudio, type FakeAudio } from '../../ui/__tests__/player-fixture'

describe('when a play counts (Last.fm\'s rule)', () => {
  it('the song is longer than 30 s and half of it, or 4 minutes, has been heard', () => {
    expect(scrobbleDue(200, 99)).toBe(false)
    expect(scrobbleDue(200, 100)).toBe(true)
    expect(scrobbleDue(1200, 239)).toBe(false)
    expect(scrobbleDue(1200, 240)).toBe(true)
  })
  it('a song of 30 s or less never counts, nor one without a known length', () => {
    expect(scrobbleDue(30, 30)).toBe(false)
    expect(scrobbleDue(undefined, 500)).toBe(false)
    expect(scrobbleDue(0, 500)).toBe(false)
  })
})

describe('the scrobbler', () => {
  let audio: FakeAudio
  let stop: () => void = () => {}
  let calls: string[] = []
  const target = (id = 'a', fail = false): ScrobbleTarget => ({
    id,
    nowPlaying: vi.fn(async (t) => { calls.push(`${id}:now:${t.id}`) }),
    played: vi.fn(async (t, startedAtMs) => { if (fail) throw new Error('offline'); calls.push(`${id}:played:${t.id}@${startedAtMs}`) }),
  })
  // Listening = the position moving forward a little at a time.
  const listen = async (from: number, to: number) => {
    for (let s = from; s <= to; s += 1) await act(async () => { audio.currentTime = s; audio.dispatchEvent(new Event('timeupdate')) })
  }
  const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

  beforeEach(() => {
    __resetScopedStorage()
    calls = []
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    audio = useFakeAudio()
    ;(globalThis as unknown as { __lumioIncognitoSession?: unknown }).__lumioIncognitoSession = { on: false, since: null }
  })
  afterEach(() => { stop(); stop = () => {}; _setClientFactoryForTest(null); _resetPlayerForTest(); vi.restoreAllMocks() })

  it('says "now playing" when a song starts, and "played" once half of it has been heard', async () => {
    const a = target()
    stop = mountScrobbler(() => [a], () => 1_797_000_000_000)
    musicPlayer.play([track('1', { durationSec: 40 })], 0)
    await flush()
    expect(calls).toEqual(['a:now:1'])
    await listen(1, 19)
    expect(calls).toEqual(['a:now:1'])
    await listen(20, 22)
    await flush()
    expect(calls).toEqual(['a:now:1', 'a:played:1@1797000000000'])
    // The rest of the song changes nothing: one play, one scrobble.
    await listen(23, 39)
    await flush()
    expect(calls.filter((c) => c.includes('played')).length).toBe(1)
  })

  it('skipping ahead is not listening', async () => {
    const a = target()
    stop = mountScrobbler(() => [a])
    musicPlayer.play([track('1', { durationSec: 40 })], 0)
    await flush()
    await listen(1, 5)
    await act(async () => { audio.currentTime = 38; audio.dispatchEvent(new Event('timeupdate')) })
    await flush()
    expect(calls.some((c) => c.includes('played'))).toBe(false)
  })

  it('the next song is a new play, and so is the same song started over', async () => {
    const a = target()
    stop = mountScrobbler(() => [a])
    musicPlayer.play([track('1', { durationSec: 40 }), track('2', { durationSec: 40 })], 0)
    await flush()
    await listen(1, 21)
    musicPlayer.next()
    await flush()
    await act(async () => { audio.currentTime = 0; audio.dispatchEvent(new Event('timeupdate')) })
    await listen(1, 21)
    await flush()
    expect(calls.filter((c) => c.includes('played')).map((c) => c.split('@')[0])).toEqual(['a:played:1', 'a:played:2'])
    expect(calls.filter((c) => c.includes('now'))).toEqual(['a:now:1', 'a:now:2'])
  })

  it('the same song played again from the start is a second play', async () => {
    const a = target()
    stop = mountScrobbler(() => [a])
    musicPlayer.play([track('1', { durationSec: 40 })], 0)
    await flush()
    await listen(1, 21)
    await act(async () => { audio.currentTime = 0; audio.dispatchEvent(new Event('timeupdate')) })
    await listen(1, 21)
    await flush()
    expect(calls.filter((c) => c.includes('played')).length).toBe(2)
    expect(calls.filter((c) => c.includes('now')).length).toBe(2)
  })

  it('every target is told, and one failing does not stop the other', async () => {
    const a = target('a', true)
    const b = target('b')
    stop = mountScrobbler(() => [a, b])
    musicPlayer.play([track('1', { durationSec: 40 })], 0)
    await flush()
    await listen(1, 21)
    await flush()
    expect(calls).toContain('b:played:1@' + calls.find((c) => c.startsWith('b:played'))!.split('@')[1])
    expect(a.played).toHaveBeenCalledTimes(1)
  })

  it('in incognito nothing is reported at all', async () => {
    ;(globalThis as unknown as { __lumioIncognitoSession?: unknown }).__lumioIncognitoSession = { on: true, since: 1 }
    const a = target()
    stop = mountScrobbler(() => [a])
    musicPlayer.play([track('1', { durationSec: 40 })], 0)
    await flush()
    await listen(1, 30)
    await flush()
    expect(calls).toEqual([])
  })

  it('stops reporting when it is switched off', async () => {
    const a = target()
    stop = mountScrobbler(() => [a])
    stop()
    stop = () => {}
    musicPlayer.play([track('1', { durationSec: 40 })], 0)
    await flush()
    expect(calls).toEqual([])
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
  })
})
