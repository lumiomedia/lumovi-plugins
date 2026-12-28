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

const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const H = 3_600_000
const ch = (name: string, tvgId: string | null = null) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId })
const espn = ch('ESPN FHD SE', 'espn.tv')
const other = ch('Other', 'other.tv')
const channels = [espn, other, ch('C')]
const list: LiveTvList = { id: 'l1', name: 'Xtream', channels, createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }
const programmes = [
  { title: 'Premier League : Coventry - Chelsea', start: now - H / 2, stop: now + H / 2 },
  { title: 'Football', start: now + H / 2, stop: now + 1.5 * H },
]
const cache: EpgCacheEntry = { index: { 'espn.tv': programmes, 'other.tv': [{ title: 'News', start: now - H / 2, stop: now + H / 2 }] }, fetchedAt: now, sources: [] }
const nowFor = (c: { name: string }) => (c.name.startsWith('ESPN') ? { now: programmes[0], next: programmes[1], later: null } : { now: null, next: null, later: null })
function tv(over: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 6, quality: 'FHD', favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: true, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...over }
}
const timeshift = (timePos = 600) => ({ range: { start: 0, end: 600 }, timePos, onSeek: vi.fn(), onJump: vi.fn(), onGoLive: vi.fn(), slackS: 3 })
function controls(over: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 0.5, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...over }
}
function draw(over: { channel?: typeof espn; tv?: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; paused?: boolean } = {}) {
  const props = { tv: over.tv ?? tv(), controls: over.controls ?? controls(), onTogglePause: vi.fn(), onClose: vi.fn() }
  render(<TvPlayerChrome channel={over.channel ?? espn} tv={props.tv} controls={props.controls} paused={over.paused ?? false} onTogglePause={props.onTogglePause} onClose={props.onClose} />)
  return props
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

describe('nya spelaren på telefon, stående', () => {
  it('ritas på telefonen; bilden överst med kontrollerna i, resten under', () => {
    draw()
    expect(document.querySelector('[data-p2="phone"]')).not.toBeNull()
    expect(screen.queryByTestId('phone-channel-bar')).toBeNull()
    expect(screen.getByTestId('p2-channel')).toHaveTextContent('6 · ESPN')
    expect(screen.getByTestId('p2-title')).toHaveTextContent('Coventry – Chelsea')
    expect(screen.getByTestId('p2-meta')).toHaveTextContent('Premier League · 30 min left')
  })
  it('i bilden: stäng, helskärm, paus, LIVE och programmets tider', () => {
    const { controls: c, onClose, onTogglePause } = draw()
    const stage = screen.getByTestId('p2-stage')
    click(within(stage).getByLabelText('Close'))
    expect(onClose).toHaveBeenCalledTimes(1)
    click(within(stage).getByLabelText('Fullscreen'))
    expect(c.onToggleFullscreen).toHaveBeenCalledTimes(1)
    click(within(stage).getByLabelText('Pause'))
    expect(onTogglePause).toHaveBeenCalledTimes(1)
    expect(within(stage).getByTestId('p2-live')).toHaveTextContent('LIVE')
  })
  it('efter live: Go live i bilden, och hopp 30 s runt paus', () => {
    const ts = timeshift(500)
    draw({ controls: controls({ timeshift: ts }) })
    expect(screen.getByTestId('p2-live')).toHaveTextContent('Go live −1:40')
    click(screen.getByLabelText('Back 30 seconds'))
    expect(ts.onSeek).toHaveBeenCalledWith(470)
    click(screen.getByTestId('p2-live'))
    expect(ts.onGoLive).toHaveBeenCalledTimes(1)
  })
  it('fem knappar under bilden: de som finns för kanalen, med text', () => {
    const av = { available: true, audio: [], subs: [], selectedAudio: null, selectedSub: null, delayMs: 0, hasChannelChoice: false, chooseAudio: vi.fn(), chooseSub: vi.fn(), setDelay: vi.fn(), applyToAll: vi.fn() } satisfies LiveAv
    const c = controls({ av, sleep: { mode: 'off', remainingMin: null, onCycle: vi.fn() } })
    draw({ controls: c })
    const tools = [...screen.getByTestId('p2-tools').querySelectorAll('[data-p2-tool]')].map((el) => el.getAttribute('data-p2-tool'))
    expect(tools).toEqual(['av', 'record', 'sleep', 'picture', 'more'])
    click(document.querySelector('[data-p2-tool="picture"]')!)
    expect(c.onCycleAspect).toHaveBeenCalledTimes(1)
    click(document.querySelector('[data-p2-tool="sleep"]')!)
    expect(c.sleep!.onCycle).toHaveBeenCalledTimes(1)
  })
  it('Next visas på Channels med påminnelse, och kanallistan byter kanal', () => {
    const props = draw()
    expect(screen.getByTestId('p2-next')).toHaveTextContent('Football')
    click(within(screen.getByTestId('p2-next')).getByLabelText('Remind me'))
    expect(isReminded(espn, programmes[1])).toBe(true)
    const rows = screen.getAllByTestId('p2-row')
    expect(rows[0]).toHaveAttribute('aria-current', 'true')
    click(rows[1])
    expect(props.tv.onSwitchChannel).toHaveBeenCalledWith(other)
  })
  it('fliken Guide öppnar tidslinjen under bilden; ett tryck väljer bara, knappen i kortet byter kanal', async () => {
    const props = draw()
    click(screen.getByRole('tab', { name: 'Guide' }))
    await settle()
    expect(screen.queryByTestId('p2-tools')).toBeNull()
    expect(screen.getByTestId('p2-stage')).toBeTruthy()
    const sheet = screen.getByTestId('p2-guide')
    // Öppnar med programmet som sänds nu på kanalen som spelas valt.
    expect(within(sheet).getByTestId('p2-guide-title')).toHaveTextContent('Coventry – Chelsea')
    expect(within(sheet).getByTestId('p2-guide-action')).toHaveTextContent('Watching now')
    const news = within(sheet).getAllByTestId('p2-guide-cell').find((c) => c.textContent?.includes('News'))!
    click(news)
    // Två tryck för att byta kanal: det första väljer.
    expect(props.tv.onSwitchChannel).not.toHaveBeenCalled()
    expect(within(screen.getByTestId('p2-guide')).getByTestId('p2-guide-title')).toHaveTextContent('News')
    click(within(screen.getByTestId('p2-guide')).getByTestId('p2-guide-action'))
    expect(props.tv.onSwitchChannel).toHaveBeenCalledWith(other)
    expect(screen.queryByTestId('p2-guide')).toBeNull()
  })
  it('guiden: ett kommande program får påminnelse via knappen, och stängknappen går tillbaka', async () => {
    draw()
    click(screen.getByRole('tab', { name: 'Guide' }))
    await settle()
    const sheet = screen.getByTestId('p2-guide')
    click(within(sheet).getAllByTestId('p2-guide-cell').find((c) => c.textContent?.includes('Football'))!)
    expect(within(sheet).getByTestId('p2-guide-action')).toHaveTextContent('Remind me')
    click(within(sheet).getByTestId('p2-guide-action'))
    expect(isReminded(espn, programmes[1])).toBe(true)
    expect(within(screen.getByTestId('p2-guide')).getByTestId('p2-guide-action')).toHaveTextContent('Reminder set')
    click(within(screen.getByTestId('p2-guide')).getByLabelText('Close panel'))
    expect(screen.getByTestId('p2-tools')).toBeTruthy()
  })
  it('guidens kategorier följer telefonens inställning: dropdown som förval, med alla grupper', async () => {
    const news = { ...other, group: 'News' }
    draw({ tv: tv({ neighbours: [espn, news, channels[2]] }) })
    click(screen.getByRole('tab', { name: 'Guide' }))
    await settle()
    const button = screen.getByTestId('p2-guide-category-button')
    expect(button).toHaveTextContent('All')
    expect(screen.queryByTestId('p2-guide-category-menu')).toBeNull()
    click(button)
    const options = within(screen.getByTestId('p2-guide-category-menu')).getAllByRole('option')
    expect(options.map((o) => o.textContent)).toEqual(['All', 'Sport', 'News'])
    click(options[2])
    await settle()
    expect(screen.queryByTestId('p2-guide-category-menu')).toBeNull()
    expect(screen.getByTestId('p2-guide-category-button')).toHaveTextContent('News')
    expect(within(screen.getByTestId('p2-guide')).getAllByTestId('p2-guide-row')).toHaveLength(1)
  })
  it('guiden öppnar på kanalen som spelas, inte överst i listan', async () => {
    const many = Array.from({ length: 40 }, (_, i) => ch(`Kanal ${i}`))
    draw({ channel: espn, tv: tv({ neighbours: [...many, espn, other] }) })
    click(screen.getByRole('tab', { name: 'Guide' }))
    await settle()
    const rows = within(screen.getByTestId('p2-guide')).getAllByTestId('p2-guide-row')
    expect(rows.some((r) => r.getAttribute('aria-current') === 'true')).toBe(true)
    expect(rows.some((r) => r.getAttribute('data-p2-row') === '0')).toBe(false)
    // Tablån hämtas för raderna runt kanalen: kortet har programmets titel, inte bara kanalnamnet.
    expect(screen.getByTestId('p2-guide-title')).toHaveTextContent('Coventry – Chelsea')
  })
  it('guidens kort är lågt: beskrivningen visas först när man trycker på texten', async () => {
    const described = [{ ...programmes[0], description: 'Omgång 17. Från Coventry.' }, programmes[1]]
    seedLiveTvIndex({ cache: { index: { 'espn.tv': described }, fetchedAt: now, sources: [] } })
    draw()
    click(screen.getByRole('tab', { name: 'Guide' }))
    await settle()
    const card = screen.getByTestId('p2-guide-detail')
    expect(card).not.toHaveTextContent('Omgång 17')
    click(screen.getByTestId('p2-guide-detail-text'))
    expect(screen.getByTestId('p2-guide-detail')).toHaveTextContent('Omgång 17')
  })
  it('ljud och undertexter är ett ark nerifrån; bilden och det under står kvar', () => {
    const track = (id: number, lang: string) => ({ id, lang, title: null, channels: 2, codec: 'aac', selected: false })
    const av: LiveAv = { available: true, audio: [track(1, 'sv'), track(2, 'en')], subs: [], selectedAudio: 1, selectedSub: null, delayMs: 0, hasChannelChoice: false, chooseAudio: vi.fn(), chooseSub: vi.fn(), setDelay: vi.fn(), applyToAll: vi.fn() } as unknown as LiveAv
    draw({ controls: controls({ av }) })
    click(document.querySelector('[data-p2-tool="av"]')!)
    const panel = screen.getByTestId('p2-av')
    expect(screen.getByTestId('p2-stage')).toBeTruthy()
    expect(screen.getByTestId('p2-tools')).toBeTruthy()
    click(within(panel).getAllByTestId('p2-av-option')[1])
    expect(av.chooseAudio).toHaveBeenCalledWith(2)
    click(within(panel).getByLabelText('Audio later'))
    expect(av.setDelay).toHaveBeenLastCalledWith(50)
    // Tryck utanför arket stänger det.
    click(screen.getByTestId('p2-sheet-dim'))
    expect(screen.queryByTestId('p2-av')).toBeNull()
  })
  it('Source öppnar en lista i ett ark: vald källa har bock, ett tryck byter och stänger', () => {
    const hd = { ...espn, name: 'ESPN HD', url: 'http://x/ESPN-HD' }
    const sd = { ...espn, name: 'ESPN SD', url: 'http://x/ESPN-SD' }
    const props = draw({ tv: tv({ neighbours: [espn, hd, sd, other] }) })
    click(document.querySelector('[data-p2-tool="source"]')!)
    const rows = within(screen.getByTestId('p2-sources')).getAllByTestId('p2-source-row')
    expect(rows).toHaveLength(3)
    expect(rows[0]).toHaveAttribute('aria-pressed', 'true')
    expect(rows[1]).toHaveTextContent(/^HD ESPN$/)
    // Inget byts förrän man väljer i listan.
    expect(props.tv.onSwitchChannel).not.toHaveBeenCalled()
    click(rows[1])
    expect(props.tv.onSwitchChannel).toHaveBeenCalledWith(hd)
    expect(screen.queryByTestId('p2-sources')).toBeNull()
  })
  it('ett tryck i bilden döljer och visar kontrollerna i den; det under står kvar', () => {
    draw()
    const stage = screen.getByTestId('p2-stage')
    act(() => { fireEvent.pointerDown(stage) })
    expect(within(stage).queryByLabelText('Pause')).toBeNull()
    expect(screen.getByTestId('p2-title')).toBeTruthy()
    act(() => { fireEvent.pointerDown(stage) })
    expect(within(stage).getByLabelText('Pause')).toBeTruthy()
  })
  it('favorit och ljud av finns kvar i bilden', () => {
    const props = draw()
    click(screen.getByLabelText('Add to favourites'))
    expect(props.tv.onToggleFavourite).toHaveBeenCalledTimes(1)
    click(screen.getByLabelText('Mute'))
    expect(props.controls.onToggleMute).toHaveBeenCalledTimes(1)
  })
  it('kanal utan tablå: kanalnamnet är rubriken och ingen Next-rad', () => {
    draw({ channel: channels[2] as typeof espn, tv: tv({ channelNumber: 3, quality: null }) })
    expect(screen.getByTestId('p2-title')).toHaveTextContent('C')
    expect(screen.queryByTestId('p2-next')).toBeNull()
    expect(document.querySelector('[data-p2="phone"]')).not.toHaveTextContent('No programme information')
  })
  it('Bakåt stänger först det som ligger över, sedan spelaren', async () => {
    const props = draw()
    click(screen.getByRole('tab', { name: 'Guide' }))
    await settle()
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(screen.queryByTestId('p2-guide')).toBeNull()
    expect(props.onClose).not.toHaveBeenCalled()
    act(() => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(props.onClose).toHaveBeenCalledTimes(1)
  })
})
