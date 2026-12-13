import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'

/**
 * Surround till förstärkaren (2026-12-13): skrivbordets mpv skickar AC3/EAC3/
 * DTS orörda när valet är på, och nollar det annars (egenskapen lever kvar i
 * mpv mellan filerna — filmspelaren ska inte ärva den).
 */
const engine = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  let state = {
    timePos: 0, fileLoaded: false, playbackRestarted: false, firstFrameRendered: false,
    ended: false, loadFailed: false, loadFailedToken: 0, paused: false, pausedForCache: false,
  }
  return {
    get: () => state,
    set(patch: Partial<typeof state>) { state = { ...state, ...patch }; listeners.forEach((l) => l()) },
    reset() {
      state = { timePos: 0, fileLoaded: false, playbackRestarted: false, firstFrameRendered: false, ended: false, loadFailed: false, loadFailedToken: 0, paused: false, pausedForCache: false }
    },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
    // Stabila identiteter: spelarens öppningseffekt har dem som beroenden.
    resets: {
      resetEnded: () => { state = { ...state, ended: false }; listeners.forEach((l) => l()) },
      resetFileLoaded: () => { state = { ...state, fileLoaded: false }; listeners.forEach((l) => l()) },
      resetPlaybackRestarted: () => { state = { ...state, playbackRestarted: false }; listeners.forEach((l) => l()) },
      resetFirstFrameRendered: () => { state = { ...state, firstFrameRendered: false }; listeners.forEach((l) => l()) },
    },
  }
})

vi.mock('@/lib/plugin-sdk', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/lib/plugin-sdk')
  const React = await vi.importActual<typeof import('react')>('react')
  const useEngine = () => {
    const s = React.useSyncExternalStore(engine.subscribe, engine.get, engine.get)
    const base = (actual.useMpvPlayer as (on: boolean) => Record<string, unknown>)(true)
    return {
      ...base,
      ...s,
      ...engine.resets,
    }
  }
  return { ...actual, isDesktopTauriEnv: true, isAndroidTauriEnv: false, useMpvPlayer: useEngine }
})

import { __resetForTests, surfaceCalls } from '@/lib/plugin-sdk'
import { setTvSettings } from './tv/tv-settings-store'
import { LiveTvPlayer } from './live-tv-player'
import { AUDIO_PASSTHROUGH_CODECS } from './audio-passthrough'

const channel = { name: 'V Sport', logo: null, group: 'Sport', url: 'http://tv.kkz.test:8080/live/u/p/8171.ts', tvgId: null }

beforeEach(() => { __resetForTests(); engine.reset(); surfaceCalls.length = 0 })
afterEach(() => { cleanup() })

describe('surround till förstärkaren (2026-12-13)', () => {
  it('på: audio-spdif sätts före öppningen', async () => {
    setTvSettings({ audioPassthrough: true })
    render(<LiveTvPlayer channel={channel} onClose={() => {}} />)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    const prop = surfaceCalls.indexOf(`mpv:prop:audio-spdif=${AUDIO_PASSTHROUGH_CODECS}`)
    const open = surfaceCalls.findIndex((c) => c.startsWith('mpv:open:'))
    expect(prop).toBeGreaterThanOrEqual(0)
    expect(open).toBeGreaterThan(prop)
  })
  it('fast kvalitet Lägsta: hls-bitrate=min sätts i ett eget anrop före öppningen', async () => {
    setTvSettings({ streamQuality: 'lowest' })
    render(<LiveTvPlayer channel={channel} onClose={() => {}} />)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    const prop = surfaceCalls.indexOf('mpv:prop:hls-bitrate=min')
    const open = surfaceCalls.findIndex((c) => c.startsWith('mpv:open:'))
    expect(prop).toBeGreaterThanOrEqual(0)
    expect(open).toBeGreaterThan(prop)
    setTvSettings({ streamQuality: 'auto' })
  })
  it('värdet följer med i själva öppningen: mpv finns inte före första öppningen', async () => {
    setTvSettings({ audioPassthrough: true })
    render(<LiveTvPlayer channel={channel} onClose={() => {}} />)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(surfaceCalls).toContain(`mpv:open-arg:audioSpdif=${AUDIO_PASSTHROUGH_CODECS}`)
  })
  it('av (standard): egenskapen nollas', async () => {
    render(<LiveTvPlayer channel={channel} onClose={() => {}} />)
    await act(async () => { await new Promise((r) => setTimeout(r, 20)) })
    expect(surfaceCalls).toContain('mpv:prop:audio-spdif=')
  })
})
