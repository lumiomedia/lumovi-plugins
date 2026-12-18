import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { fakeClient, track } from '../../ui/__tests__/fake-client'
import { useFakeAudio } from '../../ui/__tests__/player-fixture'
import { MUSIC_WIDGET_EVENT, PROGRESS_PUSH_MS, accentHex, mountMusicWidget, widgetStateOf, type WidgetState } from '../music-widget'

const tick = () => new Promise((r) => setTimeout(r, 0))
const press = (action: string) => window.dispatchEvent(new CustomEvent(MUSIC_WIDGET_EVENT, { detail: action }))

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient({ coverUrl: (id: string, size?: number) => `/api/music/rest/src-1/getCoverArt?id=${id}&size=${size}` }))
  useFakeAudio()
})
afterEach(() => { _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('music home-screen widget (Android)', () => {
  it('sends the song, the artist, play state and a local cover address', () => {
    const s = widgetStateOf(track('1', { title: 'She', artist: 'Misfits', coverId: 'al-9' }), true, 'http://127.0.0.1:3011')
    expect(s).toEqual({ active: true, title: 'She', artist: 'Misfits', playing: true, coverUrl: 'http://127.0.0.1:3011/api/music/rest/src-1/getCoverArt?id=al-9&size=160', progress: 0, accent: null })
    expect(widgetStateOf(null, false, 'http://x')).toEqual({ active: false, title: '', artist: '', playing: false, coverUrl: null, progress: 0, accent: null })
  })

  it('never hands the widget a cover address outside the app (it would carry the source login)', () => {
    _setClientFactoryForTest(() => fakeClient({ coverUrl: () => 'http://nas.local:4533/rest/getCoverArt?u=me&t=secret' }))
    expect(widgetStateOf(track('1'), true, 'http://127.0.0.1:3011').coverUrl).toBeNull()
  })

  it('pushes on every change and only then; the buttons steer the player; close stops it', async () => {
    const sent: WidgetState[] = []
    const off = mountMusicWidget(async (s) => { sent.push(s) }, true)
    expect(sent.at(-1)!.active).toBe(false)
    musicPlayer.play([track('1'), track('2')], 0)
    await tick()
    expect(sent.at(-1)).toMatchObject({ active: true, title: 'Song 1', playing: true })
    const count = sent.length
    // Tiden tickar utan att något widgeten visar ändras: inget nytt anrop.
    musicPlayer.seek(10)
    expect(sent.length).toBe(count)
    press('next')
    await tick()
    expect(getPlayerSnapshot().queue.current?.id).toBe('2')
    expect(sent.at(-1)!.title).toBe('Song 2')
    press('toggle')
    await tick()
    expect(sent.at(-1)!.playing).toBe(false)
    press('prev')
    await tick()
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    press('close')
    await tick()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(sent.at(-1)!.active).toBe(false)
    off()
    press('toggle')
  })

  it('does nothing outside Android', () => {
    const post = vi.fn(async () => {})
    const off = mountMusicWidget(post, false)
    musicPlayer.play([track('1')], 0)
    expect(post).not.toHaveBeenCalled()
    off()
  })

  it('carries how far the song has come, and the app accent as a plain hex colour', () => {
    const s = widgetStateOf(track('1'), true, 'http://127.0.0.1:3011', { positionSec: 30, durationSec: 120, accent: '59 130 246' })
    expect(s.progress).toBe(0.25)
    expect(s.accent).toBe('#3b82f6')
    expect(widgetStateOf(track('1'), true, 'http://x', { positionSec: 500, durationSec: 100 }).progress).toBe(1)
    expect(widgetStateOf(track('1', { durationSec: 0 }), true, 'http://x', { positionSec: 5, durationSec: 0 }).progress).toBe(0)
    expect(accentHex('244, 132, 95')).toBe('#f4845f')
    expect(accentHex('')).toBeNull()
    expect(accentHex('red')).toBeNull()
    expect(accentHex('300 1 1')).toBeNull()
  })

  it('moves the line at most every few seconds while the time ticks', async () => {
    const sent: WidgetState[] = []
    let now = 1000
    const off = mountMusicWidget(async (s) => { sent.push(s) }, true, () => now)
    musicPlayer.play([track('1', { durationSec: 200 })], 0)
    await tick()
    const count = sent.length
    musicPlayer.seek(10)
    expect(sent.length).toBe(count)
    now += PROGRESS_PUSH_MS
    musicPlayer.seek(20)
    expect(sent.length).toBe(count + 1)
    expect(sent.at(-1)!.progress).toBeGreaterThan(0)
    // Samma läge igen: inget att rita om.
    now += PROGRESS_PUSH_MS
    musicPlayer.seek(20)
    expect(sent.length).toBe(count + 1)
    off()
  })
  it('reads the app accent at most every few seconds, not on every time tick (forced a full style pass, Mi Box 2026-12-18)', async () => {
    let now = 1000
    const off = mountMusicWidget(async () => {}, true, () => now)
    musicPlayer.play([track('1', { durationSec: 200 })], 0)
    await tick()
    const spy = vi.spyOn(window, 'getComputedStyle')
    for (let i = 1; i <= 20; i++) { now += 50; musicPlayer.seek(i) }
    expect(spy.mock.calls.length).toBeLessThanOrEqual(1)
    spy.mockRestore()
    off()
  })
})
