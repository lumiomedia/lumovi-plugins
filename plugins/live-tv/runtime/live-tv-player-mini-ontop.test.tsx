import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * MINIRUTAN MED VIDEON OVANPÅ WEBBVYN (app ≥ 0.1.654, Android 11+).
 *
 * Hålen genom sidan fladdrade vid rullning och raderna läckte in över videon
 * (Jerry 2026-12-09: "funkar mkt dåligt, fladdrar, homerows läcker in, svårt
 * att flytta på pip:en"). Kan appen rita ytan OVANPÅ webbvyn behövs inga hål:
 * sidan lämnas orörd, kontrollerna flyttar till en list under bilden (videon
 * täcker allt under sig), och rutan går att dra till valfritt hörn.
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
    reset() { state = base(); calls.length = 0 },
    set(patch: Record<string, unknown>) { state = { ...state, ...patch }; for (const l of [...listeners]) l() },
    subscribe(l: () => void) { listeners.add(l); return () => { listeners.delete(l) } },
    actions: {
      seek: async () => {}, seekRelative: async () => {}, setPlayPause: async () => {},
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
    openNativePlayer: async (opts: { url: string }) => { engine.calls.push(`open:${opts.url}`) },
    closeNativePlayer: async () => { engine.calls.push('close') },
    nativeSetBounds: async (rect: { left: number; top: number }) => { engine.calls.push(`bounds:${Math.round(rect.left)},${Math.round(rect.top)}`) },
    setAndroidImmersive: () => {},
  }
})

import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { LiveTvPlayer } from './live-tv-player'
import { __resetSurfaceCutouts, getSurfaceCutouts } from './tv/surface-cutouts'
import { __resetMiniTileForTests } from './tv/mobile/mini-tile'
import { miniDetachable } from './tv/player-host'
import type { LiveTvPlayerTvProps } from './tv/tv-player-types'

const channel = { name: 'SVT1', logo: null, group: 'Sweden', url: 'http://x/svt1.m3u8', tvgId: null }
function tv(): LiveTvPlayerTvProps {
  return {
    channelNumber: 1, quality: 'HD', favourite: false, bannerHideMs: 0, neighbours: [channel], pinnedKeys: [],
    nowFor: () => ({ now: null, next: null, later: null }), nowMs: Date.now(), locale: 'en-GB', gateOpen: false, phone: true,
    fullscreenOnRotate: false, keepAwake: false,
    onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(),
  }
}

/** Appens svar på `setSurfaceOnTop`, och varje kommando som skickades. */
let supported = true
const surfaceCmds: boolean[] = []
const realRect = Element.prototype.getBoundingClientRect
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
  __resetSurfaceCutouts()
  __resetMiniTileForTests()
  engine.reset()
  supported = true
  surfaceCmds.length = 0
  vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes('/api/native-player')) {
      const cmd = JSON.parse(String(init?.body ?? '{}')) as { cmd?: string; onTop?: boolean }
      if (cmd.cmd === 'setSurfaceOnTop') {
        surfaceCmds.push(Boolean(cmd.onTop))
        // En äldre app känner inte kommandot och svarar inte med JSON.
        return supported ? new Response(JSON.stringify({ supported: true }), { status: 200 }) : new Response('unknown', { status: 200 })
      }
    }
    return new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })
  }))
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this.hasAttribute('data-player-stage') && this.closest('[data-testid="live-tv-mini"]')) {
      return { left: 200, top: 600, width: 176, height: 99, right: 376, bottom: 699, x: 200, y: 600, toJSON: () => ({}) } as DOMRect
    }
    if (this.getAttribute('data-testid') === 'live-tv-mini') {
      // Som en riktig webbläsare: måttet följer med rutans `transform` under draget.
      const m = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec((this as HTMLElement).style.transform)
      const dx = m ? Number(m[1]) : 0
      const dy = m ? Number(m[2]) : 0
      return { left: 200 + dx, top: 600 + dy, width: 176, height: 135, right: 376 + dx, bottom: 735 + dy, x: 200 + dx, y: 600 + dy, toJSON: () => ({}) } as DOMRect
    }
    return realRect.call(this)
  }
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Element.prototype.getBoundingClientRect = realRect
  document.documentElement.removeAttribute('data-native-surfaces')
})

function Player(props: { mini?: boolean; onExpand?: () => void; onClose?: () => void }) {
  return <LiveTvPlayer channel={channel} onClose={props.onClose ?? (() => {})} tv={tv()} mini={props.mini} onMinimize={() => {}} onExpand={props.onExpand} />
}

describe('minirutan med videon ovanpå webbvyn', () => {
  it('stöd i appen: ytan läggs överst, sidan lämnas orörd — inga hål, ingen genomskinlig bakgrund', async () => {
    render(<Player mini />)
    await waitFor(() => expect(screen.getByTestId('live-tv-mini')).toHaveAttribute('data-on-top', '1'))
    expect(surfaceCmds).toEqual([true])
    expect(getSurfaceCutouts()).toHaveLength(0)
    expect(document.documentElement.hasAttribute('data-native-surfaces')).toBe(false)
    expect(document.body.style.getPropertyValue('background-color')).not.toBe('transparent')
  })

  it('kontrollerna står i en list UNDER bilden: kanalens namn och krysset', async () => {
    const onClose = vi.fn()
    render(<Player mini onClose={onClose} />)
    const bar = await screen.findByTestId('live-tv-mini-bar')
    expect(bar).toHaveTextContent('SVT1')
    expect(bar).toContainElement(screen.getByTestId('live-tv-mini-close'))
    fireEvent.click(screen.getByTestId('live-tv-mini-close'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
  })

  it('helskärm igen lägger tillbaka ytan under webbvyn', async () => {
    const { rerender } = render(<Player mini />)
    await waitFor(() => expect(surfaceCmds).toEqual([true]))
    rerender(<Player mini={false} />)
    await waitFor(() => expect(surfaceCmds).toEqual([true, false]))
    expect(document.documentElement.classList.contains('mpv-playing')).toBe(true)
  })

  // Uppmätt på S21 2026-12-09: kanalen föll tillbaka från HLS till TS, appen
  // stängde spelaren och öppnade en ny — och stängningen lägger ytan under
  // webbvyn igen. Rutan blev svart (videon låg under sidan). Efter varje ny
  // öppning ber rutan om "ovanpå" på nytt.
  it('en ny ström i rutan (kanalbyte, HLS→TS) lägger ytan överst igen', async () => {
    render(<Player mini />)
    await waitFor(() => expect(surfaceCmds).toEqual([true]))
    act(() => { engine.set({ fileLoaded: true, firstFrameRendered: true }) })
    await waitFor(() => expect(surfaceCmds.length).toBeGreaterThanOrEqual(2))
    const before = surfaceCmds.length
    // Spelaren stängs och öppnas: motorn nollar sina flaggor och laddar igen.
    act(() => { engine.set({ fileLoaded: false, firstFrameRendered: false }) })
    act(() => { engine.set({ fileLoaded: true }) })
    await waitFor(() => expect(surfaceCmds.length).toBeGreaterThan(before))
    expect(surfaceCmds.every((on) => on === true)).toBe(true)
  })

  it('äldre app utan stödet: hålen som förut, och rutan får inte lämna Live TV', async () => {
    supported = false
    render(<Player mini />)
    await waitFor(() => expect(getSurfaceCutouts()).toHaveLength(1))
    await waitFor(() => expect(surfaceCmds).toEqual([true]))
    expect(screen.getByTestId('live-tv-mini')).not.toHaveAttribute('data-on-top')
    expect(screen.queryByTestId('live-tv-mini-bar')).toBeNull()
    expect(document.documentElement.getAttribute('data-native-surfaces')).toBe('1')
    expect(miniDetachable()).toBe(false)
  })

  it('med ytan överst får rutan följa med ut ur Live TV', async () => {
    const { unmount } = render(<Player mini />)
    await waitFor(() => expect(miniDetachable()).toBe(true))
    unmount()
    expect(miniDetachable()).toBe(false)
  })

  it('rutan dras dit man vill och står kvar där; ytan följer med, och draget räknas inte som ett tryck', async () => {
    const onExpand = vi.fn()
    render(<Player mini onExpand={onExpand} />)
    const tile = await screen.findByTestId('live-tv-mini')
    await waitFor(() => expect(tile).toHaveAttribute('data-on-top', '1'))
    expect(tile).not.toHaveAttribute('data-placed')
    engine.calls.length = 0
    // Rutan står på (200, 600) i testet. Dras 80 px åt vänster och 250 px uppåt.
    fireEvent.pointerDown(tile, { pointerId: 1, clientX: 300, clientY: 650 })
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: 220, clientY: 400 })
    expect(tile.style.transform).toBe('translate(-80px, -250px)')
    await waitFor(() => expect(engine.calls.some((c) => c.startsWith('bounds:'))).toBe(true))
    fireEvent.pointerUp(tile, { pointerId: 1, clientX: 220, clientY: 400 })
    // Webbläsaren skickar trycket direkt efter att fingret släppts.
    fireEvent.click(screen.getByTestId('live-tv-mini-expand'))
    expect(onExpand).not.toHaveBeenCalled()
    // Ingen snäppning till ett hörn: exakt där den släpptes.
    await waitFor(() => expect(tile).toHaveAttribute('data-placed', '1'))
    expect(tile.style.left).toBe('120px')
    expect(tile.style.top).toBe('350px')
    expect(tile.style.transform).toBe('')
    // Nästa tryck är ett vanligt tryck igen.
    await new Promise((r) => setTimeout(r, 10))
    fireEvent.click(screen.getByTestId('live-tv-mini-expand'))
    expect(onExpand).toHaveBeenCalledTimes(1)
  })

  it('rutan går inte att släppa utanför skärmen', async () => {
    render(<Player mini />)
    const tile = await screen.findByTestId('live-tv-mini')
    fireEvent.pointerDown(tile, { pointerId: 1, clientX: 300, clientY: 650 })
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: -500, clientY: -900 })
    fireEvent.pointerUp(tile, { pointerId: 1, clientX: -500, clientY: -900 })
    await waitFor(() => expect(tile).toHaveAttribute('data-placed', '1'))
    expect(tile.style.left).toBe('8px')
    expect(tile.style.top).toBe('40px')
  })

  it('ett litet darr räknas som tryck, inte som drag', async () => {
    const onExpand = vi.fn()
    render(<Player mini onExpand={onExpand} />)
    const tile = await screen.findByTestId('live-tv-mini')
    fireEvent.pointerDown(tile, { pointerId: 1, clientX: 300, clientY: 650 })
    fireEvent.pointerMove(tile, { pointerId: 1, clientX: 303, clientY: 652 })
    fireEvent.pointerUp(tile, { pointerId: 1, clientX: 303, clientY: 652 })
    expect(tile).not.toHaveAttribute('data-placed')
    fireEvent.click(screen.getByTestId('live-tv-mini-expand'))
    expect(onExpand).toHaveBeenCalledTimes(1)
  })
})
