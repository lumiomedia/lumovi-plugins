import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { flushLiveTvIndex, seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, type LiveTvList } from '../../live-tv-data'
import { isReminded } from '../../reminders'
import type { EpgCacheEntry } from '../../epg/types'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { TvPlayerChromeTv } from './chrome-tv'
import { setTvSettings } from '../tv-settings-store'

// Mitt på dagen, så att alla program ligger inom samma dygn (se tv-player-chrome.test.tsx).
const now = (() => { const noon = new Date(); noon.setHours(12, 0, 0, 0); return noon.getTime() })()
const H = 3_600_000
const ch = (name: string, tvgId: string | null = null) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId })
const espn = ch('ESPN', 'espn.tv')
const other = ch('Other', 'other.tv')
const channels = [espn, other, ch('C')]
const list: LiveTvList = { id: 'l1', name: 'Xtream', channels, createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }
const cache: EpgCacheEntry = { index: {
  'espn.tv': [
    { title: 'GameDay', start: now - H / 2, stop: now + H / 2 },
    { title: 'Football', start: now + H / 2, stop: now + 1.5 * H },
  ],
  'other.tv': [
    { title: 'News', start: now - H / 2, stop: now + H / 2 },
  ],
}, fetchedAt: now, sources: [] }

function tv(overrides: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 1, quality: null, favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor: () => ({ now: null, next: null, later: null }), nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...overrides }
}
const press = (key: string) => { act(() => { fireEvent.keyDown(window, { key }) }); act(() => { fireEvent.keyUp(window, { key }) }) }
/** OK visar kontrollerna, två steg höger står på Guide (pause, channels, guide), OK öppnar tablån. */
async function openGuide() {
  press('Enter'); press('ArrowRight'); press('ArrowRight'); press('Enter')
  await flushLiveTvIndex()
  await act(async () => {})
}

beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(true)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [])
  seedLiveTvIndex({ cache })
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(now)
})
afterEach(() => { cleanup(); __setTvModeForTests(false); vi.useRealTimers() })

describe('guiden via fjärren', () => {
  const draw = (channel = espn, props = tv()) => render(<TvPlayerChromeTv channel={channel} tv={props} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
  const focusedCell = () => document.querySelector<HTMLElement>('[data-testid="p2-guide-cell"][data-p2-focused="1"]')
  it('öppnar på kanalen som spelas, på programmet som sänds nu, med alla kanaler som rader', async () => {
    draw()
    await openGuide()
    const rows = screen.getAllByTestId('p2-guide-row')
    expect(rows.map((r) => r.getAttribute('aria-current'))).toEqual(['true', null, null])
    expect(focusedCell()).toHaveTextContent('GameDay')
    expect(screen.getByTestId('p2-guide-title')).toHaveTextContent('GameDay')
    expect(screen.getByTestId('p2-guide-action')).toHaveTextContent('Watching now')
  })
  it('ner byter kanal och behåller tiden; det byter inte det som spelas, Watch now gör det', async () => {
    const props = tv()
    draw(espn, props)
    await openGuide()
    press('ArrowDown')
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
    expect(focusedCell()).toHaveTextContent('News')
    expect(screen.getByTestId('p2-guide-action')).toHaveTextContent('Watch now')
    press('Enter')
    expect(props.onSwitchChannel).toHaveBeenCalledWith(other)
    expect(screen.queryByTestId('p2-guide')).toBeNull()
  })
  it('höger går till nästa program; OK sätter påminnelse och både knappen och rutan säger det', async () => {
    draw()
    await openGuide()
    press('ArrowRight')
    expect(focusedCell()).toHaveTextContent('Football')
    expect(screen.getByTestId('p2-guide-action')).toHaveTextContent('Remind me')
    press('Enter')
    expect(isReminded(espn, { start: now + H / 2 })).toBe(true)
    expect(screen.getByTestId('p2-guide-action')).toHaveTextContent('Reminder set')
    expect(focusedCell()).toHaveTextContent('Reminder set')
    expect(screen.getByTestId('p2-guide')).toBeTruthy()
    // Ner från ett kommande program: tiden behålls, kanalen under har inget då och fokus tar dess sista.
    press('ArrowDown')
    expect(focusedCell()).toHaveTextContent('News')
  })
  it('OK på det som sänds nu på kanalen som redan spelas stänger bara guiden', async () => {
    const props = tv()
    draw(espn, props)
    await openGuide()
    press('Enter')
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
    expect(screen.queryByTestId('p2-guide')).toBeNull()
  })
  it('kanal utan tablå går att välja och starta; Back går till kontrollerna', async () => {
    const props = tv()
    draw(espn, props)
    await openGuide()
    press('ArrowDown'); press('ArrowDown')
    expect(focusedCell()).toHaveTextContent('No programme information')
    expect(screen.getByTestId('p2-guide-action')).toHaveTextContent('Watch now')
    press('Enter')
    expect(props.onSwitchChannel).toHaveBeenCalledWith(channels[2])
    cleanup()
    draw()
    await openGuide()
    press('Escape')
    expect(screen.queryByTestId('p2-guide')).toBeNull()
    expect(screen.getByTestId('p2-controls')).toBeTruthy()
  })
  it('upp från första raden går till kategorierna; höger byter kategori och ner går till första kanalen', async () => {
    const news = { ...other, group: 'News' }
    const props = tv({ neighbours: [espn, news, channels[2]] })
    draw(espn, props)
    await openGuide()
    press('ArrowUp')
    expect(document.querySelector('[data-p2-guide-category="0"]')).toHaveAttribute('data-p2-focused', '1')
    expect(document.querySelector('[data-p2-guide-category="0"]')).toHaveTextContent('All')
    press('ArrowRight')
    await flushLiveTvIndex()
    await act(async () => {})
    expect(document.querySelector('[aria-selected="true"]')).toHaveTextContent('Sport')
    expect(screen.getAllByTestId('p2-guide-row')).toHaveLength(2)
    press('ArrowDown')
    expect(focusedCell()).toHaveTextContent('GameDay')
  })
  it('nu-klockan står på tidsaxeln och rutan som sänds nu säger tid kvar', async () => {
    draw()
    await openGuide()
    expect(screen.getByTestId('p2-guide-now')).toHaveTextContent('12:00')
    expect(focusedCell()).toHaveTextContent('30 min left')
  })
  it('fokusramen runt vald kategori får plats: raden har luft runt sig', async () => {
    draw()
    await openGuide()
    const row = document.querySelector<HTMLElement>('[role="tablist"]')!
    expect(row.style.padding).toBe('6px')
    expect(row.style.margin).toBe('-6px')
    // Höjden rymmer chippen (46) plus luften, även när appen räknar border-box.
    expect(row.style.height).toBe('58px')
    expect(row.style.boxSizing).toBe('border-box')
  })
  it('inställningen dropdown: kategorierna är en knapp med meny, och alla grupper finns med', async () => {
    setTvSettings({ playerGuideCategories: 'dropdown' })
    const news = { ...other, group: 'News' }
    draw(espn, tv({ neighbours: [espn, news, channels[2]] }))
    await openGuide()
    expect(document.querySelector('[role="tablist"]')).toBeNull()
    press('ArrowUp')
    const button = screen.getByTestId('p2-guide-category-button')
    expect(button).toHaveAttribute('data-p2-focused', '1')
    expect(button).toHaveTextContent('All')
    press('Enter')
    const options = [...screen.getByTestId('p2-guide-category-menu').querySelectorAll('[role="option"]')]
    expect(options.map((o) => o.textContent)).toEqual(['All', 'Sport', 'News'])
    press('ArrowDown'); press('ArrowDown'); press('Enter')
    await flushLiveTvIndex()
    await act(async () => {})
    expect(screen.queryByTestId('p2-guide-category-menu')).toBeNull()
    expect(screen.getByTestId('p2-guide-category-button')).toHaveTextContent('News')
    expect(screen.getAllByTestId('p2-guide-row')).toHaveLength(1)
    press('ArrowDown')
    expect(focusedCell()).toHaveTextContent('News')
  })
})