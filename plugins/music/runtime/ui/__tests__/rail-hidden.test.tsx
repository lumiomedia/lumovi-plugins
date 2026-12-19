import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __emitTvFocusEdgeForTests, __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { MusicFrame } from '../music-frame'
import { AudioSection } from '../sections/audio-page'
import { HomeRowsSettings } from '../home-rows-settings'
import { getRailHidden, setRailHidden } from '../rail-labels'

const props = (over: Record<string, unknown> = {}) => ({ platform: 'tv' as const, onNavigate: vi.fn(), onExit: vi.fn(), onInset: vi.fn(), onInsetBottom: vi.fn(), activePageId: 'music', ...over })
beforeEach(() => { __setTvModeForTests(true) })
afterEach(() => { cleanup(); __resetScopedStorage(); __setTvModeForTests(false) })

describe('hide the music side menu on TV (Jerry 2026-12-17: "setting att dölja rail, och att den kommer fram snyggt")', () => {
  it('off by default: the rail stands beside the page as before', () => {
    expect(getRailHidden()).toBe(false)
    render(<MusicFrame {...props()} />)
    expect(screen.getByTestId('music-rail').hasAttribute('data-music-rail-overlay')).toBe(false)
  })

  it('hidden: the page gets the whole width; left at the page edge slides the rail in with focus on the current item; it slides away when focus leaves', async () => {
    act(() => setRailHidden(true))
    const p = props()
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    render(<MusicFrame {...p} />)
    const rail = screen.getByTestId('music-rail')
    expect(rail.getAttribute('data-music-rail-overlay')).toBe('closed')
    expect(rail.hasAttribute('inert')).toBe(true)
    // Värdens fokusmotor hoppar bara över aria-hidden, inte inert: utan det tog första ◂ en menypost
    // som inte gick att fokusera, och menyn kom först på andra trycket (Jerry 2026-12-19).
    expect(rail.getAttribute('aria-hidden')).toBe('true')
    expect(p.onInset).toHaveBeenLastCalledWith(0)
    act(() => { __emitTvFocusEdgeForTests('left') })
    expect(rail.getAttribute('data-music-rail-overlay')).toBe('open')
    expect(rail.hasAttribute('inert')).toBe(false)
    expect(rail.hasAttribute('aria-hidden')).toBe(false)
    expect(document.activeElement).toBe(screen.getByTestId('music-rail-home'))
    act(() => { outside.focus() })
    expect(rail.getAttribute('data-music-rail-overlay')).toBe('closed')
    outside.remove()
  })

  it('the setting sits in Settings › Home page on TV, not under Audio (Jerry 2026-12-19)', () => {
    const audio = render(<AudioSection platform="tv" openAlbum={() => {}} openPlaylist={() => {}} openSources={() => {}} pushLayer={() => () => {}} />)
    expect(screen.queryByTestId('music-rail-hidden-on')).toBeNull()
    expect(screen.queryByTestId('music-audio-rail-hidden')).toBeNull()
    audio.unmount()
    render(<HomeRowsSettings platform="tv" />)
    fireEvent.click(screen.getByTestId('music-rail-hidden-on'))
    expect(getRailHidden()).toBe(true)
    expect(screen.getByTestId('music-rail-hidden-on').getAttribute('aria-checked')).toBe('true')
  })

  it('not on the desktop or phone (there is no hidden rail there)', () => {
    render(<HomeRowsSettings platform="desktop" />)
    expect(screen.queryByTestId('music-rail-hidden')).toBeNull()
  })
})
