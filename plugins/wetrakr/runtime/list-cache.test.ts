import { describe, expect, it } from 'vitest'
import { createListCache, LIST_INDEX_KEY } from './list-cache'

function store() {
  const map = new Map<string, unknown>()
  return {
    map,
    readJson: <T,>(k: string) => (map.get(k) as T | undefined) ?? null,
    writeJson: (k: string, v: unknown) => { if (v === null) map.delete(k); else map.set(k, v) },
  }
}

describe('listcachen', () => {
  it('minns varje nyckel den skrivit, och clear() raderar dem alla och indexet', () => {
    const s = store()
    s.map.set('wetrakr_oauth', 'token')
    const cache = createListCache(s)
    cache.writeJson('wetrakr_list_items_next', { a: 1 })
    cache.writeJson('wetrakr_list_cal_2026-12-01_2026-12-31', { b: 2 })
    cache.writeJson('wetrakr_list_items_next', { a: 2 })
    expect(cache.readJson('wetrakr_list_items_next')).toEqual({ a: 2 })
    // Senast skrivna sist: taken raderar de äldsta först.
    expect(s.readJson<string[]>(LIST_INDEX_KEY)).toEqual(['wetrakr_list_cal_2026-12-01_2026-12-31', 'wetrakr_list_items_next'])
    cache.clear()
    expect([...s.map.keys()]).toEqual(['wetrakr_oauth'])
  })

  it('en nyckel utanför wetrakr_list_ avvisas (cachen får aldrig röra annan data)', () => {
    const cache = createListCache(store())
    expect(() => cache.writeJson('wetrakr_oauth', {})).toThrow()
  })
})

describe('listcachen: tillväxt och frånkoppling (granskning steg 2)', () => {
  it('kalenderbitar: högst 12 sparas, de äldsta faller bort (I2)', () => {
    const s = store()
    const cache = createListCache(s)
    for (let m = 1; m <= 15; m += 1) cache.writeJson(`wetrakr_list_cal_2026-${String(m).padStart(2, '0')}`, { m })
    const cal = [...s.map.keys()].filter((k) => k.startsWith('wetrakr_list_cal_'))
    expect(cal).toHaveLength(12)
    expect(cal).not.toContain('wetrakr_list_cal_2026-01')
    expect(s.readJson<string[]>(LIST_INDEX_KEY)!.filter((k) => k.startsWith('wetrakr_list_cal_'))).toHaveLength(12)
  })

  it('indexet har ett tak (200), äldsta nyckeln raderas', () => {
    const s = store()
    const cache = createListCache(s)
    for (let i = 0; i < 205; i += 1) cache.writeJson(`wetrakr_list_items_list:${i}`, { i })
    expect(s.readJson<string[]>(LIST_INDEX_KEY)).toHaveLength(200)
    expect(s.map.has('wetrakr_list_items_list:0')).toBe(false)
  })

  it('ett svar som kommer efter clear() skrivs inte (I3)', () => {
    const s = store()
    const cache = createListCache(s)
    const gen = cache.generation()
    cache.clear()
    cache.writeJson('wetrakr_list_items_next', { stale: true }, gen)
    expect(s.map.size).toBe(0)
    cache.writeJson('wetrakr_list_items_next', { fresh: true }, cache.generation())
    expect(cache.readJson('wetrakr_list_items_next')).toEqual({ fresh: true })
  })
})

describe('listcachen: kontobyte utan frånkoppling (I3)', () => {
  it('ett annat WeTrakr-konto tömmer cachen; samma konto rör den inte', () => {
    const s = store()
    const cache = createListCache(s)
    expect(cache.rememberAccount('44')).toBe(false)
    cache.writeJson('wetrakr_list_items_next', { a: 1 })
    expect(cache.rememberAccount('44')).toBe(false)
    expect(cache.readJson('wetrakr_list_items_next')).toEqual({ a: 1 })
    expect(cache.rememberAccount('45')).toBe(true)
    expect(cache.readJson('wetrakr_list_items_next')).toBeNull()
    expect(cache.readJson('wetrakr_list_account')).toBe('45')
  })
})

describe('listcachen: planen trängs aldrig ut (M9)', () => {
  it('wetrakr_list_plan överlever taket', () => {
    const s = store()
    const cache = createListCache(s)
    cache.writeJson('wetrakr_list_plan', 'vip')
    for (let i = 0; i < 250; i += 1) cache.writeJson(`wetrakr_list_items_list:${i}`, { i })
    expect(cache.readJson('wetrakr_list_plan')).toBe('vip')
  })
})
