import { describe, expect, it } from 'vitest'
import { kindsToEnableOnFirstConnect } from './first-connect'

describe('kindsToEnableOnFirstConnect (punkt 9)', () => {
  it('första anslutningen: alla tre på, om inget reglage någonsin rörts', () => {
    expect(kindsToEnableOnFirstConnect(() => null)).toEqual(['scrobble', 'watched', 'watchlist'])
  })
  it('har användaren rört något reglage (av eller på) ändras ingenting', () => {
    const set = new Map([['wetrakr_sync_watchlist_enabled', '0']])
    expect(kindsToEnableOnFirstConnect((k) => set.get(k) ?? null)).toEqual([])
  })
})
