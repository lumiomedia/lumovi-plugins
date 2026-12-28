import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests, TV_HOLD_MS } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { setTvSettings } from '../tv-settings-store'
import { TvPlayerChromeTv } from './chrome-tv'
import { isReminded } from '../../reminders'
import { NAV_INITIAL, navReduce, type NavCtx } from './player-nav'
import { cleanChannelName, cleanProgrammeTitle } from './title-clean'

/*
  Rättningar efter den oberoende granskningen av del 1 (2026-12-27). Varje
  test återger ett fall granskaren hittade.
*/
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
function draw(over: { tv?: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; channel?: typeof channels[number] } = {}) {
  const props = { tv: over.tv ?? tv(), controls: over.controls ?? controls() }
  const view = render(<TvPlayerChromeTv channel={over.channel ?? channels[1]} tv={props.tv} controls={props.controls} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
  return { view, ...props }
}

beforeEach(() => { __resetForTests(); seedLiveTvIndex(); __setTvModeForTests(true); vi.useFakeTimers(); vi.setSystemTime(now) })
afterEach(() => { cleanup(); document.body.innerHTML = ''; __setTvModeForTests(false); vi.useRealTimers() })

describe('granskningens rättningar', () => {
  it('felskärmens knappar får sina tangenter: kromen tar dem inte', () => {
    draw()
    const error = document.createElement('div')
    error.setAttribute('data-player-error', '')
    const retry = document.createElement('button')
    error.appendChild(retry)
    document.body.appendChild(error)
    const spy = vi.fn()
    window.addEventListener('keydown', spy)
    act(() => { fireEvent.keyDown(retry, { key: 'Enter' }) })
    act(() => { fireEvent.keyDown(retry, { key: 'ArrowRight' }) })
    expect(spy).toHaveBeenCalledTimes(2)
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    window.removeEventListener('keydown', spy)
  })
  it('en repris kallas inte LIVE', () => {
    draw({ tv: tv({ replay: true }) })
    press('Enter')
    expect(screen.getByTestId('p2-controls')).toBeTruthy()
    expect(screen.queryByTestId('p2-live')).toBeNull()
  })
  it('utan cache: upp från knappraden lämnar inte fokus osynligt', () => {
    const ctx: NavCtx = { controls: ['pause', 'channels'], tabs: ['channels'], rowCount: 0, playingRow: 0, multiRows: 0, behind: false, seekable: false, guideCategories: 1, guidePlayingRow: 0, guideProgs: [], nowMs: 0, avSyncRow: null }
    expect(navReduce({ ...NAV_INITIAL, mode: 'controls' }, 'up', ctx)).toEqual({ state: { ...NAV_INITIAL, mode: 'controls' }, effects: [{ t: 'noSeek' }] })
    expect(navReduce({ ...NAV_INITIAL, mode: 'controls' }, 'up', { ...ctx, seekable: true }).state.mode).toBe('timeline')
  })
  it('första spolningen: väntläget står kvar tills motorn hunnit dit (Android kan ta 10 s)', () => {
    const ts = timeshift()
    draw({ controls: controls({ timeshift: ts }) })
    press('ArrowLeft')
    act(() => { vi.advanceTimersByTime(8000) })
    press('Enter') // kontrollerna (tidslinjen kan ha gömts)
    expect(document.querySelector('[data-p2-control="live"]')).not.toBeNull()
    expect(ts.onSeek).toHaveBeenCalledTimes(1)
    // Ett andra hopp räknar vidare från −0:30, inte från live.
    press('ArrowUp'); press('ArrowLeft')
    expect(ts.onSeek).toHaveBeenLastCalledWith(540)
  })
  it('målet släpps när motorn hunnit dit', () => {
    const ts = timeshift()
    const { view, tv: props } = draw({ controls: controls({ timeshift: ts }) })
    press('ArrowLeft')
    const reached = controls({ timeshift: { ...ts, timePos: 570 } })
    view.rerender(<TvPlayerChromeTv channel={channels[1]} tv={props} controls={reached} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    act(() => { vi.advanceTimersByTime(1500) })
    const back = controls({ timeshift: { ...ts, timePos: 600 } })
    view.rerender(<TvPlayerChromeTv channel={channels[1]} tv={props} controls={back} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    press('Enter')
    expect(document.querySelector('[data-p2-control="live"]')).toBeNull()
  })
  it('listarbetet görs inte om vid varje omritning', () => {
    let reads = 0
    const counted = Array.from({ length: 200 }, (_, i) => { const base = ch(`Kanal ${i}`); return Object.defineProperty({ ...base }, 'name', { get() { reads += 1; return base.name }, enumerable: true }) }) as typeof channels
    const props = tv({ neighbours: counted })
    const c = controls()
    const view = render(<TvPlayerChromeTv channel={counted[5]} tv={props} controls={c} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    const after = reads
    view.rerender(<TvPlayerChromeTv channel={counted[5]} tv={{ ...props, nowMs: now + 1 }} controls={c} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(reads - after).toBeLessThan(20)
  })
  it('titlar med kolon som inte är matcher lämnas i fred', () => {
    expect(cleanProgrammeTitle('Mission: Impossible - Fallout')).toEqual({ title: 'Mission: Impossible - Fallout', kind: null })
    expect(cleanProgrammeTitle('Star Wars: Episode IV - A New Hope').title).toBe('Star Wars: Episode IV - A New Hope')
    expect(cleanProgrammeTitle('Pl-studion: Coventry - Chelsea').title).toBe('Coventry – Chelsea')
    expect(cleanProgrammeTitle('Premier League : Coventry - Chelsea')).toEqual({ title: 'Coventry – Chelsea', kind: 'Premier League' })
  })
  it('bara riktiga landsmärken stryks ur kanalnamn', () => {
    expect(cleanChannelName('Nova TV HD').name).toBe('Nova TV')
    expect(cleanChannelName('Disney XD HD').name).toBe('Disney XD')
    expect(cleanChannelName('V Sport Premium FHD SE').name).toBe('V Sport Premium')
  })
  it('pil med eget hållkommando: kort tryck zappar vid släpp, håll zappar inte', () => {
    setTvSettings({ remoteKeys: [{ key: 'ArrowUp', short: 'none', long: 'favourite' }] })
    draw()
    act(() => { fireEvent.keyDown(window, { key: 'ArrowUp' }) })
    expect(screen.queryByTestId('zap-card')).toBeNull()
    act(() => { vi.advanceTimersByTime(100); fireEvent.keyUp(window, { key: 'ArrowUp' }) })
    expect(screen.getByTestId('zap-card')).toBeTruthy()
    cleanup()
    const { tv: props } = draw()
    act(() => { fireEvent.keyDown(window, { key: 'ArrowUp' }) })
    act(() => { vi.advanceTimersByTime(TV_HOLD_MS + 50); fireEvent.keyUp(window, { key: 'ArrowUp' }) })
    act(() => { vi.advanceTimersByTime(1000) })
    expect(screen.queryByTestId('zap-card')).toBeNull()
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
  })
  it('OK medan ett kanalnummer skrivs går till skalet', () => {
    draw()
    const digits = document.createElement('div')
    digits.setAttribute('data-testid', 'zap-digits')
    document.body.appendChild(digits)
    const spy = vi.fn()
    window.addEventListener('keydown', spy)
    press('Enter')
    expect(spy).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    window.removeEventListener('keydown', spy)
  })
  it('pekare i TV-läget: en rörelse visar kontrollerna och ett klick kör knappen', () => {
    const c = controls()
    const first = draw({ controls: c })
    act(() => { fireEvent.pointerMove(window) })
    expect(screen.getByTestId('p2-controls')).toBeTruthy()
    act(() => { fireEvent.click(document.querySelector('[data-p2-control="picture"]')!) })
    expect(c.onCycleAspect).toHaveBeenCalledTimes(1)
    act(() => { fireEvent.click(document.querySelector('[data-p2-control="channels"]')!) })
    expect(screen.getByTestId('p2-panel')).toBeTruthy()
    act(() => { fireEvent.click(screen.getAllByTestId('p2-row')[2]) })
    expect(first.tv.onSwitchChannel).toHaveBeenCalledWith(channels[2])
  })
  it('alternativmenyn lägger kanalen i multiview', () => {
    const { tv: props } = draw()
    press('Enter')
    act(() => { fireEvent.keyDown(window, { key: 'Enter' }) })
    act(() => { vi.advanceTimersByTime(TV_HOLD_MS + 10) })
    act(() => { fireEvent.keyUp(window, { key: 'Enter' }) })
    act(() => { fireEvent.click(screen.getByText('Add to multiview')) })
    expect(props.onAddToMultiview).toHaveBeenCalledWith(channels[1])
  })
  it('när spelaren öppnas visas kanalen en stund utan att fjärren byter läge', () => {
    const { tv: props } = draw()
    expect(screen.getByTestId('p2-title')).toHaveTextContent('B')
    expect(screen.queryByTestId('p2-controls')).toBeNull()
    // Pilarna zappar fortfarande direkt.
    press('ArrowDown')
    expect(screen.getByTestId('zap-card')).toBeTruthy()
    cleanup()
    draw()
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByTestId('p2-title')).toBeNull()
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
  })
})

describe('ljud av och påminnelse i knappraden (Jerry 2026-12-27: "volym saknas", "innan kunde jag klicka på remind me på next")', () => {
  // Mer står sist i raden; knappen före den är den testet vill åt.
  const end = () => { for (let i = 0; i < 12; i += 1) press('ArrowRight'); press('ArrowLeft') }
  it('Ljud av finns i raden och växlar', () => {
    const c = controls()
    draw({ controls: c })
    // Ljud står i vänstergruppen, direkt efter Paus (som på desktop).
    press('Enter'); press('ArrowRight')
    expect(document.querySelector('[data-p2-focused="1"]')?.getAttribute('data-p2-control')).toBe('mute')
    expect(document.querySelector('[data-p2-control="mute"]')).toHaveTextContent('Mute')
    press('Enter')
    expect(c.onToggleMute).toHaveBeenCalledTimes(1)
  })
  it('avstängt ljud syns på knappen även utan fokus', () => {
    draw({ controls: controls({ muted: true }) })
    press('Enter')
    expect(document.querySelector('[data-p2-control="mute"]')).toHaveAttribute('aria-pressed', 'true')
    // Rosa ikon, ingen ruta och ingen text i raden: namnet kommer i etiketten när man står på den.
    expect(document.querySelector<HTMLElement>('[data-p2-control="mute"]')!.style.color.toUpperCase()).toBe('#FF9AA6')
    expect(document.querySelector('[data-p2-control="mute"]')).toHaveAttribute('aria-label', 'Unmute')
  })
  it('Påminn mig för nästa program: sätts med OK och knappen säger det', () => {
    const next = { title: 'Football', start: now + 30 * 60_000, stop: now + 90 * 60_000 }
    const withNext = tv({ nowFor: () => ({ now: { title: 'GameDay', start: now - 60_000, stop: now + 30 * 60_000 }, next, later: null }) })
    draw({ tv: withNext })
    press('Enter'); end()
    expect(document.querySelector('[data-p2-focused="1"]')?.getAttribute('data-p2-control')).toBe('remind')
    // Knappen säger vilket program den gäller.
    expect(document.querySelector('[data-p2-control="remind"]')).toHaveTextContent('Remind me · Football')
    press('Enter')
    expect(isReminded(channels[1], next)).toBe(true)
    expect(document.querySelector('[data-p2-control="remind"]')).toHaveTextContent('Reminder set')
    expect(document.querySelector('[data-p2-control="remind"]')).toHaveAttribute('aria-pressed', 'true')
  })
  it('utan nästa program finns ingen påminnelseknapp', () => {
    draw()
    press('Enter')
    expect(document.querySelector('[data-p2-control="remind"]')).toBeNull()
  })
})

describe('Mer i knappraden på TV (Jerry 2026-12-27: menyn låg bara bakom håll OK på Paus)', () => {
  it('står sist, visar sitt namn i fokus och öppnar alternativmenyn', () => {
    const { tv: props } = draw()
    press('Enter')
    for (let i = 0; i < 12; i += 1) press('ArrowRight')
    expect(document.querySelector('[data-p2-focused="1"]')?.getAttribute('data-p2-control')).toBe('more')
    expect(document.querySelector('[data-p2-control="more"]')).toHaveTextContent('More')
    press('Enter')
    act(() => { fireEvent.click(screen.getByText('Channel details')) })
    expect(props.onOpenChannelDetails).toHaveBeenCalledTimes(1)
  })
})

describe('Mer ritas inne i spelaren (Mi Box 2026-12-27: appens meny var osynlig medan video spelas)', () => {
  it('listan ligger i kromet, inte i ett eget lager, och styrs med pilarna', () => {
    const { tv: props } = draw()
    press('Enter')
    for (let i = 0; i < 12; i += 1) press('ArrowRight')
    press('Enter')
    const panel = screen.getByTestId('p2-more')
    expect(document.querySelector('[data-p2="tv"]')!.contains(panel)).toBe(true)
    expect(screen.queryByTestId('tv-glass-menu')).toBeNull()
    const rows = [...panel.querySelectorAll('[data-testid="p2-more-row"]')].map((el) => el.textContent)
    expect(rows).toEqual(['Multiview', 'Add to multiview', 'Add to favourites', 'Channel details', 'Screen off'])
    press('ArrowDown'); press('ArrowDown'); press('Enter')
    expect(props.onToggleFavourite).toHaveBeenCalledTimes(1)
    expect(screen.queryByTestId('p2-more')).toBeNull()
  })
  it('håll OK på Paus öppnar samma lista, och Back går tillbaka till kontrollerna', () => {
    draw()
    press('Enter')
    act(() => { fireEvent.keyDown(window, { key: 'Enter' }) })
    act(() => { vi.advanceTimersByTime(TV_HOLD_MS + 10) })
    act(() => { fireEvent.keyUp(window, { key: 'Enter' }) })
    expect(screen.getByTestId('p2-more')).toBeTruthy()
    press('Escape')
    expect(screen.queryByTestId('p2-more')).toBeNull()
    expect(screen.getByTestId('p2-controls')).toBeTruthy()
  })
})
