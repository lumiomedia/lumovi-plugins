import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * Bildformat per kanal (2026-12-13) på Android-motorn: samma styrbara
 * media3-mock som timeshift-testet, plus geometrikommandot.
 */
const engine = vi.hoisted(() => {
  const listeners = new Set<() => void>()
  const base = () => ({
    timePos: 0, duration: 0, fileLoaded: false, playbackRestarted: false, firstFrameRendered: false,
    ended: false, loadFailed: false, loadFailedToken: 0, paused: false, pausedForCache: false, isLive: false, behindWindow: false,
  })
  let state = base()
  const calls: string[] = []
  return {
    calls,
    get: () => state,
    set(patch: Partial<ReturnType<typeof base>>) { state = { ...state, ...patch }; listeners.forEach((l) => l()) },
    reset() { state = base(); calls.length = 0 },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
    actions: {
      seek: async (s: number) => { calls.push(`seek:${s}`) },
      seekRelative: async (d: number) => { calls.push(`seekRelative:${d}`) },
      setPlayPause: async (p: boolean) => { calls.push(`pause:${p}`); state = { ...state, paused: p }; listeners.forEach((l) => l()) },
      resetEnded: () => {}, resetFileLoaded: () => {}, resetPlaybackRestarted: () => {}, resetFirstFrameRendered: () => {},
    },
  }
})

vi.mock('@/lib/plugin-sdk', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/lib/plugin-sdk')
  const React = await vi.importActual<typeof import('react')>('react')
  const useEngine = () => {
    const s = React.useSyncExternalStore(engine.subscribe, engine.get, engine.get)
    const base = (actual.useNativePlayer as (on: boolean) => Record<string, unknown>)(true)
    return { ...base, ...s, ...engine.actions }
  }
  return {
    ...actual,
    isDesktopTauriEnv: false,
    isAndroidTauriEnv: true,
    useNativePlayer: useEngine,
    openNativePlayer: async (opts: { url: string; mimeType?: string }) => { engine.calls.push(`open:${opts.url}${opts.mimeType ? `|${opts.mimeType}` : ''}`) },
    closeNativePlayer: async () => { engine.calls.push('close') },
    switchNativeSource: async (opts: { url: string; paused: boolean; atEnd: boolean }) => { engine.calls.push(`switch:${opts.url}|${opts.paused}|${opts.atEnd}`) },
    nativeSetNowPlaying: async (title: string, subtitle: string) => { engine.calls.push(`nowPlaying:${title}|${subtitle}`) },
    nativeSetVideoGeometry: async (opts: { aspectOverride?: string; panscan?: number }) => { engine.calls.push(`geo:${opts.aspectOverride}|${opts.panscan}`) },
  }
})

import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { setTvSettings } from './tv/tv-settings-store'
import { LiveTvPlayer } from './live-tv-player'
import { channelKey } from './live-tv-data'
import { getChannelAspect, setChannelAspect } from './channel-aspect'
import type { LiveTvPlayerTvProps } from './tv/tv-player-types'

const channel = { name: 'SVT1', logo: null, group: 'Sweden', url: 'http://tv.kkz.test:8080/live/u/p/8171.ts', tvgId: null }

function tv(): LiveTvPlayerTvProps {
  return {
    channelNumber: 1, quality: 'HD', favourite: false, bannerHideMs: 0, neighbours: [channel], pinnedKeys: [],
    nowFor: () => ({ now: null, next: null, later: null }), nowMs: Date.now(), locale: 'en-GB', gateOpen: false, phone: false,
    fullscreenOnRotate: true, keepAwake: true,
    onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(),
  }
}

beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
  engine.reset()
  setTvSettings({ timeshiftEnabled: false })
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200 })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('bildformat per kanal (2026-12-13)', () => {
  it('kanalens sparade format läggs på när bilden kommit', async () => {
    setChannelAspect(channelKey(channel), 3)
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    await waitFor(() => expect(engine.calls.some((c) => c.startsWith('open:'))).toBe(true))
    act(() => engine.set({ fileLoaded: true, playbackRestarted: true, firstFrameRendered: true }))
    await waitFor(() => expect(engine.calls).toContain('geo:4:3|0'))
    expect(document.querySelector('[data-p2-tool="picture"]')).toHaveAttribute('aria-label', 'Picture format · 4:3')
  })

  it('att byta format i spelaren sparas på kanalen', async () => {
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    const picture = () => document.querySelector('[data-p2-tool="picture"]') as HTMLElement
    await waitFor(() => expect(picture()).not.toBeNull())
    fireEvent.click(picture())
    expect(getChannelAspect(channelKey(channel))).toBe(1)
    fireEvent.click(picture())
    fireEvent.click(picture())
    fireEvent.click(picture())
    fireEvent.click(picture())
    // Tillbaka på Auto: ingen post kvar.
    expect(getChannelAspect(channelKey(channel))).toBe(0)
  })

  it('utan sparat format: ingen geometri skickas', async () => {
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    act(() => engine.set({ fileLoaded: true, playbackRestarted: true, firstFrameRendered: true }))
    await new Promise((r) => setTimeout(r, 20))
    expect(engine.calls.filter((c) => c.startsWith('geo:'))).toEqual([])
  })
})
