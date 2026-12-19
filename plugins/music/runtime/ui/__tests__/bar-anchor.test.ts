import { describe, expect, it } from 'vitest'
import { anchorGap } from '../bar-anchor'

/*
  Jerry 2026-12-19 (skrivbordet): "playern är inte botten-ankrad innan content
  kommer" — på en kort sida ("Loading…", "Can't reach the server") stod listen
  direkt under texten. Luften ovanför listen räknas ur det som faktiskt syns.
*/
describe('anchorGap', () => {
  it('fills the space between a short page and the bottom of what is visible', () => {
    // Innehållet slutar på 140, listen är 76 hög, den synliga ytan slutar på 900.
    expect(anchorGap({ anchorTop: 140, barHeight: 76, visibleBottom: 900, scale: 1 })).toBe(684)
  })

  it('is zero when the page is as tall as the window or taller (the bar sticks by itself)', () => {
    expect(anchorGap({ anchorTop: 824, barHeight: 76, visibleBottom: 900, scale: 1 })).toBe(0)
    expect(anchorGap({ anchorTop: 2400, barHeight: 76, visibleBottom: 900, scale: 1 })).toBe(0)
  })

  it('answers in the page\'s own pixels when the host draws it scaled', () => {
    // Skärmpixlar in, sidans pixlar ut: 342 skärmpixlar är 684 av sidans vid skala 0,5.
    expect(anchorGap({ anchorTop: 70, barHeight: 38, visibleBottom: 450, scale: 0.5 })).toBe(684)
  })

  it('never answers with a broken number', () => {
    expect(anchorGap({ anchorTop: NaN, barHeight: 76, visibleBottom: 900, scale: 1 })).toBe(0)
    expect(anchorGap({ anchorTop: 100, barHeight: 76, visibleBottom: 900, scale: 0 })).toBe(0)
  })
})
