import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { flushLiveTvIndex, seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, type LiveTvList } from '../../live-tv-data'
import { isReminded } from '../../reminders'
import type { EpgCacheEntry } from '../../epg/types'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { TvPlayerChromeTv } from './chrome-tv'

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

describe('tablån via fjärren', () => {
  it('Guide-knappen öppnar tablån för kanalen som spelas, pågående program först', async () => {
    render(<TvPlayerChromeTv channel={espn} tv={tv()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    await openGuide()
    const rows = screen.getAllByTestId('p2-guide-row')
    expect(rows.map((r) => r.getAttribute('aria-current'))).toEqual(['true', null])
    expect(rows[0]).toHaveTextContent('GameDay')
  })
  it('att bläddra till en annan kanals tablå byter inte det som spelas; Watch channel gör det', async () => {
    const props = tv()
    render(<TvPlayerChromeTv channel={espn} tv={props} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    await openGuide()
    press('ArrowRight')
    await flushLiveTvIndex()
    await act(async () => {})
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
    const rows = screen.getAllByTestId('p2-guide-row')
    expect(rows[0]).toHaveTextContent('News')
    expect(rows[0]).toHaveTextContent('Watch channel')
    press('Enter')
    expect(props.onSwitchChannel).toHaveBeenCalledWith(other)
    expect(screen.queryByTestId('p2-guide')).toBeNull()
  })
  it('OK på ett kommande program sätter påminnelse och raden säger det', async () => {
    render(<TvPlayerChromeTv channel={espn} tv={tv()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    await openGuide()
    press('ArrowDown'); press('Enter')
    expect(isReminded(espn, { start: now + H / 2 })).toBe(true)
    expect(screen.getAllByTestId('p2-guide-row')[1]).toHaveTextContent('Reminder set')
    expect(screen.getByTestId('p2-guide')).toBeTruthy()
  })
  it('OK på det pågående programmet på kanalen som redan spelas stänger bara tablån', async () => {
    const props = tv()
    render(<TvPlayerChromeTv channel={espn} tv={props} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    await openGuide()
    press('Enter')
    expect(props.onSwitchChannel).not.toHaveBeenCalled()
    expect(screen.queryByTestId('p2-guide')).toBeNull()
  })
  it('kanal utan tablå säger det, och Back går till kontrollerna', async () => {
    render(<TvPlayerChromeTv channel={channels[2]} tv={tv()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    await openGuide()
    expect(screen.getByTestId('p2-guide')).toHaveTextContent('No programme information for this channel')
    press('Escape')
    expect(screen.queryByTestId('p2-guide')).toBeNull()
    expect(screen.getByTestId('p2-controls')).toBeTruthy()
  })
})
