import { describe, expect, it } from 'vitest'
import { shellBottomInset } from './tv-shell'

// Surfplatta i DeX (Galaxy Tab, Discord 2026-12-04): ytan räknas inte som
// telefon, och skalet gick ända ner under Androids aktivitetsfält — guidens
// remsa med "Watch now" låg halvt under det.
describe('shellBottomInset', () => {
  it('bred yta: skalets botten följer värdens --android-inset-bottom', () => {
    const inset = shellBottomInset(false)
    expect(inset).toContain('var(--android-inset-bottom')
    expect(inset).toContain('env(safe-area-inset-bottom')
  })
  it('telefonen: ingen marginal på roten (flikraden och innehållet tar den själva)', () => {
    expect(shellBottomInset(true)).toBeUndefined()
  })
})
