import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import { TvPlayerChrome } from '../tv-player-chrome'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { TvPlayerChromeTv } from './chrome-tv'
import { controlIds } from './control-row'
import { NAV_INITIAL, type NavState } from './player-nav'
import { P2 } from './tokens'

const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('A'), ch('V Sport Premium FHD SE'), ch('C')]
const nowFor = (c: { name: string }) => (c.name.startsWith('V Sport')
  ? { now: { title: 'Premier League : Coventry - Chelsea', start: now - 81 * 60_000, stop: now + 39 * 60_000 }, next: { title: 'Premier League Studio', start: now + 39 * 60_000, stop: now + 99 * 60_000 }, later: null }
  : { now: null, next: null, later: null })

function tv(overrides: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 6, quality: 'FHD', favourite: false, bannerHideMs: 4000, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...overrides }
}
function controls(overrides: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 1, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...overrides }
}
const shown: NavState = { ...NAV_INITIAL, mode: 'controls' }
const draw = (over: { channel?: typeof channels[number]; tv?: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; nav?: NavState; paused?: boolean } = {}) =>
  render(<TvPlayerChromeTv channel={over.channel ?? channels[1]} tv={over.tv ?? tv()} controls={over.controls ?? controls()} paused={over.paused ?? false} onTogglePause={() => {}} onClose={() => {}} initialNav={over.nav ?? shown} />)

beforeEach(() => { __resetForTests(); seedLiveTvIndex(); __setTvModeForTests(true); vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(now) })
afterEach(() => { cleanup(); __setTvModeForTests(false); vi.useRealTimers() })

describe('nya spelarens grundvy på TV', () => {
  it('i TV-läget ritas den nya kromen, annars den gamla', () => {
    const a = render(<TvPlayerChrome channel={channels[1]} tv={tv()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(a.container.ownerDocument.querySelector('[data-p2="tv"]')).not.toBeNull()
    cleanup()
    __setTvModeForTests(false)
    const b = render(<TvPlayerChrome channel={channels[1]} tv={tv()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(b.container.ownerDocument.querySelector('[data-p2="tv"]')).toBeNull()
  })
  it('titelblocket: kanalnummer och städat namn, städad titel, typ och tid kvar', () => {
    draw()
    expect(screen.getByTestId('p2-channel')).toHaveTextContent('6 · V Sport Premium')
    expect(screen.getByTestId('p2-channel')).not.toHaveTextContent('FHD')
    expect(screen.getByTestId('p2-title')).toHaveTextContent('Coventry – Chelsea')
    expect(screen.getByTestId('p2-meta')).toHaveTextContent('FHD')
    expect(screen.getByTestId('p2-meta')).toHaveTextContent('Premier League · 39 min left')
  })
  it('utan tablå är kanalnamnet rubriken', () => {
    draw({ channel: channels[0], tv: tv({ channelNumber: 1, quality: null }) })
    expect(screen.getByTestId('p2-title')).toHaveTextContent('A')
    expect(document.querySelector('[data-p2="tv"]')).not.toHaveTextContent('No programme information')
  })
  it('knappraden har rätt ordning och bara knappen i fokus visar text', () => {
    draw()
    const ids = [...screen.getByTestId('p2-controls').querySelectorAll('[data-p2-control]')].map((el) => el.getAttribute('data-p2-control'))
    // Inspelning är på som standard; matcher, ljudspår och källor saknas i den här uppsättningen.
    expect(ids).toEqual(['pause', 'mute', 'channels', 'guide', 'record', 'picture', 'sleep', 'remind', 'more'])
    expect(screen.getByTestId('p2-controls').querySelector('[data-p2-control="pause"]')).toHaveTextContent('Pause')
    // Skiftningen går inte att läsa ur stilen i testmiljön; skuggan och markeringen visar fokus.
    expect(screen.getByTestId('p2-controls').querySelector('[data-p2-control="pause"]')).toHaveAttribute('data-p2-focused', '1')
    // Glas utan kant: skiftning och skugga, ingen ram (Jerry på Mi Boxen 2026-12-28).
    expect(screen.getByTestId('p2-controls').querySelector<HTMLElement>('[data-p2-control="pause"]')!.style.boxShadow).toBe(P2.focusGlassShadow)
    expect(screen.getByTestId('p2-controls').querySelector<HTMLElement>('[data-p2-control="mute"]')!.style.background).toBe('transparent')
    for (const id of ['channels', 'guide', 'record', 'picture', 'sleep', 'more']) {
      expect(screen.getByTestId('p2-controls').querySelector(`[data-p2-control="${id}"] [data-p2-label]`)).toBeNull()
    }
    expect(screen.getByTestId('p2-live')).toHaveTextContent('LIVE')
  })
  it('desktopformen: uppspelning och ljud till vänster, verktygen till höger, ikoner utan platta', () => {
    draw()
    const inGroup = (group: string) => [...screen.getByTestId(group).querySelectorAll('[data-p2-control]')].map((el) => el.getAttribute('data-p2-control'))
    expect(inGroup('p2-left')).toEqual(['pause', 'mute'])
    expect(inGroup('p2-tools')).toEqual(['channels', 'guide', 'record', 'picture', 'sleep', 'remind', 'more'])
    // LIVE står i vänstergruppen, som på desktop.
    expect(screen.getByTestId('p2-left')).toContainElement(screen.getByTestId('p2-live'))
    expect(document.querySelector<HTMLElement>('[data-p2-control="guide"]')!.style.background).toBe('transparent')
    // Namnet står i en bubbla ovanför knappen i fokus, så raden flyttar sig inte.
    expect(document.querySelector<HTMLElement>('[data-p2-control="pause"] [data-p2-label]')!.style.position).toBe('absolute')
  })
  it('fokus på en annan knapp flyttar texten dit', () => {
    draw({ nav: { ...shown, focus: 'guide' } })
    expect(screen.getByTestId('p2-controls').querySelector('[data-p2-control="guide"]')).toHaveTextContent('Guide')
    expect(screen.getByTestId('p2-controls').querySelector('[data-p2-control="pause"] [data-p2-label]')).toBeNull()
  })
  it('efter live: Go live med eftersläpningen direkt efter Paus, LIVE-märket borta', () => {
    draw({ controls: controls({ timeshift: { range: { start: 0, end: 600 }, timePos: 585, onSeek: vi.fn(), onJump: vi.fn(), onGoLive: vi.fn(), slackS: 3 } }) })
    const ids = [...screen.getByTestId('p2-controls').querySelectorAll('[data-p2-control]')].map((el) => el.getAttribute('data-p2-control'))
    expect(ids.slice(0, 2)).toEqual(['pause', 'live'])
    expect(screen.getByTestId('p2-controls').querySelector('[data-p2-control="live"]')).toHaveTextContent('Go live −0:15')
    expect(screen.queryByTestId('p2-live')).toBeNull()
  })
  it('Next visas nere till höger och göms medan tidslinjen har fokus', () => {
    draw()
    expect(screen.getByTestId('p2-next')).toHaveTextContent('Premier League Studio')
    expect(screen.getByTestId('p2-next').style.opacity).toBe('1')
    cleanup()
    draw({ nav: { ...shown, mode: 'timeline' } })
    expect(screen.getByTestId('p2-next').style.opacity).toBe('0')
  })
  it('i läget off ritas ingen knapprad (kanalen visas en stund när spelaren öppnas)', () => {
    draw({ nav: NAV_INITIAL })
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    expect(screen.getByTestId('p2-title')).toBeTruthy()
  })
  it('minsta text är 19 px', () => {
    draw()
    const root = document.querySelector<HTMLElement>('[data-p2="tv"]')!
    const sized = [...root.querySelectorAll<HTMLElement>('*')].filter((el) => el.style.fontSize && !el.closest('[data-p2-logo]'))
    const sizes = sized.filter((el) => !el.closest('[data-p2-control]')).map((el) => parseFloat(el.style.fontSize))
    expect(sizes.length).toBeGreaterThan(5)
    // Omgång 2 har mindre text; golvet är appens TV-skala (19).
    expect(Math.min(...sizes)).toBeGreaterThanOrEqual(19)
    // Knapptexten är 21 px halvfet, som appens övriga TV-knappar (Jerry på Mi Boxen 2026-12-27).
    const button = root.querySelector<HTMLElement>('[data-p2-control="pause"]')!
    expect(button.style.fontSize).toBe('21px')
    expect(button.style.fontWeight).toBe('600')
    expect(button.style.height).toBe('62px')
  })
  it('controlIds utelämnar det som saknas', () => {
    expect(controlIds({ behind: false, hasMatches: false, hasSources: false, hasAv: false, canRecord: false, hasMute: false, hasNext: false })).toEqual(['pause', 'channels', 'guide', 'picture', 'sleep', 'more'])
    expect(controlIds({ behind: true, hasMatches: true, hasSources: true, hasAv: true, canRecord: true, hasMute: true, hasNext: true })).toEqual(['pause', 'live', 'mute', 'av', 'channels', 'matches', 'guide', 'source', 'record', 'picture', 'sleep', 'remind', 'more'])
  })
})
