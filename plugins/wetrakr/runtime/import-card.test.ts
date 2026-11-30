import { describe, expect, it } from 'vitest'
import { IMPORT_THRESHOLD, shouldOfferImport } from './import-card'

describe('shouldOfferImport', () => {
  it('bara med Trakt kopplat, få sedda hos WeTrakr och inte avfärdat', () => {
    expect(shouldOfferImport({ traktConnected: true, remoteWatchedCount: 0, dismissed: false })).toBe(true)
    expect(shouldOfferImport({ traktConnected: true, remoteWatchedCount: IMPORT_THRESHOLD - 1, dismissed: false })).toBe(true)
    expect(shouldOfferImport({ traktConnected: true, remoteWatchedCount: IMPORT_THRESHOLD, dismissed: false })).toBe(false)
    expect(shouldOfferImport({ traktConnected: false, remoteWatchedCount: 0, dismissed: false })).toBe(false)
    expect(shouldOfferImport({ traktConnected: true, remoteWatchedCount: 0, dismissed: true })).toBe(false)
    expect(shouldOfferImport({ traktConnected: true, remoteWatchedCount: null, dismissed: false })).toBe(false)
  })
  it('tröskeln är 20', () => { expect(IMPORT_THRESHOLD).toBe(20) })
})
