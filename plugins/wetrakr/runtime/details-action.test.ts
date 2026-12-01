import { describe, expect, it } from 'vitest'
import { DETAILS_ACTION } from './details-action'
import { S } from './strings'

describe('details action registration', () => {
  it('opts in to the TV row and the phone icon row', () => {
    expect(DETAILS_ACTION).toEqual({ id: 'wetrakr-details', label: S.pluginName, tv: true, phone: true })
  })
})

describe('TV note strings', () => {
  it('has the edit and empty-note strings in all five languages', () => {
    for (const key of ['panelNoteEdit', 'panelNoteNone'] as const) {
      for (const lang of ['en', 'sv', 'de', 'fr', 'es'] as const) expect((S as Record<string, Record<string, string>>)[key]?.[lang], `${key}.${lang}`).toBeTruthy()
    }
  })
})
