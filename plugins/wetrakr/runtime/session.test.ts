import { describe, expect, it } from 'vitest'
import { createSessionWatch } from './session'

function store() {
  const m = new Map<string, string>()
  return { get: (k: string) => m.get(k) ?? null, set: (k: string, v: string) => { m.set(k, v) }, remove: (k: string) => { m.delete(k) }, m }
}

describe('createSessionWatch (I2)', () => {
  it('en token som raderas av sig själv (avvisad förnyelse) betyder "anslut igen"', () => {
    const s = store()
    const w = createSessionWatch(s)
    w.onTokenWritten(true)
    expect(w.expired()).toBe(false)
    w.onTokenWritten(false)
    expect(w.expired()).toBe(true)
  })
  it('en uttrycklig frånkoppling gör det inte', async () => {
    const s = store()
    const w = createSessionWatch(s)
    w.onTokenWritten(true)
    await w.disconnecting(async () => { w.onTokenWritten(false) })
    expect(w.expired()).toBe(false)
  })
  it('en ny token rensar flaggan, och den överlever omstart', () => {
    const s = store()
    createSessionWatch(s).onTokenWritten(false)
    const again = createSessionWatch(s)
    expect(again.expired()).toBe(true)
    again.onTokenWritten(true)
    expect(again.expired()).toBe(false)
  })
})

import { connectionAfterAuthFailure } from './session'
describe('connectionAfterAuthFailure (punkt 7)', () => {
  it('token kvar = tillfälligt fel: anslutningen står kvar; token borta = anslut igen', () => {
    expect(connectionAfterAuthFailure(true, 'ok')).toBe('ok')
    expect(connectionAfterAuthFailure(false, 'ok')).toBe('bad-key')
  })
})
