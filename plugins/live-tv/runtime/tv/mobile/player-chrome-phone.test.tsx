import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { channelKey } from '../../live-tv-data'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from '../tv-player-types'
import { TvPlayerChromePhone, phoneBarHeight } from './player-chrome-phone'

const now = Date.now()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('A'), ch('B'), ch('C')]
const nowFor = (c: { name: string }) => (c.name === 'B'
  ? { now: { title: 'GameDay — a very long programme title that needs two lines', start: now - 60_000, stop: now + 60_000 }, next: { title: 'Football', start: now + 60_000, stop: now + 120_000 }, later: null }
  : { now: null, next: null, later: null })

function tv(overrides: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: 'HD', favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: true, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...overrides }
}
function controls(overrides: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 0.5, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...overrides }
}
function mount(props: { tv?: LiveTvPlayerTvProps; controls?: LiveTvPlayerControls; landscape?: boolean; onClose?: () => void; onTogglePause?: () => void } = {}) {
  return render(
    <TvPlayerChromePhone
      channel={channels[1]}
      tv={props.tv ?? tv()}
      controls={props.controls ?? controls()}
      paused={false}
      onTogglePause={props.onTogglePause ?? vi.fn()}
      onClose={props.onClose ?? vi.fn()}
      landscape={props.landscape ?? false}
    />,
  )
}

afterEach(() => { cleanup(); vi.useRealTimers() })

describe('TvPlayerChromePhone · porträtt', () => {
  it('ritar överlägget, infokolumnen och zap-listan under videon', () => {
    mount()
    expect(screen.getByTestId('phone-overlay')).toBeInTheDocument()
    expect(screen.queryByTestId('phone-landscape')).toBeNull()
    expect(screen.getByTestId('phone-info')).toBeInTheDocument()
    expect(screen.getAllByTestId('mobile-channel-row')).toHaveLength(3)
    expect(screen.getByLabelText('Channel details')).toBeInTheDocument()
    expect(screen.getByLabelText('Audio & subs')).toBeInTheDocument()
    expect(screen.getByText('Channels')).toBeInTheDocument()
    expect(screen.getByText('2 · B')).toBeInTheDocument()
  })
  it('utan programinformation ingen titelrad — kanalnamnet står redan i kanalraden (Jerry 2026-12-01)', () => {
    render(
      <TvPlayerChromePhone channel={channels[0]} tv={tv()} controls={controls()} paused={false} onTogglePause={vi.fn()} onClose={vi.fn()} landscape={false} />,
    )
    expect(screen.queryByTestId('phone-title')).toBeNull()
    expect(screen.getByText('2 · A')).toBeInTheDocument()
  })
  it('infokolumnens rader krymper aldrig (titeln trycktes förut ihop till 0 px under en lång zap-lista)', () => {
    mount()
    const info = screen.getByTestId('phone-info')
    expect(info.style.gap).toBe('10px')
    for (const child of Array.from(info.children) as HTMLElement[]) expect(child.style.flexShrink, child.textContent ?? '').toBe('0')
  })
  it('titeln får två rader (clamp2), inte ellips', () => {
    mount()
    const title = screen.getByTestId('phone-title')
    expect(title.style.WebkitLineClamp).toBe('2')
    expect(title).toHaveTextContent('GameDay')
  })
  it('zap-rad byter kanal och favoriter ligger först', () => {
    const t = tv({ pinnedKeys: [channelKey(channels[2])] })
    mount({ tv: t })
    const rows = screen.getAllByTestId('mobile-channel-row')
    expect(rows[0]).toHaveTextContent('C')
    fireEvent.click(rows[2])
    expect(t.onSwitchChannel).toHaveBeenCalledWith(channels[1])
  })
  // Designen 2026-12-01 (Jerry, förhandsvisad på telefon): kanalraden ovanför
  // videon, tre jämnbreda knappar under den, kvaliteten som etikett.
  it('kanalraden står ovanför videon: logga, nr · namn, kvalitetsetikett och hjärta', () => {
    const t = tv()
    mount({ tv: t })
    const bar = screen.getByTestId('phone-channel-bar')
    expect(bar).toHaveTextContent('2 · B')
    expect(bar).toHaveTextContent('HD')
    expect(bar.style.order).toBe('-1')
    expect(screen.getByTestId('phone-info')).not.toContainElement(bar)
    fireEvent.click(within(bar).getByLabelText('Add to favourites'))
    expect(t.onToggleFavourite).toHaveBeenCalled()
  })
  it('raden håller avstånd till statusfält och kamera, och överlägget börjar under den', () => {
    // happy-dom tappar calc()/env() ur inline-stilar — höjden prövas på funktionen.
    expect(phoneBarHeight(false)).toBe('calc(60px + max(0px, var(--android-inset-top, 0px), env(safe-area-inset-top, 0px)))')
    expect(phoneBarHeight(true)).toContain('76px')
    mount()
    expect(screen.getByTestId('phone-stage-tap').style.top).toBe(screen.getByTestId('phone-channel-bar').style.height)
  })
  it('knappraden: Ljud, Guide och Info fyller raden; Info och Guide ropar skalet', () => {
    const t = tv({ quality: null })
    mount({ tv: t })
    const actions = screen.getByTestId('phone-actions')
    expect(actions.style.gridTemplateColumns).toBe('repeat(3, 1fr)')
    expect(actions).toHaveTextContent('Audio')
    fireEvent.click(within(actions).getByLabelText('Channel details'))
    expect(t.onOpenChannelDetails).toHaveBeenCalled()
    fireEvent.click(within(actions).getByLabelText('Guide (now / next)'))
    expect(t.onOpenGuide).toHaveBeenCalled()
    // Kvaliteten var aldrig en knapp — nu en etikett i kanalraden.
    expect(within(screen.getByTestId('phone-channel-bar')).getByText('Auto')).toBeInTheDocument()
  })
  it('Audio & subs öppnar ett ark med bildförhållande och ljud av; Escape stänger arket, inte spelaren', () => {
    const c = controls()
    const onClose = vi.fn()
    mount({ controls: c, onClose })
    fireEvent.click(screen.getByLabelText('Audio & subs'))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Aspect ratio: Auto')
    expect(dialog).toHaveTextContent('Mute')
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(onClose).not.toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Audio & subs'))
    fireEvent.click(screen.getByText('Mute'))
    expect(c.onToggleMute).toHaveBeenCalled()
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(onClose).toHaveBeenCalled()
  })
  it('överläggets knappar: Back, ljud av, helskärm, hjärta', () => {
    const c = controls()
    const t = tv()
    const onClose = vi.fn()
    mount({ controls: c, tv: t, onClose })
    fireEvent.click(screen.getByLabelText('Back'))
    expect(onClose).toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Mute'))
    expect(c.onToggleMute).toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Fullscreen'))
    expect(c.onToggleFullscreen).toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('Add to favourites'))
    expect(t.onToggleFavourite).toHaveBeenCalled()
  })
  it('överlägget döljs efter bannerHideMs och kommer tillbaka på tryck i videon', () => {
    vi.useFakeTimers()
    mount({ tv: tv({ bannerHideMs: 4000 }) })
    const overlay = screen.getByTestId('phone-overlay')
    expect(overlay.style.opacity).toBe('1')
    act(() => { vi.advanceTimersByTime(4100) })
    expect(overlay.style.opacity).toBe('0')
    fireEvent.pointerDown(screen.getByTestId('phone-stage-tap'))
    expect(overlay.style.opacity).toBe('1')
  })
  it('ingen mini-guide, ingen klocka', () => {
    mount()
    expect(screen.queryByTestId('mini-card')).toBeNull()
    expect(screen.queryByTestId('banner')).toBeNull()
  })
})

describe('TvPlayerChromePhone · liggande', () => {
  it('bannern: infoblock flex 1/minWidth 0, kontroller 0 0 auto, förloppet på egen rad under', () => {
    mount({ landscape: true })
    const root = screen.getByTestId('phone-landscape')
    expect(root).toBeInTheDocument()
    expect(screen.queryByTestId('phone-overlay')).toBeNull()
    expect(screen.queryByTestId('phone-info')).toBeNull()
    const info = screen.getByTestId('phone-landscape-info')
    expect(info.style.flex).toBe('1 1 0%')
    expect(info.style.minWidth).toBe('0px')
    const ctl = screen.getByTestId('phone-landscape-controls')
    expect(ctl.style.flex).toBe('0 0 auto')
    const row = info.parentElement as HTMLElement
    expect(row).toBe(ctl.parentElement)
    const progress = screen.getByTestId('phone-landscape-progress')
    expect(row.nextElementSibling).toBe(progress)
  })
  it('··· har sömntimern, som stegar läget (2026-12-13)', () => {
    const onCycle = vi.fn()
    mount({ landscape: true, controls: controls({ sleep: { mode: 60, remainingMin: 41, onCycle } }) })
    fireEvent.click(screen.getByLabelText('More'))
    fireEvent.click(screen.getByText('Sleep timer: 41 min'))
    expect(onCycle).toHaveBeenCalled()
  })

  it('kontrollerna: Auto-pill visar kvalitet, Guide öppnar guiden, ··· öppnar ark utan Guide-post', () => {
    const t = tv({ quality: 'HD' })
    mount({ landscape: true, tv: t })
    expect(screen.getByText('HD')).toBeInTheDocument()
    fireEvent.click(screen.getByText('Guide (now / next)'))
    expect(t.onOpenGuide).toHaveBeenCalled()
    fireEvent.click(screen.getByLabelText('More'))
    const dialog = screen.getByRole('dialog')
    expect(dialog).toHaveTextContent('Multiview')
    expect(dialog).toHaveTextContent('Channel details')
    expect(dialog).toHaveTextContent('Add to favourites')
    expect(dialog).not.toHaveTextContent('Guide (now / next)')
    fireEvent.click(screen.getByText('Multiview'))
    expect(t.onOpenMultiview).toHaveBeenCalled()
  })
  it('toppraden: Back stänger, nr · namn och LIVE + kvalitet', () => {
    const onClose = vi.fn()
    mount({ landscape: true, onClose })
    expect(screen.getByText('2 · B')).toBeInTheDocument()
    expect(screen.getByText('LIVE')).toBeInTheDocument()
    fireEvent.click(screen.getByLabelText('Back'))
    expect(onClose).toHaveBeenCalled()
  })
})

describe('TvPlayerChromePhone · timeshift (Android-bufferten)', () => {
  it('utan timeshift i kontrollerna: ingen rad', () => {
    mount()
    expect(screen.queryByTestId('phone-timeshift')).toBeNull()
  })
  it('bakom sändningen: etikett, −30/+30 och Gå live som anropar kontrollerna', () => {
    const onGoLive = vi.fn()
    const onJump = vi.fn()
    mount({ controls: controls({ timeshift: { range: { start: 0, end: 600 }, timePos: 300, onSeek: vi.fn(), onJump, onGoLive } }) })
    const row = screen.getByTestId('phone-timeshift')
    expect(row).toHaveTextContent('−5:00')
    fireEvent.click(screen.getByLabelText('Back 30 s'))
    expect(onJump).toHaveBeenCalledWith(-30)
    fireEvent.click(screen.getByLabelText('Forward 30 s'))
    expect(onJump).toHaveBeenCalledWith(30)
    fireEvent.click(screen.getByText('Go live'))
    expect(onGoLive).toHaveBeenCalledTimes(1)
  })
  it('vid livekanten (inom HLS-slacken): LIVE och ingen Gå live', () => {
    mount({ controls: controls({ timeshift: { range: { start: 0, end: 600 }, timePos: 595, onSeek: vi.fn(), onJump: vi.fn(), onGoLive: vi.fn() } }) })
    const row = screen.getByTestId('phone-timeshift')
    expect(row).toHaveTextContent('LIVE')
    expect(screen.queryByText('Go live')).toBeNull()
  })
  it('liggande: samma rad', () => {
    mount({ landscape: true, controls: controls({ timeshift: { range: { start: 0, end: 600 }, timePos: 300, onSeek: vi.fn(), onJump: vi.fn(), onGoLive: vi.fn() } }) })
    expect(screen.getByTestId('phone-timeshift')).toHaveTextContent('−5:00')
  })
  it('synläget: runda knappar minst 56 px, större titel', () => {
    document.documentElement.dataset.largeText = '1'
    document.documentElement.style.setProperty('--lt-text', '1.6')
    try {
      mount()
      for (const el of screen.getAllByLabelText(/Back|Favourite|More/i)) expect(parseFloat(el.style.width)).toBeGreaterThanOrEqual(56)
      expect(parseFloat(screen.getByTestId('phone-title').style.fontSize)).toBeGreaterThan(22)
    } finally {
      delete document.documentElement.dataset.largeText
      document.documentElement.style.removeProperty('--lt-text')
    }
  })
})
