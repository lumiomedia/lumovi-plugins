import { describe, expect, it } from 'vitest'
import { P2, P2_FOCUS_RING, P2_SIZE, P2_SCRIM, glassSurface } from './tokens'

describe('player2 tokens', () => {
  it('bär handoffens färger', () => {
    // Omgång 2: korall i stället för blått, rosa live, grå fokusruta i knappraden.
    expect(P2.accent).toBe('#F4845F')
    expect(P2.selected).toBe('rgba(244, 132, 95, .14)')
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
  it('glaset är telefonarkens recept i mörk fyllning på alla ytor', () => {
    // Skiftning, oskärpa och kant som telefonens ark, men nästan svart fyllning (Jerry 2026-12-28: "denna mörkare glas är bättre").
    expect(glassSurface('tv').backgroundColor).toBe('rgba(12,14,20,0.62)')
    expect(glassSurface('tv').backdropFilter).toBe('blur(26px) saturate(150%)')
    expect(glassSurface('desktop')).toEqual(glassSurface('tv'))
  })
  it('toningen finns för varje yta', () => {
    for (const s of ['tv', 'desktop', 'phone', 'phoneLandscape'] as const) expect(P2_SCRIM[s]).toContain('linear-gradient')
  })
})
