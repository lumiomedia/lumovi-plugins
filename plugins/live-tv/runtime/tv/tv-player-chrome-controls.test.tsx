import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __setTvModeForTests } from '@/lib/plugin-sdk'
// Den gamla kromen (TvPlayerChromeDesktop) testas direkt: TV och skrivbordet ritar nu player2/, och den här kromen tas bort när telefonens del är byggd.
import { TvPlayerChrome, TvPlayerChromeDesktop } from './tv-player-chrome'
import type { LiveTvPlayerControls, LiveTvPlayerTvProps } from './tv-player-types'

/**
 * P13: när det gamla skrivbordskromet raderades försvann den ENDA vägen till
 * ljud av, volym, webbläsarhelskärm och bildförhållande — funktionerna låg
 * kvar i `live-tv-player.tsx` utan någon knapp som kallade dem. Kontrollerna
 * sitter i kontrollraden (den gamla layouten, tillbaka 2026-09-17) på både
 * skrivbord och TV; bara volymreglaget utelämnas på TV.
 */

const now = Date.now()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('A'), ch('B'), ch('C')]
const nowFor = () => ({ now: null, next: null, later: null })

function tv(overrides: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: '4K', favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...overrides }
}

function controls(overrides: Partial<LiveTvPlayerControls> = {}): LiveTvPlayerControls {
  return { muted: false, volume: 0.5, fullscreen: false, aspectLabel: 'Auto', onToggleMute: vi.fn(), onVolume: vi.fn(), onToggleFullscreen: vi.fn(), onCycleAspect: vi.fn(), ...overrides }
}

afterEach(cleanup)
beforeEach(() => __setTvModeForTests(false))

describe('TvPlayerChrome: pekarkontroller', () => {
  it('sömntimern har en knapp i raden som visar minuter kvar (2026-12-13)', () => {
    const onCycle = vi.fn()
    const { rerender } = render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls({ sleep: { mode: 'off', remainingMin: null, onCycle } })} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    const button = screen.getByTestId('player-sleep')
    expect(screen.getByTestId('control-row')).toContainElement(button)
    expect(button).toHaveAttribute('aria-label', 'Sleep timer: Off')
    fireEvent.click(button)
    expect(onCycle).toHaveBeenCalled()
    rerender(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls({ sleep: { mode: 30, remainingMin: 27, onCycle } })} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(screen.getByTestId('player-sleep')).toHaveTextContent('27 min')
    expect(screen.getByTestId('player-sleep')).toHaveAttribute('aria-pressed', 'true')
    rerender(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls({ sleep: { mode: 'programme', remainingMin: 12, onCycle } })} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(screen.getByTestId('player-sleep')).toHaveAttribute('aria-label', 'Sleep timer: End of programme · 12 min')
  })

  it('Ljud & text har en egen knapp i raden, inte bara i hållmenyn (Mi Box 2026-12-12)', () => {
    const av = { available: true, audio: [{ id: 1, lang: 'eng', title: null, channels: 2, codec: 'aac', selected: true }, { id: 2, lang: 'swe', title: null, channels: 2, codec: 'aac', selected: false }], subs: [], selectedAudio: 1, selectedSub: null, delayMs: 0, hasChannelChoice: false, chooseAudio: vi.fn(), chooseSub: vi.fn(), setDelay: vi.fn(), applyToAll: vi.fn() }
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls({ av })} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    const button = screen.getByLabelText('Audio & subs')
    expect(button).toHaveAttribute('data-f')
    expect(screen.getByTestId('control-row')).toContainElement(button)
    fireEvent.click(button)
    expect(screen.getByText('Swedish')).toBeInTheDocument()
  })

  it('utan spårstöd (av saknas) finns ingen Ljud & text-knapp', () => {
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls()} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(screen.queryByLabelText('Audio & subs')).toBeNull()
  })

  it('utanför TV-läget finns ljud av, volym, fullskärm och bildförhållande', () => {
    const c = controls()
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={c} paused={false} onTogglePause={() => {}} onClose={() => {}} />)

    fireEvent.click(screen.getByLabelText('Mute'))
    expect(c.onToggleMute).toHaveBeenCalled()

    const slider = screen.getByLabelText('Volume')
    expect(slider).toHaveAttribute('role', 'slider')
    expect(slider).toHaveAttribute('aria-valuenow', '50')

    fireEvent.click(screen.getByLabelText('Fullscreen'))
    expect(c.onToggleFullscreen).toHaveBeenCalled()

    const aspect = screen.getByLabelText('Aspect ratio')
    expect(aspect).toHaveTextContent('Auto')
    fireEvent.click(aspect)
    expect(c.onCycleAspect).toHaveBeenCalled()

    // Fjärren på skrivbordet ska nå dem: varje kontroll är en station, och
    // kromet har fortfarande exakt EN data-init (spela/paus-knappen).
    for (const label of ['Mute', 'Volume', 'Fullscreen', 'Aspect ratio']) {
      expect(screen.getByLabelText(label)).toHaveAttribute('data-f')
    }
    expect(document.querySelectorAll('[data-init]')).toHaveLength(1)
    expect(screen.getByLabelText('Pause')).toHaveAttribute('data-init')
  })

  it('i TV-läge finns knapparna men inte volymreglaget', () => {
    __setTvModeForTests(true)
    const c = controls()
    // TV har den nya kromen (player2/); den gamla kromens TV-gren testas direkt tills den tas bort.
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={c} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(screen.queryByLabelText('Volume')).toBeNull()
    fireEvent.click(screen.getByLabelText('Mute'))
    expect(c.onToggleMute).toHaveBeenCalled()
    expect(screen.getByLabelText('Fullscreen')).toBeInTheDocument()
    expect(screen.getByLabelText('Aspect ratio')).toHaveTextContent('Auto')
  })

  it('kontrollradens högerdel visar spelad tid och kategori', () => {
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls({ timePos: 3725 })} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(screen.getByTestId('elapsed')).toHaveTextContent('1:02:05')
    expect(screen.getByTestId('control-row')).toHaveTextContent('Sport')
  })

  it('volymreglaget svarar på pilarna', () => {
    const c = controls({ volume: 0.5 })
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={c} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    const slider = screen.getByLabelText('Volume')
    slider.focus()
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    expect(c.onVolume).toHaveBeenLastCalledWith(0.6)
    fireEvent.keyDown(slider, { key: 'ArrowLeft' })
    expect(c.onVolume).toHaveBeenLastCalledWith(0.4)
  })

  it('speglar avstängt ljud och aktiv fullskärm i etiketterna', () => {
    render(<TvPlayerChromeDesktop channel={channels[1]} tv={tv()} controls={controls({ muted: true, fullscreen: true })} paused={false} onTogglePause={() => {}} onClose={() => {}} />)
    expect(screen.getByLabelText('Unmute')).toBeInTheDocument()
    expect(screen.getByLabelText('Exit fullscreen')).toBeInTheDocument()
  })
})
