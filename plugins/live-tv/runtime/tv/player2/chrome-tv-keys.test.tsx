import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests, TV_HOLD_MS } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { TvPlayerChromeTv } from './chrome-tv'
import { HOUR, MIN, fxMatch, fxSource } from '../../sport/__sport-fixture'
import type { PlayerSportProps } from '../tv-player-types'

const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('A'), ch('B'), ch('C')]
const nowFor = () => ({ now: null, next: null, later: null })

function tv(overrides: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: null, favourite: false, bannerHideMs: 4000, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...overrides }
}
const timeshift = (timePos = 600) => ({ range: { start: 0, end: 600 }, timePos, onSeek: vi.fn(), onJump: vi.fn(), onGoLive: vi.fn(), slackS: 3 })
function controls(overrides: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 1, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...overrides }
}
const press = (key: string) => { act(() => { fireEvent.keyDown(window, { key }) }); act(() => { fireEvent.keyUp(window, { key }) }) }
const focused = () => document.querySelector('[data-p2-focused="1"]')?.getAttribute('data-p2-control') ?? null

function draw(over: { tv?: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; paused?: boolean } = {}) {
  const onTogglePause = vi.fn()
  const onClose = vi.fn()
  const props = { tv: over.tv ?? tv(), controls: over.controls ?? controls() }
  const view = render(<TvPlayerChromeTv channel={channels[1]} tv={props.tv} controls={props.controls} paused={over.paused ?? false} onTogglePause={onTogglePause} onClose={onClose} />)
  return { onTogglePause, onClose, view, ...props }
}

beforeEach(() => { __resetForTests(); seedLiveTvIndex(); __setTvModeForTests(true); vi.useFakeTimers(); vi.setSystemTime(now) })
afterEach(() => { cleanup(); __setTvModeForTests(false); vi.useRealTimers() })

describe('nya spelarens fjärrstyrning på TV', () => {
  it('OK visar kontrollerna med Paus i fokus; Back gömmer dem; Back igen stänger spelaren', () => {
    const { onClose } = draw()
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    press('Enter')
    expect(focused()).toBe('pause')
    press('Escape')
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    press('Escape')
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('upp och ned zappar med kort och byter efter 0,8 s', () => {
    const { tv: props } = draw()
    press('ArrowDown')
    expect(screen.getByTestId('zap-card')).toBeTruthy()
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(800) })
    expect(props.onSwitchChannel).toHaveBeenCalledWith(channels[2])
  })
  it('OK i zappkortet byter direkt, Back avbryter', () => {
    const a = draw()
    press('ArrowUp'); press('Enter')
    expect(a.tv.onSwitchChannel).toHaveBeenCalledWith(channels[0])
    expect(screen.queryByTestId('zap-card')).toBeNull()
    cleanup()
    const b = draw()
    press('ArrowUp'); press('Escape')
    act(() => { vi.advanceTimersByTime(2000) })
    expect(b.tv.onSwitchChannel).not.toHaveBeenCalled()
    expect(b.onClose).not.toHaveBeenCalled()
  })
  it('vänster hoppar 30 s bakåt och öppnar tidslinjen', () => {
    const ts = timeshift()
    draw({ controls: controls({ timeshift: ts }) })
    press('ArrowLeft')
    expect(ts.onSeek).toHaveBeenCalledWith(570)
    expect(screen.getByTestId('tl-knob').style.width).toBe('40px')
  })
  it('utan cache säger vänster varför och söker inte', () => {
    draw()
    press('ArrowLeft')
    expect(screen.getByTestId('p2-noseek')).toHaveTextContent('Rewind is off for this channel')
    act(() => { vi.advanceTimersByTime(2100) })
    expect(screen.queryByTestId('p2-noseek')).toBeNull()
  })
  it('höger i knappraden flyttar fokus, OK kör knappen', () => {
    const c = controls()
    draw({ controls: c })
    press('Enter'); press('ArrowRight'); press('ArrowRight'); press('ArrowRight'); press('ArrowRight'); press('ArrowRight')
    expect(focused()).toBe('picture')
    press('Enter')
    expect(c.onCycleAspect).toHaveBeenCalledTimes(1)
  })
  it('OK på Paus pausar', () => {
    const { onTogglePause } = draw()
    press('Enter'); press('Enter')
    expect(onTogglePause).toHaveBeenCalledTimes(1)
  })
  it('Go live söker till live och startar en pausad spelare', () => {
    const ts = timeshift(500)
    const { onTogglePause } = draw({ controls: controls({ timeshift: ts }), paused: true })
    press('Enter'); press('ArrowRight')
    expect(focused()).toBe('live')
    press('Enter')
    expect(ts.onGoLive).toHaveBeenCalledTimes(1)
    expect(onTogglePause).toHaveBeenCalledTimes(1)
  })
  it('hållen OK på Paus öppnar glasmenyn och pausar inte', () => {
    const { onTogglePause } = draw()
    press('Enter')
    act(() => { fireEvent.keyDown(window, { key: 'Enter' }) })
    act(() => { vi.advanceTimersByTime(TV_HOLD_MS + 10) })
    act(() => { fireEvent.keyUp(window, { key: 'Enter' }) })
    expect(onTogglePause).not.toHaveBeenCalled()
    expect(screen.getByText('Channel details')).toBeTruthy()
  })
  it('kontrollerna göms efter inställd tid', () => {
    draw()
    press('Enter')
    act(() => { vi.advanceTimersByTime(3900) })
    expect(screen.queryByTestId('p2-controls')).not.toBeNull()
    act(() => { vi.advanceTimersByTime(200) })
    expect(screen.queryByTestId('p2-controls')).toBeNull()
  })
  it('PIN-rutan öppen: kromen tar inga tangenter och zappkortet är borta', () => {
    const { view, onClose } = draw()
    press('ArrowDown')
    expect(screen.getByTestId('zap-card')).toBeTruthy()
    view.rerender(<TvPlayerChromeTv channel={channels[1]} tv={tv({ gateOpen: true })} controls={controls()} paused={false} onTogglePause={() => {}} onClose={onClose} />)
    expect(screen.queryByTestId('zap-card')).toBeNull()
    const spy = vi.fn()
    window.addEventListener('keydown', spy)
    press('Enter')
    expect(spy).toHaveBeenCalled()
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    window.removeEventListener('keydown', spy)
  })
  it('tangenter som kromen tar når inte andra lyssnare', () => {
    draw()
    const spy = vi.fn()
    window.addEventListener('keydown', spy)
    press('ArrowUp')
    expect(spy).not.toHaveBeenCalled()
    window.removeEventListener('keydown', spy)
  })
  it('CH+ zappar till nästa kanal även med kontrollerna uppe', () => {
    const { tv: props } = draw()
    press('Enter'); press('ChannelUp')
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    act(() => { vi.advanceTimersByTime(800) })
    expect(props.onSwitchChannel).toHaveBeenCalledWith(channels[2])
  })
  it('hållen vänster hoppar högst ett steg per 250 ms', () => {
    const ts = timeshift()
    draw({ controls: controls({ timeshift: ts }) })
    act(() => { fireEvent.keyDown(window, { key: 'ArrowLeft' }) })
    for (let i = 0; i < 5; i += 1) { act(() => { vi.advanceTimersByTime(50); fireEvent.keyDown(window, { key: 'ArrowLeft', repeat: true }) }) }
    expect(ts.onSeek).toHaveBeenCalledTimes(2)
  })
})

describe('panelen via fjärren', () => {
  it('ned från kontrollerna öppnar kanallistan på kanalen som spelas; OK på en annan rad byter och gömmer', () => {
    const { tv: props } = draw()
    press('Enter'); press('ArrowDown')
    expect(screen.getByTestId('p2-panel')).toBeTruthy()
    const rows = screen.getAllByTestId('p2-row')
    expect(rows[1]).toHaveAttribute('aria-current', 'true')
    press('ArrowDown'); press('Enter')
    expect(props.onSwitchChannel).toHaveBeenCalledWith(channels[2])
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    expect(screen.queryByTestId('p2-controls')).toBeNull()
  })
  it('panelen göms inte av sig själv, och Back går tillbaka till kontrollerna', () => {
    draw()
    press('Enter'); press('ArrowDown')
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(screen.getByTestId('p2-panel')).toBeTruthy()
    press('Escape')
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    expect(focused()).toBe('pause')
  })
  it('flikarna: upp förbi första raden, höger byter till Matches', () => {
    const here = fxSource('B')
    const sport: PlayerSportProps = { matches: [fxMatch({ id: 'here', home: 'Coventry', away: 'Chelsea', start: Date.now() - 30 * MIN, stop: Date.now() + HOUR, sources: [here] }), fxMatch({ id: 'else', home: 'Arsenal', away: 'Bayern', start: Date.now() - 20 * MIN, stop: Date.now() + HOUR, sources: [fxSource('C')] })], overrides: {}, view: 'matchday', onSwitchMatch: vi.fn(), onSwitchSource: vi.fn(), onOpenMultiview: vi.fn(), isKnownChannel: () => true, playlistName: () => 'Xtream' }
    draw({ tv: tv({ sport }) })
    press('Enter'); press('ArrowDown')
    press('ArrowUp'); press('ArrowUp')
    press('ArrowRight')
    expect(document.querySelector('[data-p2-tab="matches"]')).toHaveAttribute('aria-selected', 'true')
    // Två matcher markeras med höger + OK, sedan Watch 2 together.
    press('ArrowDown'); press('ArrowRight'); press('Enter')
    press('ArrowDown'); press('ArrowRight'); press('Enter')
    expect(screen.getByTestId('p2-panel')).toHaveTextContent('Watch 2 together')
    press('ArrowDown'); press('Enter')
    expect(sport.onOpenMultiview).toHaveBeenCalledWith([here.channelKey, fxSource('C').channelKey])
  })
  it('knappen Matches visar antalet livematcher och öppnar fliken', () => {
    const sport: PlayerSportProps = { matches: [fxMatch({ id: 'else', home: 'Arsenal', away: 'Bayern', start: Date.now() - 20 * MIN, stop: Date.now() + HOUR, sources: [fxSource('C')] })], overrides: {}, view: 'matchday', onSwitchMatch: vi.fn(), onSwitchSource: vi.fn(), onOpenMultiview: vi.fn(), isKnownChannel: () => true, playlistName: () => 'Xtream' }
    draw({ tv: tv({ sport }) })
    press('Enter')
    expect(document.querySelector('[data-p2-control="matches"]')).toHaveTextContent('1')
    press('ArrowRight'); press('ArrowRight'); press('ArrowRight'); press('Enter')
    expect(document.querySelector('[data-p2-tab="matches"]')).toHaveAttribute('aria-selected', 'true')
    press('Enter')
    expect(sport.onSwitchMatch).toHaveBeenCalledTimes(1)
  })
})
