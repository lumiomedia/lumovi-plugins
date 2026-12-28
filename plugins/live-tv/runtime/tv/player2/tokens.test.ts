import { describe, expect, it } from 'vitest'
import { P2, P2_FOCUS_RING, P2_SIZE, P2_SCRIM, glassSurface } from './tokens'

describe('player2 tokens', () => {
  it('bär handoffens färger', () => {
    // Omgång 2: korall i stället för blått, rosa live, grå fokusruta i knappraden.
    // Accenten är appens (`--accent-500`), med korall som reserv: inget fast orange i markeringarna.
    expect(P2.accent).toBe('rgb(var(--accent-500, 244 132 95))')
    expect(P2.selected).toBe('rgb(var(--accent-500, 244 132 95) / 14%)')
    for (const key of ['accent', 'accentText', 'accentTextStrong', 'selected', 'selectedLine', 'selectedStrong', 'focusRingColor', 'focusGlow', 'gridNow', 'gridNowLine', 'nowLine', 'progress'] as const) expect(P2[key]).toContain('var(--accent-500')
    expect(Object.values(P2).join(' ')).not.toMatch(/#F4845F|rgba\(244, 132, 95/i)
    expect(P2.focus).toBe('rgba(252, 252, 255, .24)')
    expect(P2_FOCUS_RING).toBe('none')
    expect(P2.live).toBe('#FB7185')
    expect(Object.values(P2).join(' ')).not.toMatch(/#12284F|#1B3A70|#8DB8FF|#4B8DF8/i)
    expect(P2.behind).toBe('#FACC15')
  })
  it('TV-måtten är handoffens', () => {
    expect(P2_SIZE.tv).toMatchObject({ edgeX: 96, edgeBottom: 50, title: 46, button: 62, icon: 30, panelW: 1044, rowH: 100, rowTitle: 30, guideRowH: 120, knob: 22, knobFocus: 32 })
    expect(P2_SIZE.desktop).toMatchObject({ button: 46, panelW: 480, rowH: 64 })
  })
  it('glaset täcker 96 % utan oskärpa, på alla ytor', () => {
    // Videon ligger i ett eget lager som oskärpan inte når: fyllningen bär allt (Jerry på Mi Boxen 2026-12-28).
    expect(glassSurface('tv').backgroundColor).toBe('rgba(8,10,16,0.96)')
    expect(glassSurface('tv').backdropFilter).toBeUndefined()
    expect(glassSurface('tv').backgroundImage).toContain('linear-gradient')
    expect(glassSurface('desktop')).toEqual(glassSurface('tv'))
  })
  it('toningen finns för varje yta', () => {
    for (const s of ['tv', 'desktop', 'phone', 'phoneLandscape'] as const) expect(P2_SCRIM[s]).toContain('linear-gradient')
  })
})
