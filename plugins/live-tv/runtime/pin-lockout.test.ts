import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests } from '@/lib/plugin-sdk'
import { PIN_LOCKOUT_MS, PIN_MAX_FAILS, pinLockedOutFor, recordPinResult } from './pin-lockout'

beforeEach(() => __resetForTests())

describe('spärr efter fel PIN (2026-12-13)', () => {
  it('fem fel i rad spärrar i fem minuter', () => {
    expect(PIN_MAX_FAILS).toBe(5)
    expect(PIN_LOCKOUT_MS).toBe(5 * 60_000)
    for (let i = 0; i < 4; i++) recordPinResult(false, 1000)
    expect(pinLockedOutFor(1000)).toBe(0)
    recordPinResult(false, 1000)
    expect(pinLockedOutFor(1000)).toBe(PIN_LOCKOUT_MS)
    expect(pinLockedOutFor(1000 + PIN_LOCKOUT_MS - 1)).toBe(1)
    expect(pinLockedOutFor(1000 + PIN_LOCKOUT_MS)).toBe(0)
  })

  it('rätt PIN nollställer räknaren', () => {
    for (let i = 0; i < 4; i++) recordPinResult(false, 0)
    recordPinResult(true, 0)
    recordPinResult(false, 0)
    expect(pinLockedOutFor(0)).toBe(0)
  })

  it('efter spärren börjar räkningen om', () => {
    for (let i = 0; i < 5; i++) recordPinResult(false, 0)
    recordPinResult(false, PIN_LOCKOUT_MS)
    expect(pinLockedOutFor(PIN_LOCKOUT_MS)).toBe(0)
  })
})
