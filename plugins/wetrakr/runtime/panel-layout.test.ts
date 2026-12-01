import { describe, expect, it } from 'vitest'
import { initialRatingFocus, isPanelBackKey, panelLayout, panelSheetStyle, stationProps } from './panel-layout'

describe('panelLayout', () => {
  it('TV wins over width', () => {
    expect(panelLayout({ tv: true, viewportWidth: 400 })).toBe('tv')
  })
  it('narrow screens get a bottom sheet', () => {
    expect(panelLayout({ tv: false, viewportWidth: 390 })).toBe('sheet')
    expect(panelLayout({ tv: false, viewportWidth: 639 })).toBe('sheet')
  })
  it('wide screens keep the centred dialog', () => {
    expect(panelLayout({ tv: false, viewportWidth: 640 })).toBe('dialog')
  })
})

describe('stationProps', () => {
  it('marks a focus station only on TV', () => {
    expect(stationProps('tv')).toEqual({ 'data-f': '' })
    expect(stationProps('sheet')).toEqual({})
    expect(stationProps('dialog')).toEqual({})
  })
  it('adds data-init to the first station', () => {
    expect(stationProps('tv', { init: true })).toEqual({ 'data-f': '', 'data-init': '' })
    expect(stationProps('dialog', { init: true })).toEqual({})
  })
})

describe('initialRatingFocus', () => {
  it('lands on your own rating, otherwise on 1', () => {
    expect(initialRatingFocus(7)).toBe(7)
    expect(initialRatingFocus(null)).toBe(1)
  })
})

describe('panelSheetStyle', () => {
  it('sheet hugs the bottom edge at full width and clears the safe area', () => {
    const { overlay, box } = panelSheetStyle('sheet')
    expect(overlay.alignItems).toBe('flex-end')
    expect(overlay.padding).toBe(0)
    expect(box.width).toBe('100%')
    expect(String(box.paddingBottom)).toContain('safe-area-inset-bottom')
    expect(box.borderRadius).toBe('18px 18px 0 0')
  })
  it('TV panel is wider and uses rem so the scene scale applies', () => {
    const { box } = panelSheetStyle('tv')
    expect(String(box.width)).toContain('rem')
  })
})

describe('isPanelBackKey', () => {
  const base = { layout: 'dialog' as const, keyboardOpen: false, inTextField: false }
  it('Escape closes the panel everywhere', () => {
    expect(isPanelBackKey({ ...base, key: 'Escape' })).toBe(true)
    expect(isPanelBackKey({ ...base, layout: 'tv', key: 'Escape' })).toBe(true)
  })
  it('Backspace is Back only on TV and never while typing', () => {
    expect(isPanelBackKey({ ...base, key: 'Backspace' })).toBe(false)
    expect(isPanelBackKey({ ...base, layout: 'tv', key: 'Backspace' })).toBe(true)
    expect(isPanelBackKey({ ...base, layout: 'tv', key: 'Backspace', inTextField: true })).toBe(false)
  })
  it('stands aside while the TV keyboard is open (it closes itself first)', () => {
    expect(isPanelBackKey({ ...base, layout: 'tv', key: 'Escape', keyboardOpen: true })).toBe(false)
    expect(isPanelBackKey({ ...base, layout: 'tv', key: 'Backspace', keyboardOpen: true })).toBe(false)
  })
  it('other keys are not Back', () => {
    expect(isPanelBackKey({ ...base, layout: 'tv', key: 'Enter' })).toBe(false)
  })
})
