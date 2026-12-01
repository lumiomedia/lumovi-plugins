import { describe, expect, it } from 'vitest'
import { GLASS_LAYER_CLASS, initialRatingFocus, isPanelBackKey, opener, overlayAttrs, panelKeyReachesFocusEngine, panelLayout, panelSheetStyle, pillStyle, refocusIndex, stationProps, toggleStyle } from './panel-layout'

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
    const { overlay, frame, box } = panelSheetStyle('sheet')
    expect(overlay.alignItems).toBe('flex-end')
    expect(overlay.padding).toBe(0)
    expect(frame.width).toBe('100%')
    expect(String(box.paddingBottom)).toContain('safe-area-inset-bottom')
    expect(frame.borderRadius).toBe('18px 18px 0 0')
  })
  it('TV panel is wider and uses rem so the scene scale applies', () => {
    const { frame } = panelSheetStyle('tv')
    expect(String(frame.width)).toContain('rem')
  })
  it('the glass sits in its own layer behind the scrolling box (side menu glass)', () => {
    for (const layout of ['sheet', 'dialog', 'tv'] as const) {
      const { frame, box } = panelSheetStyle(layout)
      // Ramen klipper glaslagret till sina hörn; rutan rullar ovanpå, genomskinlig.
      expect(frame.position).toBe('relative')
      expect(frame.overflow).toBe('hidden')
      expect(box.background).toBe('transparent')
      expect(box.overflowY).toBe('auto')
    }
    // Sidomenyns tokens och reserv (appens tv-menu-chip.css), inga egna tal.
    expect(GLASS_LAYER_CLASS.split(' ')).toEqual(['mc-glass-scope', 'mc-drawer-glass'])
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

describe('panelKeyReachesFocusEngine', () => {
  it('on TV, arrows and Tab must reach the app focus engine (it moves focus in the panel)', () => {
    for (const k of ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab']) expect(panelKeyReachesFocusEngine('tv', k), k).toBe(true)
  })
  it('other keys, and every key off TV, stay inside the panel', () => {
    expect(panelKeyReachesFocusEngine('tv', 'a')).toBe(false)
    expect(panelKeyReachesFocusEngine('dialog', 'ArrowDown')).toBe(false)
    expect(panelKeyReachesFocusEngine('sheet', 'Tab')).toBe(false)
  })
})

describe('column buttons (toggleStyle, pillStyle)', () => {
  // Fokusmotorn minns vänsterkanten där en lodrät färd började (betyg 9 ligger
  // långt till höger) och mäter varje steg mot den. Knappar av olika bredd i
  // kolumnen under vinner då efter hur långt åt höger de når, och nedåt hoppar
  // över smala knappar. Lika breda knappar ger samma tvärled → nästa i ordning.
  it('fill the column on TV and phone so Down always lands on the next one', () => {
    for (const layout of ['tv', 'sheet'] as const) {
      expect(toggleStyle(layout, false).alignSelf, layout).toBe('stretch')
      expect(pillStyle(layout).alignSelf, layout).toBe('stretch')
    }
  })
  it('stay compact on desktop', () => {
    expect(toggleStyle('dialog', false).alignSelf).toBe('flex-start')
    expect(pillStyle('dialog').alignSelf).toBe('flex-start')
  })
  it('toggle shows the pressed state in its background', () => {
    expect(toggleStyle('tv', true, 'red').background).toBe('red')
    expect(toggleStyle('tv', false, 'red').background).not.toBe('red')
  })
  it('accent pill is filled', () => {
    expect(pillStyle('tv', true).border).toBe('none')
  })
})

describe('refocusIndex', () => {
  // En knapp som försvinner efter tryck (Visa anteckning, Planera samlingen,
  // Spara listor) tar fokus med sig. Fjärren ska stå kvar där den var.
  const at = (top: number, left = 0, disabled = false) => ({ top, left, disabled })
  it('picks the station closest to where the vanished one was', () => {
    expect(refocusIndex(at(300), [at(100), at(280), at(360), at(500)])).toBe(1)
    expect(refocusIndex(at(450), [at(100), at(280), at(360), at(500)])).toBe(3)
  })
  it('prefers the one at or below on a vertical tie (the content that replaced it)', () => {
    expect(refocusIndex(at(300), [at(260), at(340)])).toBe(1)
  })
  it('in a row (same top) keeps the column: rating 7 stays 7, not 10', () => {
    const row = [0, 50, 100, 150, 200, 250, 300, 350, 400, 450].map((left) => at(100, left))
    expect(refocusIndex(at(100, 300), row)).toBe(6)
    expect(refocusIndex(at(100, 0), row)).toBe(0)
  })
  it('skips disabled stations (a write in progress)', () => {
    expect(refocusIndex(at(100, 0), [at(100, 0, true), at(100, 50)])).toBe(1)
  })
  it('nothing to pick from', () => {
    expect(refocusIndex(at(300), [])).toBe(-1)
  })
})

describe('overlayAttrs', () => {
  // Fokusfällan håller pilarna inne, men vänster vid kanten skickar en
  // kanthändelse — huvudmenyns reservlyssnare öppnar sig då bakom panelen
  // om inte data-tv-cover säger att en täckande panel är uppe.
  it('TV: focus trap AND cover, so Left at the edge does not open the side menu', () => {
    expect(overlayAttrs('tv')).toEqual({ 'data-panel-root': '', 'data-tv-cover': '' })
  })
  it('no focus attributes off TV', () => {
    expect(overlayAttrs('sheet')).toEqual({})
    expect(overlayAttrs('dialog')).toEqual({})
  })
})

describe('opener', () => {
  it('desktop: an icon bubble like the ones next to Play — the name folds out on hover and focus', () => {
    const o = opener('desktop')
    expect(o.attrs).toEqual({ 'data-hero-icon-action': '' })
    expect(o.className.split(' ')).toEqual(expect.arrayContaining(['group', 'h-8', 'px-0', 'overflow-hidden']))
    expect(o.labelClass?.split(' ')).toEqual(expect.arrayContaining(['max-w-0', 'opacity-0', 'group-hover:max-w-[9rem]', 'group-focus-visible:max-w-[9rem]']))
  })
  it('TV: the same bubble at the row height; the host CSS folds the name out on focus', () => {
    const o = opener('tv')
    expect(o.attrs).toEqual({ 'data-hero-icon-action': '' })
    expect(o.className.split(' ')).toEqual(expect.arrayContaining(['group', 'h-10']))
    expect(o.labelClass).toContain('max-w-0')
    expect(o.labelClass).not.toContain('group-hover')
  })
  it('phone: a 40 px round icon with no folding name (no hover on a phone)', () => {
    const o = opener('phone')
    expect(o.labelClass).toBeNull()
    expect(o.style.width).toBe(40)
    expect(o.style.height).toBe(40)
    expect(o.style.borderRadius).toBe(999)
  })
})
