import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render } from '@testing-library/react'
import { announcePlugin } from '../../../_shared/plugin-presence'
import { TvRail, externalRailTarget } from './tv-rail'

afterEach(() => {
  cleanup()
  delete (globalThis as { __lumioPluginPresence?: unknown }).__lumioPluginPresence
})

describe('Musik i railen', () => {
  it('rail hides music when plugin absent', () => {
    const { queryByTestId } = render(<TvRail active={null} onSelect={() => {}} isTv={false} narrow={false} labels />)
    expect(queryByTestId('rail-music')).toBeNull()
  })

  it('rail shows music after announce, between favourites and settings', () => {
    const { getByTestId, queryByTestId } = render(<TvRail active={null} onSelect={() => {}} isTv={false} narrow={false} labels />)
    expect(queryByTestId('rail-music')).toBeNull()
    act(() => announcePlugin('com.lumio.music'))
    const keys = Array.from(getByTestId('tv-rail').querySelectorAll('[data-testid^="rail-"]')).map((n) => n.getAttribute('data-testid'))
    expect(keys.indexOf('rail-music')).toBe(keys.indexOf('rail-favs') + 1)
    expect(getByTestId('rail-music').getAttribute('aria-label')).toMatch(/Music|Musik/)
  })

  it('selecting music navigates to the music page', () => {
    announcePlugin('com.lumio.music')
    const onSelect = vi.fn()
    const { getByTestId } = render(<TvRail active={null} onSelect={onSelect} isTv={false} narrow={false} labels />)
    fireEvent.click(getByTestId('rail-music'))
    expect(onSelect).toHaveBeenCalledWith('music')
    expect(externalRailTarget('music')).toEqual({ pageId: 'music', params: { from: 'live-tv-browse', frame: 'music' } })
    // Musik har en egen meny (2026-12-14). Ur ramen runt hemmet: `from` säger
    // det, och musikens Tillbaka låter värden landa på VOD-hemmet.
    expect(externalRailTarget('music', 'frame')).toEqual({ pageId: 'music', params: { from: 'live-tv-library', frame: 'music' } })
    expect(externalRailTarget('favs')).toBeNull()
  })
})
