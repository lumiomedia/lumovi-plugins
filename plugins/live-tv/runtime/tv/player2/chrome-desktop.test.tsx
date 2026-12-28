import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { flushLiveTvIndex, seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, type LiveTvList } from '../../live-tv-data'
import { isReminded } from '../../reminders'
import type { EpgCacheEntry } from '../../epg/types'
import type { LiveAv } from '../../use-live-av'
import { TvPlayerChrome } from '../tv-player-chrome'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { PlayerChromeDesktop } from './chrome-desktop'

const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const H = 3_600_000
const ch = (name: string, tvgId: string | null = null) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId })
const espn = ch('ESPN FHD SE', 'espn.tv')
const other = ch('Other', 'other.tv')
const channels = [espn, other, ch('C')]
const list: LiveTvList = { id: 'l1', name: 'Xtream', channels, createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }
const programmes = [
  { title: 'Premier League : Coventry - Chelsea', description: 'S2026 E166 Omgång 17. Från Coventry (27/12-26).', start: now - H / 2, stop: now + H / 2 },
  { title: 'Football', start: now + H / 2, stop: now + 1.5 * H },
]
const cache: EpgCacheEntry = { index: { 'espn.tv': programmes, 'other.tv': [{ title: 'News', start: now - H / 2, stop: now + H / 2 }] }, fetchedAt: now, sources: [] }
const nowFor = (c: { name: string }) => (c.name.startsWith('ESPN') ? { now: programmes[0], next: programmes[1], later: null } : { now: null, next: null, later: null })

function tv(over: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 6, quality: 'FHD', favourite: false, bannerHideMs: 4000, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...over }
}
const timeshift = (timePos = 600) => ({ range: { start: 0, end: 600 }, timePos, onSeek: vi.fn(), onJump: vi.fn(), onGoLive: vi.fn(), slackS: 3 })
function controls(over: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 0.5, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...over }
}
function draw(over: { channel?: typeof espn; tv?: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; paused?: boolean } = {}) {
  const props = { tv: over.tv ?? tv(), controls: over.controls ?? controls(), onTogglePause: vi.fn(), onClose: vi.fn() }
  const view = render(<PlayerChromeDesktop channel={over.channel ?? espn} tv={props.tv} controls={props.controls} paused={over.paused ?? false} onTogglePause={props.onTogglePause} onClose={props.onClose} />)
  return { view, ...props }
}
const click = (el: Element) => act(() => { fireEvent.click(el) })
const settle = async () => { await flushLiveTvIndex(); await act(async () => {}) }

beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [])
  seedLiveTvIndex({ cache })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('nya spelaren på desktop', () => {
  it('ritas utanför TV-läget och telefonen', () => {
    render(<TvPlayerChrome channel={espn} tv={tv()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(document.querySelector('[data-p2="desktop"]')).not.toBeNull()
    expect(screen.queryByTestId('top-bar')).toBeNull()
  })
  it('titelblocket: kanal, städad titel, kvalitet och tid kvar; nästa program med påminnelse', () => {
    draw()
    expect(screen.getByTestId('p2-channel')).toHaveTextContent('6 · ESPN')
    expect(screen.getByTestId('p2-title')).toHaveTextContent('Coventry – Chelsea')
    expect(screen.getByTestId('p2-meta')).toHaveTextContent('Premier League · 30 min left')
    expect(screen.getByTestId('p2-next')).toHaveTextContent('Football')
    click(screen.getByLabelText('Remind me'))
    expect(isReminded(espn, programmes[1])).toBe(true)
    expect(screen.getByLabelText('Reminder set')).toHaveAttribute('aria-pressed', 'true')
  })
  it('knappraden: paus, LIVE och volym till vänster; verktygen i handoffens ordning till höger', () => {
    const av = { available: true, audio: [], subs: [], selectedAudio: null, selectedSub: null, delayMs: 0, hasChannelChoice: false, chooseAudio: vi.fn(), chooseSub: vi.fn(), setDelay: vi.fn(), applyToAll: vi.fn() } satisfies LiveAv
    draw({ controls: controls({ av, sleep: { mode: 'off', remainingMin: null, onCycle: vi.fn() } }) })
    const left = screen.getByTestId('p2-left')
    expect(within(left).getByLabelText('Pause')).toBeTruthy()
    expect(within(left).getByTestId('p2-live')).toHaveTextContent('LIVE')
    expect(within(left).getByLabelText('Volume')).toBeTruthy()
    const tools = [...screen.getByTestId('p2-tools').querySelectorAll('[data-p2-tool]')].map((el) => el.getAttribute('data-p2-tool'))
    expect(tools).toEqual(['av', 'channels', 'guide', 'record', 'picture', 'sleep', 'more', 'fullscreen'])
  })
  it('paus, ljud av, volym, bildformat, helskärm och stäng går till spelaren', () => {
    const { controls: c, onTogglePause, onClose } = draw()
    click(within(screen.getByTestId('p2-left')).getByLabelText('Pause'))
    expect(onTogglePause).toHaveBeenCalledTimes(1)
    click(screen.getByLabelText('Mute'))
    expect(c.onToggleMute).toHaveBeenCalledTimes(1)
    act(() => { fireEvent.change(screen.getByLabelText('Volume'), { target: { value: '80' } }) })
    expect(c.onVolume).toHaveBeenCalledWith(0.8)
    click(document.querySelector('[data-p2-tool="picture"]')!)
    expect(c.onCycleAspect).toHaveBeenCalledTimes(1)
    click(document.querySelector('[data-p2-tool="fullscreen"]')!)
    expect(c.onToggleFullscreen).toHaveBeenCalledTimes(1)
    click(screen.getByLabelText('Close'))
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('hopp 30 s runt paus mitt i bilden; framåt är avstängd när man är live', () => {
    const ts = timeshift()
    draw({ controls: controls({ timeshift: ts }) })
    expect(screen.getByLabelText('Forward 30 seconds')).toBeDisabled()
    click(screen.getByLabelText('Back 30 seconds'))
    expect(ts.onSeek).toHaveBeenCalledWith(570)
  })
  it('efter live: Go live med eftersläpningen, klick går till live och startar en pausad spelare', () => {
    const ts = timeshift(500)
    const { onTogglePause } = draw({ controls: controls({ timeshift: ts }), paused: true })
    const live = screen.getByTestId('p2-live')
    expect(live).toHaveTextContent('Go live −1:40')
    click(live)
    expect(ts.onGoLive).toHaveBeenCalledTimes(1)
    expect(onTogglePause).toHaveBeenCalledTimes(1)
  })
  it('utan cache finns inga hoppknappar', () => {
    draw()
    expect(screen.queryByLabelText('Back 30 seconds')).toBeNull()
  })
  it('klick i bilden döljer och visar kontrollerna', () => {
    draw()
    expect(screen.getByTestId('p2-bar')).toBeTruthy()
    click(screen.getByTestId('p2-stage'))
    expect(screen.queryByTestId('p2-bar')).toBeNull()
    click(screen.getByTestId('p2-stage'))
    expect(screen.getByTestId('p2-bar')).toBeTruthy()
  })
  it('Channels öppnar panelen till vänster och döljer kontrollerna; en rad byter kanal och stänger; klick i bilden stänger', () => {
    const { tv: props } = draw()
    click(document.querySelector('[data-p2-tool="channels"]')!)
    const panel = screen.getByTestId('p2-panel')
    expect(panel.style.left).toBe('0px')
    // Kontrollerna döljs medan panelen är öppen (omgång 2).
    expect(screen.queryByTestId('p2-bottom')).toBeNull()
    const rows = within(panel).getAllByTestId('p2-row')
    expect(rows[0]).toHaveAttribute('aria-current', 'true')
    expect(rows[0]).toHaveTextContent('ESPN')
    expect(rows[0]).not.toHaveTextContent('FHD')
    click(rows[1])
    expect(props.onSwitchChannel).toHaveBeenCalledWith(other)
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    click(document.querySelector('[data-p2-tool="channels"]')!)
    click(screen.getByTestId('p2-stage'))
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    expect(screen.getByTestId('p2-bottom')).toBeTruthy()
  })
  it('hover markerar bara raden: bara kanalen som spelas är utfälld, och inget flyttar sig under pekaren', () => {
    draw()
    click(document.querySelector('[data-p2-tool="channels"]')!)
    const rows = within(screen.getByTestId('p2-panel')).getAllByTestId('p2-row')
    const before = rows.map((r) => r.querySelector('[data-p2-expanded]') !== null)
    fireEvent.pointerEnter(rows[1])
    expect(rows.map((r) => r.querySelector('[data-p2-expanded]') !== null)).toEqual(before)
    expect(rows[1].querySelector('[data-p2-expanded]')).toBeNull()
    expect(rows[1].style.outline).not.toContain('solid')
  })
  it('kanallistan har kategorifiltret till vänster om flikarna, och inget kanalantal som tar plats', () => {
    const news = { ...other, group: 'News' }
    const { tv: props } = draw({ tv: tv({ neighbours: [espn, news] }) })
    click(document.querySelector('[data-p2-tool="channels"]')!)
    const panel = screen.getByTestId('p2-panel')
    expect(panel.querySelector('[data-p2-count]')).toBeNull()
    expect(within(panel).getAllByTestId('p2-row')).toHaveLength(2)
    click(within(panel).getByTestId('p2-panel-filter'))
    const options = [...within(panel).getByTestId('p2-panel-filter-menu').querySelectorAll('[role="option"]')]
    expect(options.map((o) => o.textContent)).toEqual(['All', 'Sport', 'News'])
    click(options[2])
    expect(within(screen.getByTestId('p2-panel')).queryByTestId('p2-panel-filter-menu')).toBeNull()
    expect(within(screen.getByTestId('p2-panel')).getByTestId('p2-panel-filter')).toHaveTextContent('News')
    const rows = within(screen.getByTestId('p2-panel')).getAllByTestId('p2-row')
    expect(rows).toHaveLength(1)
    click(rows[0])
    expect(props.onSwitchChannel).toHaveBeenCalledWith(news)
  })
  it('hoppknapparna göms medan panelen är öppen', () => {
    draw({ controls: controls({ timeshift: timeshift() }) })
    click(document.querySelector('[data-p2-tool="channels"]')!)
    expect(screen.queryByLabelText('Back 30 seconds')).toBeNull()
  })
  it('guiden är rutnätet: öppnar på det som sänds nu, klick på en annan kanal byter dit, klick på ett kommande program sätter påminnelse', async () => {
    const { tv: props } = draw()
    click(document.querySelector('[data-p2-tool="guide"]')!)
    await settle()
    const sheet = screen.getByTestId('p2-guide')
    expect(within(sheet).getByTestId('p2-guide-title')).toHaveTextContent('Coventry – Chelsea')
    expect(within(sheet).getByTestId('p2-guide-action')).toHaveTextContent('Watching now')
    const cells = within(sheet).getAllByTestId('p2-guide-cell')
    // Hover visar programmet i huvudet; klick gör det knappen säger.
    const upcoming = cells.find((c) => !c.getAttribute('data-p2-live') && c.textContent !== '' && c.closest('[aria-current="true"]'))!
    fireEvent.pointerEnter(upcoming)
    expect(within(sheet).getByTestId('p2-guide-action')).toHaveTextContent('Remind me')
    click(upcoming)
    expect(isReminded(espn, programmes[1])).toBe(true)
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
    const news = within(screen.getByTestId('p2-guide')).getAllByTestId('p2-guide-cell').find((c) => c.textContent?.includes('News'))!
    click(news)
    expect(props.onSwitchChannel).toHaveBeenCalledWith(other)
    expect(screen.queryByTestId('p2-guide')).toBeNull()
  })
  it('ljud och undertexter: spår väljs, synken stegar 50 ms, panelen säger att valet sparas', () => {
    const track = (id: number, lang: string) => ({ id, lang, title: null, channels: 2, codec: 'aac', selected: false })
    const av: LiveAv = { available: true, audio: [track(1, 'sv'), track(2, 'en')], subs: [track(3, 'sv')], selectedAudio: 1, selectedSub: null, delayMs: 100, hasChannelChoice: false, chooseAudio: vi.fn(), chooseSub: vi.fn(), setDelay: vi.fn(), applyToAll: vi.fn() }
    draw({ controls: controls({ av }) })
    click(document.querySelector('[data-p2-tool="av"]')!)
    const panel = screen.getByTestId('p2-panel')
    const options = within(panel).getAllByTestId('p2-av-option')
    expect(options[0]).toHaveAttribute('aria-pressed', 'true')
    click(options[1])
    expect(av.chooseAudio).toHaveBeenCalledWith(2)
    click(within(panel).getByLabelText('Audio later'))
    expect(av.setDelay).toHaveBeenLastCalledWith(150)
    click(within(panel).getByLabelText('Audio earlier'))
    expect(av.setDelay).toHaveBeenLastCalledWith(50)
    expect(panel).toHaveTextContent('Your choices are saved for this channel.')
  })
  it('Escape stänger först panelen, sedan spelaren', () => {
    const { onClose } = draw()
    click(document.querySelector('[data-p2-tool="channels"]')!)
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(screen.queryByTestId('p2-panel')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(onClose).toHaveBeenCalledTimes(1)
  })
  it('kanal utan tablå: kanalnamnet är rubriken', () => {
    draw({ channel: channels[2] as typeof espn, tv: tv({ channelNumber: 3, quality: null }) })
    expect(screen.getByTestId('p2-title')).toHaveTextContent('C')
    expect(document.querySelector('[data-p2="desktop"]')).not.toHaveTextContent('No programme information')
  })
})

describe('desktop: kontrollerna göms av sig själva', () => {
  beforeEach(() => { vi.useRealTimers(); vi.useFakeTimers(); vi.setSystemTime(now) })
  it('efter inställd tid, och musen visar dem igen; en öppen panel håller dem kvar', () => {
    draw()
    act(() => { vi.advanceTimersByTime(4100) })
    expect(screen.queryByTestId('p2-bar')).toBeNull()
    act(() => { fireEvent.pointerMove(window) })
    expect(screen.getByTestId('p2-bar')).toBeTruthy()
    click(document.querySelector('[data-p2-tool="channels"]')!)
    act(() => { vi.advanceTimersByTime(10_000) })
    expect(screen.getByTestId('p2-panel')).toBeTruthy()
  })
})
