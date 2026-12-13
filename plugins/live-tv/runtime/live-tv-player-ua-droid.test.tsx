import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * User-Agent per spellista (2026-12-13) på Android-motorn: spelaren hämtar
 * strömmen själv, så listans sträng måste följa med som header.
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
    openNativePlayer: async (opts: { url: string; requestHeaders?: Record<string, string>; live?: { quality?: string; tunneling?: boolean } }) => { engine.calls.push(`open:${opts.url}|ua=${opts.requestHeaders?.['User-Agent'] ?? '-'}|q=${opts.live?.quality ?? '-'}|tun=${opts.live?.tunneling ? 1 : 0}`) },
    closeNativePlayer: async () => { engine.calls.push('close') },
    switchNativeSource: async (opts: { url: string; paused: boolean; atEnd: boolean }) => { engine.calls.push(`switch:${opts.url}|${opts.paused}|${opts.atEnd}`) },
    nativeSetNowPlaying: async (title: string, subtitle: string) => { engine.calls.push(`nowPlaying:${title}|${subtitle}`) },
    nativeSetVideoGeometry: async (opts: { aspectOverride?: string; panscan?: number }) => { engine.calls.push(`geo:${opts.aspectOverride}|${opts.panscan}`) },
  }
})

import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { setTvSettings } from './tv/tv-settings-store'
import { LiveTvPlayer } from './live-tv-player'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'
import { writePluginJson } from '@/lib/plugin-sdk'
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

describe('User-Agent per spellista (2026-12-13)', () => {
  it('kanalen öppnas med listans egen sträng', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [
      { id: 'a', name: 'A', createdAt: '', urlTvg: null, epgUrls: [], kind: 'm3u', url: 'http://tv.kkz.test:8080/get.php', source: 'http://tv.kkz.test:8080/get.php', userAgent: 'MyBox/1.0' },
    ])
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    await waitFor(() => expect(engine.calls.some((c) => c.startsWith('open:'))).toBe(true))
    expect(engine.calls.find((c) => c.startsWith('open:'))).toContain('|ua=MyBox/1.0')
  })

  it('utan egen sträng skickas ingen header (spelarens vanliga gäller)', async () => {
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    await waitFor(() => expect(engine.calls.some((c) => c.startsWith('open:'))).toBe(true))
    expect(engine.calls.find((c) => c.startsWith('open:'))).toContain('|ua=-')
  })
})

describe('fast videokvalitet och tunnling (2026-12-13)', () => {
  it('inställningarna följer med direktsändningens öppning', async () => {
    setTvSettings({ streamQuality: 'best', tunneling: true })
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    await waitFor(() => expect(engine.calls.some((c) => c.startsWith('open:'))).toBe(true))
    expect(engine.calls.find((c) => c.startsWith('open:'))).toContain('|q=best|tun=1')
  })
  it('auto och av skickar inget extra', async () => {
    setTvSettings({ streamQuality: 'auto', tunneling: false })
    render(<LiveTvPlayer channel={channel} onClose={() => {}} tv={tv()} />)
    await waitFor(() => expect(engine.calls.some((c) => c.startsWith('open:'))).toBe(true))
    expect(engine.calls.find((c) => c.startsWith('open:'))).toContain('|q=-|tun=0')
  })
})
