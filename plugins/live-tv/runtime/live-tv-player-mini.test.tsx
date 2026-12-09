import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

/**
 * MINISPELAREN (telefon). Spelaren står kvar monterad och strömmen öppnas
 * inte om; bara ramen byts: i miniläget är det en ruta ovanför flikraden,
 * sidan döljs inte (`mpv-playing`), Androids bakåtknapp går till appen
 * (ingen `data-lumio-player-open`), och nativa ytan får ett hål i Live TV:s
 * bakgrund där rutan står.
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
    nativeSetBounds: async (rect: { width: number; height: number }) => { engine.calls.push(`bounds:${rect.width}x${rect.height}`) },
    setAndroidImmersive: (on: boolean) => { engine.calls.push(`immersive:${on}`) },
  }
})

import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { LiveTvPlayer } from './live-tv-player'
import { __resetSurfaceCutouts, getSurfaceCutouts } from './tv/surface-cutouts'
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

const realRect = Element.prototype.getBoundingClientRect
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
  __resetSurfaceCutouts()
  engine.reset()
  vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 200, headers: { 'content-type': 'application/json' } })))
  // happy-dom mäter allt till 0: rutan får ett riktigt mått.
  Element.prototype.getBoundingClientRect = function (this: Element) {
    if (this.hasAttribute('data-player-stage') && this.closest('[data-testid="live-tv-mini"]')) {
      return { left: 200, top: 600, width: 176, height: 99, right: 376, bottom: 699, x: 200, y: 600, toJSON: () => ({}) } as DOMRect
    }
    return realRect.call(this)
  }
})
afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  Element.prototype.getBoundingClientRect = realRect
  document.documentElement.classList.remove('mpv-playing')
})

type Props = { mini?: boolean; onMinimize?: () => void; onExpand?: () => void; onClose?: () => void }
function Player(props: Props) {
  return <LiveTvPlayer channel={channel} onClose={props.onClose ?? (() => {})} tv={tv()} mini={props.mini} onMinimize={props.onMinimize} onExpand={props.onExpand} />
}

describe('LiveTvPlayer: minispelaren', () => {
  it('helskärm: sidan döljs och spelaren äger Bakåt som förut', () => {
    render(<Player mini={false} onMinimize={() => {}} />)
    expect(document.documentElement.classList.contains('mpv-playing')).toBe(true)
    expect(document.querySelector('[data-lumio-player-open="1"]')).not.toBeNull()
    expect(screen.queryByTestId('live-tv-mini')).toBeNull()
  })

  it('miniläget: ingen helskärmsklass, ingen spelarmarkering, en ruta i stället', () => {
    render(<Player mini onMinimize={() => {}} />)
    expect(document.documentElement.classList.contains('mpv-playing')).toBe(false)
    expect(document.querySelector('[data-lumio-player-open]')).toBeNull()
    expect(screen.getByTestId('live-tv-mini')).toBeInTheDocument()
  })

  // Jerry 2026-12-09: "den går till pip om jag backar när jag är på kanal.
  // den ska bara gå till pip om jag trycker på pip-ikonen". Bakåt stänger.
  it('kromets Bakåt stänger kanalen — bara PiP-knappen krymper', async () => {
    const onClose = vi.fn()
    const onMinimize = vi.fn()
    render(<Player mini={false} onMinimize={onMinimize} onClose={onClose} />)
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(onClose).toHaveBeenCalledTimes(1))
    expect(onMinimize).not.toHaveBeenCalled()
  })

  it('tryck på rutan förstorar; krysset stänger strömmen', async () => {
    const onExpand = vi.fn()
    const onClose = vi.fn()
    render(<Player mini onMinimize={() => {}} onExpand={onExpand} onClose={onClose} />)
    fireEvent.click(screen.getByTestId('live-tv-mini-expand'))
    expect(onExpand).toHaveBeenCalledTimes(1)
    fireEvent.click(screen.getByTestId('live-tv-mini-close'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    await waitFor(() => expect(engine.calls).toContain('close'))
  })

  it('byte mellan helskärm och ruta öppnar inte strömmen igen, men flyttar ytan', async () => {
    const { rerender } = render(<Player mini={false} onMinimize={() => {}} />)
    await waitFor(() => expect(engine.calls.filter((c) => c.startsWith('open:'))).toHaveLength(1))
    rerender(<Player mini onMinimize={() => {}} />)
    await waitFor(() => expect(engine.calls).toContain('bounds:176x99'))
    rerender(<Player mini={false} onMinimize={() => {}} />)
    await new Promise((r) => setTimeout(r, 50))
    expect(engine.calls.filter((c) => c.startsWith('open:'))).toHaveLength(1)
  })

  it('nativa ytan får ett hål där rutan står, och hålet stängs vid helskärm', async () => {
    const { rerender } = render(<Player mini onMinimize={() => {}} />)
    await waitFor(() => expect(getSurfaceCutouts()).toHaveLength(1))
    expect(getSurfaceCutouts()[0]).toMatchObject({ left: 200, top: 600, width: 176, height: 99 })
    rerender(<Player mini={false} onMinimize={() => {}} />)
    await waitFor(() => expect(getSurfaceCutouts()).toHaveLength(0))
  })

  it('Androids helskärmsläge (dolda systemfält) släpps i miniläget', async () => {
    const { rerender } = render(<Player mini={false} onMinimize={() => {}} />)
    expect(engine.calls.at(-1)).toBe('immersive:true')
    rerender(<Player mini onMinimize={() => {}} />)
    await waitFor(() => expect(engine.calls.filter((c) => c.startsWith('immersive:')).at(-1)).toBe('immersive:false'))
  })
})

describe('LiveTvPlayer: PiP-knappen på telefon', () => {
  // Jerry 2026-12-09: "ska ju kunna navigera appen med PiP". Androids PiP
  // lämnar appen; knappen ska krympa till minispelaren i appen. Systemets
  // PiP kommer ändå automatiskt när man lämnar appen med hemgesten.
  it('krymper till minispelaren i stället för att lämna appen', () => {
    const onMinimize = vi.fn()
    render(<Player mini={false} onMinimize={onMinimize} />)
    const pip = document.querySelector('[aria-label="Picture-in-picture"]') as HTMLElement
    expect(pip).not.toBeNull()
    fireEvent.click(pip)
    expect(onMinimize).toHaveBeenCalledTimes(1)
  })
})
