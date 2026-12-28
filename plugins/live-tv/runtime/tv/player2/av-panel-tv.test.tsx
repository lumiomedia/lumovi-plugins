import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../../src/__test-stubs__/live-tv-index'
import type { LiveAv } from '../../use-live-av'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { AvPanelTv, avRows } from './av-panel-tv'
import { TvPlayerChromeTv } from './chrome-tv'
import { P2 } from './tokens'

const track = (id: number, lang: string) => ({ id, lang, title: null, channels: 2, codec: 'aac', selected: false })
function av(over: Partial<LiveAv> = {}): LiveAv {
  return { available: true, audio: [track(1, 'sv'), track(2, 'en')], subs: [track(3, 'sv')], selectedAudio: 1, selectedSub: null, delayMs: 0, hasChannelChoice: true, chooseAudio: vi.fn(), chooseSub: vi.fn(), setDelay: vi.fn(), applyToAll: vi.fn(), ...over }
}
const tt = (key: string, vars?: Record<string, string | number>) => `${key}${vars ? JSON.stringify(vars) : ''}`

beforeEach(() => { __resetForTests(); seedLiveTvIndex(); __setTvModeForTests(true) })
afterEach(() => { cleanup(); __setTvModeForTests(false) })

describe('avRows', () => {
  it('rader i ordning: ljudspår, undertexter (Off först), synk, använd för alla', () => {
    expect(avRows(av(), 'en-GB', tt).map((r) => r.kind)).toEqual(['audio', 'audio', 'sub', 'sub', 'sync', 'applyAll'])
    expect(avRows(av(), 'en-GB', tt).map((r) => r.on)).toEqual([true, false, true, false, false, false])
  })
  it('ett enda ljudspår och inga undertexter ger inga rader för dem', () => {
    expect(avRows(av({ audio: [track(1, 'sv')], subs: [], hasChannelChoice: false }), 'en-GB', tt).map((r) => r.kind)).toEqual(['sync'])
  })
})

describe('AvPanelTv', () => {
  it('valt spår har korallton med bock, fokus korallram', () => {
    render(<AvPanelTv av={av()} row={1} locale="en-GB" />)
    const rows = screen.getAllByTestId('p2-av-row')
    // Accentfärgerna är appens variabel och går inte att läsa ur stilen i testmiljön: valt och fokus läses ur attributen.
    expect(rows[0]).toHaveAttribute('aria-pressed', 'true')
    expect(rows[0].querySelector('[data-p2-check]')).not.toBeNull()
    expect(rows[1].style.background).toBe(P2.focusCard)
    expect(rows[1]).toHaveAttribute('data-p2-focused', '1')
    expect(rows[0]).not.toHaveAttribute('data-p2-focused')
  })
  it('synkraden visar värdet med pilar; säger att valet sparas för kanalen', () => {
    render(<AvPanelTv av={av({ delayMs: 150 })} row={4} locale="en-GB" />)
    const sync = screen.getAllByTestId('p2-av-row')[4]
    expect(sync).toHaveTextContent('+150 ms')
    expect(sync.querySelector('[data-p2-arrows]')).not.toBeNull()
    expect(screen.getByTestId('p2-av')).toHaveTextContent('Your choices are saved for this channel.')
  })
  it('laddar: Looking for tracks; inga spår skrivs ut i stället för en tom grupp', () => {
    render(<AvPanelTv av={av({ audio: [], subs: [] })} row={0} locale="en-GB" />)
    expect(screen.getByTestId('p2-av')).toHaveTextContent('Looking for tracks…')
    cleanup()
    render(<AvPanelTv av={av({ audio: [track(1, 'sv')], subs: [] })} row={0} locale="en-GB" />)
    expect(screen.getByTestId('p2-av').textContent).toMatch(/No subtitles|no subtitles/i)
  })
})

describe('ljudpanelen via fjärren', () => {
  const now = Date.now()
  const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
  const channels = [ch('A'), ch('B')]
  const tv: LiveTvPlayerTvProps = { channelNumber: 1, quality: null, favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor: () => ({ now: null, next: null, later: null }), nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn() }
  const press = (key: string) => { act(() => { fireEvent.keyDown(window, { key }) }); act(() => { fireEvent.keyUp(window, { key }) }) }
  const controls = (a: LiveAv): LiveTvPlayerControls => ({ muted: false, volume: 1, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), av: a })
  /** pause, mute, av: två steg höger (omgång 2: ljud och text står först i högergruppen). */
  const open = () => { press('Enter'); press('ArrowRight'); press('ArrowRight'); press('Enter') }

  it('OK på ett spår väljer det och panelen står kvar', () => {
    const a = av()
    render(<TvPlayerChromeTv channel={channels[0]} tv={tv} controls={controls(a)} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    open()
    press('ArrowDown'); press('Enter')
    expect(a.chooseAudio).toHaveBeenCalledWith(2)
    press('ArrowDown'); press('Enter')
    expect(a.chooseSub).toHaveBeenCalledWith(null)
    expect(screen.getByTestId('p2-av')).toBeTruthy()
  })
  it('vänster/höger på synkraden ändrar 50 ms, OK nollställer', () => {
    const a = av({ delayMs: 100 })
    render(<TvPlayerChromeTv channel={channels[0]} tv={tv} controls={controls(a)} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    open()
    for (let i = 0; i < 4; i += 1) press('ArrowDown')
    press('ArrowRight')
    expect(a.setDelay).toHaveBeenLastCalledWith(150)
    press('ArrowLeft')
    expect(a.setDelay).toHaveBeenLastCalledWith(50)
    press('Enter')
    expect(a.setDelay).toHaveBeenLastCalledWith(0)
  })
  it('Back går tillbaka till kontrollerna', () => {
    render(<TvPlayerChromeTv channel={channels[0]} tv={tv} controls={controls(av())} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    open()
    press('Escape')
    expect(screen.queryByTestId('p2-av')).toBeNull()
    expect(document.querySelector('[data-p2-focused="1"]')?.getAttribute('data-p2-control')).toBe('av')
  })
})
