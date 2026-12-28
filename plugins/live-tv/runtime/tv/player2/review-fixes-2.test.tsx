import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import { TvPlayerChrome } from '../tv-player-chrome'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { PlayerTimeline } from './timeline'
import { getTimeline } from './timeline-model'

/* Rättningar efter granskningen av desktop och telefon (2026-12-27). */
const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('A'), ch('B'), ch('C')]
const nowFor = () => ({ now: { title: 'GameDay', start: now - 600_000, stop: now + 600_000 }, next: null, later: null })
function tv(over: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: 'HD', favourite: false, bannerHideMs: 4000, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...over }
}
function controls(over: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 0.5, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...over }
}
const click = (el: Element) => act(() => { fireEvent.click(el) })
function draw(t: LiveTvPlayerTvProps, opts: { landscape?: boolean; controls?: LiveTvPlayerControls } = {}) {
  const c = opts.controls ?? controls()
  const onClose = vi.fn()
  render(<TvPlayerChrome channel={channels[1]} tv={t} controls={c} paused={false} onTogglePause={() => {}} onClose={onClose} phoneLandscape={opts.landscape} />)
  return { c, onClose, t }
}

beforeEach(() => { __resetForTests(); seedLiveTvIndex(); __setTvModeForTests(false); vi.useFakeTimers(); vi.setSystemTime(now) })
afterEach(() => { cleanup(); document.body.innerHTML = ''; delete document.documentElement.dataset.largeText; document.documentElement.style.removeProperty('--lt-text'); vi.useRealTimers() })

describe('desktop', () => {
  it('ett klick där felskärmens knapp ligger under bilden går till knappen', () => {
    draw(tv())
    const error = document.createElement('div')
    error.setAttribute('data-player-error', '')
    const retry = document.createElement('button')
    const onRetry = vi.fn()
    retry.addEventListener('click', onRetry)
    error.appendChild(retry)
    document.body.appendChild(error)
    const stage = screen.getByTestId('p2-stage')
    ;(document as unknown as { elementsFromPoint: (x: number, y: number) => Element[] }).elementsFromPoint = () => [stage, retry, error]
    click(stage)
    expect(onRetry).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('p2-bar')).toBeTruthy()
  })
  it('kontrollerna göms igen efter att panelen stängts under muspekaren', () => {
    draw(tv())
    click(document.querySelector('[data-p2-tool="channels"]')!)
    const panel = screen.getByTestId('p2-panel')
    act(() => { fireEvent.pointerMove(panel) })
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(screen.getByTestId('p2-panel')).toBeTruthy()
    click(within(panel).getAllByTestId('p2-row')[2])
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByTestId('p2-bar')).toBeNull()
  })
  it('Mer visar det som inte har egen knapp: favorit, kanalinfo, multiview', () => {
    const { t } = draw(tv())
    click(document.querySelector('[data-p2-tool="more"]')!)
    const panel = screen.getByTestId('p2-panel')
    click(within(panel).getByRole('button', { name: 'Add to favourites' }))
    expect(t.onToggleFavourite).toHaveBeenCalledTimes(1)
    click(document.querySelector('[data-p2-tool="more"]')!)
    click(within(screen.getByTestId('p2-panel')).getByRole('button', { name: 'Channel details' }))
    expect(t.onOpenChannelDetails).toHaveBeenCalledTimes(1)
    click(document.querySelector('[data-p2-tool="more"]')!)
    click(within(screen.getByTestId('p2-panel')).getByRole('button', { name: 'Add to multiview' }))
    expect(t.onAddToMultiview).toHaveBeenCalledWith(channels[1])
  })
  it('OK och pilar når inte vyn bakom spelaren; Backspace stänger', () => {
    const { onClose } = draw(tv())
    const spy = vi.fn()
    window.addEventListener('keydown', spy)
    act(() => { fireEvent.keyDown(document.body, { key: 'Enter' }) })
    act(() => { fireEvent.keyDown(document.body, { key: 'ArrowRight' }) })
    expect(spy).not.toHaveBeenCalled()
    act(() => { fireEvent.keyDown(window, { key: 'Backspace' }) })
    expect(onClose).toHaveBeenCalledTimes(1)
    window.removeEventListener('keydown', spy)
  })
  it('en repris märks Replay, inte LIVE', () => {
    draw(tv({ replay: true }))
    expect(screen.getByTestId('p2-live')).toHaveTextContent('Replay')
    expect(screen.getByTestId('p2-live')).not.toHaveTextContent('LIVE')
  })
})

describe('tidslinjen med pekare', () => {
  const NOW = 100_000
  const tl = (scrubbing: boolean) => getTimeline({ now: NOW, lag: 0, bufferStart: NOW - 1800, program: { start: NOW - 3600, end: NOW + 3600 }, scrubbing, liveToleranceS: 2 })
  const rect = () => ({ left: 100, width: 400, top: 0, height: 20, right: 500, bottom: 20, x: 100, y: 0, toJSON: () => ({}) })
  it('drag spolar EN gång, när man släpper', () => {
    const onSeekPct = vi.fn()
    render(<PlayerTimeline tl={tl(true)} surface="phone" focused pending={false} lag={0} locale="en-GB" onSeekPct={onSeekPct} />)
    const hit = screen.getByTestId('tl-hit')
    hit.getBoundingClientRect = rect
    fireEvent.pointerDown(hit, { clientX: 300 })
    fireEvent.pointerMove(hit, { clientX: 250, buttons: 1 })
    fireEvent.pointerMove(hit, { clientX: 200, buttons: 1 })
    expect(onSeekPct).not.toHaveBeenCalled()
    fireEvent.pointerUp(hit, { clientX: 200 })
    expect(onSeekPct).toHaveBeenCalledTimes(1)
    expect(onSeekPct).toHaveBeenCalledWith(25)
  })
  it('ett tryck som bara zoomar linjen (skalan byttes under fingret) spolar inte', () => {
    const onSeekPct = vi.fn()
    const view = render(<PlayerTimeline tl={tl(false)} surface="phone" focused={false} pending={false} lag={0} locale="en-GB" onSeekPct={onSeekPct} />)
    const hit = screen.getByTestId('tl-hit')
    hit.getBoundingClientRect = rect
    fireEvent.pointerDown(hit, { clientX: 300 })
    view.rerender(<PlayerTimeline tl={tl(true)} surface="phone" focused pending={false} lag={0} locale="en-GB" onSeekPct={onSeekPct} />)
    fireEvent.pointerUp(screen.getByTestId('tl-hit'), { clientX: 300 })
    expect(onSeekPct).not.toHaveBeenCalled()
  })
})

describe('telefon liggande', () => {
  it('ljud av och Mer finns; mittknapparna ligger högre än på desktop', () => {
    const { c, t } = draw(tv({ phone: true }), { landscape: true })
    click(screen.getByLabelText('Mute'))
    expect(c.onToggleMute).toHaveBeenCalledTimes(1)
    click(document.querySelector('[data-p2-tool="more"]')!)
    click(within(screen.getByTestId('p2-panel')).getByRole('button', { name: 'Channel details' }))
    expect(t.onOpenChannelDetails).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('p2-centre').style.top).toBe('30%')
  })
  it('panelen har en stängknapp, och låst spelare stängs inte av Bakåt', () => {
    const { onClose } = draw(tv({ phone: true }), { landscape: true })
    click(document.querySelector('[data-p2-tool="channels"]')!)
    click(within(screen.getByTestId('p2-panel')).getByLabelText('Close panel'))
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    click(document.querySelector('[data-p2-tool="lock"]')!)
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(onClose).not.toHaveBeenCalled()
  })
})

describe('telefon stående', () => {
  it('Mer visar kanalinfo och multiview', () => {
    const { t } = draw(tv({ phone: true }))
    click(document.querySelector('[data-p2-tool="more"]')!)
    const more = screen.getByTestId('p2-more')
    click(within(more).getByRole('button', { name: 'Channel details' }))
    expect(t.onOpenChannelDetails).toHaveBeenCalledTimes(1)
    click(document.querySelector('[data-p2-tool="more"]')!)
    click(within(screen.getByTestId('p2-more')).getByRole('button', { name: 'Multiview' }))
    expect(t.onOpenMultiview).toHaveBeenCalledTimes(1)
  })
  it('synläget: texten skalas och knapparna blir större', () => {
    document.documentElement.dataset.largeText = '1'
    document.documentElement.style.setProperty('--lt-text', '1.3')
    draw(tv({ phone: true }))
    expect(screen.getByTestId('p2-title').style.fontSize).toBe('30px')
    expect((document.querySelector('[data-p2-tool="picture"]') as HTMLElement).style.height).toBe('72px')
    expect(screen.getByRole('tab', { name: 'Channels' }).style.height).toBe('56px')
  })
  it('allt under bilden rullar som en kolumn, med luft för telefonens nederkant', () => {
    draw(tv({ phone: true }))
    // Kolumnen ligger i ytan under bilden, som också bär arken (omgång 2).
    const column = document.querySelector<HTMLElement>('[data-p2="phone"] [data-p2-safe-bottom="1"]')!
    expect(column.style.overflowY).toBe('auto')
  })
})
