import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests } from '@/lib/plugin-sdk'
import { RECENT_SEARCHES_MAX, addRecentSearch, clearRecentSearches, getRecentSearches } from './recent-searches'

beforeEach(() => __resetForTests())

describe('senaste sökningar (2026-12-13)', () => {
  it('nyast först, utan dubbletter (skiftläge spelar ingen roll), max åtta', () => {
    expect(RECENT_SEARCHES_MAX).toBe(8)
    addRecentSearch('golf')
    addRecentSearch('  Sky  ')
    addRecentSearch('GOLF')
    expect(getRecentSearches()).toEqual(['GOLF', 'Sky'])
    for (let i = 0; i < 10; i++) addRecentSearch(`q${i}`)
    expect(getRecentSearches()).toHaveLength(8)
    expect(getRecentSearches()[0]).toBe('q9')
  })
  it('tomt och ett tecken sparas inte; rensa tömmer', () => {
    addRecentSearch(' ')
    addRecentSearch('g')
    expect(getRecentSearches()).toEqual([])
    addRecentSearch('golf')
    clearRecentSearches()
    expect(getRecentSearches()).toEqual([])
  })
})
