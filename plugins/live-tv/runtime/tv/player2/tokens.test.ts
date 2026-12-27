import { describe, expect, it } from 'vitest'
import { P2, P2_SIZE, P2_SCRIM, glassSurface } from './tokens'

describe('player2 tokens', () => {
  it('bär handoffens färger', () => {
    expect(P2.selected).toBe('#12284F')
    expect(P2.focus).toBe('#F4F6FA')
    expect(P2.live).toBe('#EF4444')
    expect(P2.behind).toBe('#FACC15')
  })
  it('TV-måtten är handoffens', () => {
    expect(P2_SIZE.tv).toMatchObject({ edgeX: 96, edgeBottom: 56, title: 60, button: 80, icon: 40, panelW: 1044, rowH: 100, rowTitle: 30, guideRowH: 120, knob: 26, knobFocus: 40 })
    expect(P2_SIZE.desktop).toMatchObject({ button: 44, panelW: 480, rowH: 64 })
  })
  it('TV-glaset har ingen oskärpa, övriga har', () => {
    expect(glassSurface('tv').backdropFilter).toBeUndefined()
    expect(glassSurface('tv').background).toBe('rgba(58,59,66,0.96)')
    expect(glassSurface('desktop').backdropFilter).toBe('blur(24px)')
  })
  it('toningen finns för varje yta', () => {
    for (const s of ['tv', 'desktop', 'phone', 'phoneLandscape'] as const) expect(P2_SCRIM[s]).toContain('linear-gradient')
  })
})
