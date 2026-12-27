import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import { TvPlayerChrome } from '../tv-player-chrome'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'

const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('A'), ch('B'), ch('C')]
const nowFor = () => ({ now: { title: 'GameDay', start: now - 600_000, stop: now + 600_000 }, next: null, later: null })
function tv(over: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: 'HD', favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: true, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...over }
}
function controls(over: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 0.5, fullscreen: true, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...over }
}
const click = (el: Element) => act(() => { fireEvent.click(el) })
const draw = (c = controls(), t = tv()) => ({ c, t, view: render(<TvPlayerChrome channel={channels[1]} tv={t} controls={c} paused={false} onTogglePause={() => {}} onClose={() => {}} phoneLandscape />) })

beforeEach(() => { __resetForTests(); seedLiveTvIndex(); __setTvModeForTests(false) })
afterEach(cleanup)

describe('nya spelaren på telefon, liggande', () => {
  it('ritas i liggande läge, med desktopens knappar utom volym och helskärm', () => {
    draw()
    expect(document.querySelector('[data-p2="phoneLandscape"]')).not.toBeNull()
    expect(screen.queryByLabelText('Volume')).toBeNull()
    expect(document.querySelector('[data-p2-tool="fullscreen"]')).toBeNull()
    expect(document.querySelector('[data-p2-tool="channels"]')).not.toBeNull()
    expect(screen.getByTestId('p2-title')).toHaveTextContent('GameDay')
  })
  it('panelen öppnas från höger i full höjd, 430 bred, och kontrollerna göms medan den är öppen', () => {
    const { t } = draw()
    click(document.querySelector('[data-p2-tool="channels"]')!)
    const panel = screen.getByTestId('p2-panel')
    expect(panel.style.width).toBe('430px')
    expect(panel.style.top).toBe('0px')
    expect(panel.style.bottom).toBe('0px')
    expect(screen.queryByTestId('p2-tools')).toBeNull()
    click(within(panel).getAllByTestId('p2-row')[2])
    expect(t.onSwitchChannel).toHaveBeenCalledWith(channels[2])
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    expect(screen.getByTestId('p2-tools')).toBeTruthy()
  })
  it('låset gömmer allt utom låsknappen, och ett tryck i bilden visar inget förrän man låst upp', () => {
    draw()
    click(document.querySelector('[data-p2-tool="lock"]')!)
    expect(screen.queryByTestId('p2-tools')).toBeNull()
    expect(screen.queryByTestId('p2-title')).toBeNull()
    click(screen.getByTestId('p2-stage'))
    expect(screen.queryByTestId('p2-title')).toBeNull()
    click(screen.getByLabelText('Unlock'))
    expect(screen.getByTestId('p2-title')).toBeTruthy()
  })
  it('sidorna håller sig innanför telefonens urtag', () => {
    draw()
    const bar = screen.getByTestId('p2-bottom')
    expect(bar.getAttribute('data-p2-safe')).toBe('1')
  })
})
