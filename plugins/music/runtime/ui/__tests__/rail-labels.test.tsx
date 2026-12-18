import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { MusicFrame } from '../music-frame'
import { AudioSection } from '../sections/audio-page'
import { getRailLabelMode, setRailLabelMode } from '../rail-labels'

const props = (over: Record<string, unknown> = {}) => ({ platform: 'tv' as const, onNavigate: vi.fn(), onExit: vi.fn(), onInset: vi.fn(), onInsetBottom: vi.fn(), activePageId: 'music', ...over })
afterEach(() => { cleanup(); __resetScopedStorage() })

describe('music rail labels (Jerry 2026-12-17)', () => {
  it('by default only the focused item shows its name; the rail carries the mode for its style', () => {
    expect(getRailLabelMode()).toBe('focus')
    render(<MusicFrame {...props()} />)
    const rail = screen.getByTestId('music-rail')
    expect(rail.getAttribute('data-music-rail-labels')).toBe('focus')
    const css = rail.querySelector('style[data-music-rail-focus]')!.textContent ?? ''
    expect(css).toContain('[data-music-rail-labels="focus"] [data-music-rail-label]')
    // Den valda sidan visar alltid sitt namn, inte bara den med fokusramen
    expect(css).toContain('[data-current]) [data-music-rail-label]')
    expect(screen.getByTestId('music-rail-home').querySelector('[data-music-rail-label]')).not.toBeNull()
  })

  it('"off" leaves only the icons; "always" shows every name', () => {
    act(() => setRailLabelMode('off'))
    render(<MusicFrame {...props()} />)
    expect(screen.getByTestId('music-rail-home').querySelector('[data-music-rail-label]')).toBeNull()
    act(() => setRailLabelMode('always'))
    expect(screen.getByTestId('music-rail').getAttribute('data-music-rail-labels')).toBe('always')
  })

  it('the setting sits in Settings › Audio with the three choices', () => {
    render(<AudioSection platform="desktop" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} pushLayer={() => () => {}} />)
    fireEvent.click(screen.getByTestId('music-audio-rail-labels-always'))
    expect(getRailLabelMode()).toBe('always')
  })
})
