import { describe, expect, it } from 'vitest'
import { countryOfGroup, countriesInGroups } from './group-country'

describe('countryOfGroup (landsfiltret 2026-12-13)', () => {
  it('läser landsnamn i gruppnamnet', () => {
    expect(countryOfGroup('Live: Sweden')).toBe('SE')
    expect(countryOfGroup('Live: United Kingdom')).toBe('UK')
    expect(countryOfGroup('Live: Germany')).toBe('DE')
    expect(countryOfGroup('SVERIGE')).toBe('SE')
    expect(countryOfGroup('Deutschland HD')).toBe('DE')
    expect(countryOfGroup('USA & Canada')).toBe('US')
  })

  it('läser landskod först i gruppnamnet eller inom hakparentes', () => {
    expect(countryOfGroup('SE | Sport')).toBe('SE')
    expect(countryOfGroup('UK: Entertainment')).toBe('UK')
    expect(countryOfGroup('|DK| Nyheder')).toBe('DK')
    expect(countryOfGroup('[NO] Barn')).toBe('NO')
    expect(countryOfGroup('Kids [FR]')).toBe('FR')
    expect(countryOfGroup('GB - News')).toBe('UK')
    expect(countryOfGroup('SWE: Film')).toBe('SE')
  })

  it('grupper utan land ger null', () => {
    expect(countryOfGroup('Live: Live Events')).toBe(null)
    expect(countryOfGroup('Sport')).toBe(null)
    expect(countryOfGroup('24/7')).toBe(null)
    expect(countryOfGroup('PPV Events')).toBe(null)
    expect(countryOfGroup('For Adults')).toBe(null)
    expect(countryOfGroup('IT Crowd 24/7')).toBe(null)
  })

  it('samlar länderna i en lista med antal kanaler, flest först', () => {
    const groups = [
      { name: 'Live: Sweden', count: 717 },
      { name: 'SE | Sport', count: 20 },
      { name: 'Live: Germany', count: 19 },
      { name: 'Live: Live Events', count: 75 },
      { name: 'Live: United Kingdom', count: 1 },
    ]
    expect(countriesInGroups(groups)).toEqual([
      { code: 'SE', count: 737 },
      { code: 'DE', count: 19 },
      { code: 'UK', count: 1 },
    ])
  })
})

describe('toggleCountry och preferredCountry', () => {
  it('av ett land utan filter ger alla utom det; alla på igen tar bort filtret', async () => {
    const { toggleCountry } = await import('./group-country')
    const all = ['SE', 'DE', 'UK']
    expect(toggleCountry(undefined, 'DE', all)).toEqual(['SE', 'UK'])
    expect(toggleCountry(['SE', 'UK'], 'DE', all)).toBe(undefined)
    expect(toggleCountry(['SE'], 'SE', all)).toBe(undefined)
  })
  it('appens språk först, annars flest kanaler', async () => {
    const { preferredCountry } = await import('./group-country')
    const c = [{ code: 'UK' }, { code: 'SE' }]
    expect(preferredCountry('sv', c)).toBe('SE')
    expect(preferredCountry('en', c)).toBe('UK')
    expect(preferredCountry('de', c)).toBe('UK')
    expect(preferredCountry('sv', [])).toBe(null)
  })
})
