import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from '../live-tv-data'
import { TV_SETTINGS_KEY, getTvSettings, nextRailLabelMode, setTvSettings } from './tv-settings-store'
import { TvRail } from './tv-rail'

beforeEach(() => __resetForTests())
afterEach(cleanup)

describe('rail labels: only on the focused item by default, with a setting (Jerry 2026-12-17)', () => {
  it('the default is "on focus"; the labels still take room so the rail does not jump', () => {
    expect(getTvSettings().railLabelMode).toBe('focus')
    expect(getTvSettings().railLabels).toBe(true)
  })

  it('the setting goes on focus → always → off → on focus', () => {
    expect(nextRailLabelMode('focus')).toBe('always')
    expect(nextRailLabelMode('always')).toBe('off')
    expect(nextRailLabelMode('off')).toBe('focus')
    setTvSettings({ railLabelMode: 'off' })
    expect(getTvSettings().railLabels).toBe(false)
  })

  it('someone who had switched the labels off keeps them off', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, TV_SETTINGS_KEY, { railLabels: false })
    expect(getTvSettings().railLabelMode).toBe('off')
  })

  it('the rail carries the mode, and in "on focus" its style hides every label but the focused one', () => {
    const { getByTestId, container } = render(<TvRail active="guide" onSelect={() => {}} isTv narrow={false} labels labelMode="focus" />)
    expect(getByTestId('tv-rail').getAttribute('data-live-tv-rail-labels')).toBe('focus')
    const css = Array.from(container.querySelectorAll('style')).map((s) => s.textContent).join('\n')
    expect(css).toContain('[data-live-tv-rail-labels="focus"] [data-live-tv-rail-label]')
    expect(css).toContain(':is(:focus, [data-fcur="1"]')
    expect(css).toContain('[data-current]) [data-live-tv-rail-label]')
  })
})
