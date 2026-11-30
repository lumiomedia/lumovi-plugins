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
    expect(s.readJson<string[]>(LIST_INDEX_KEY)).toEqual(['wetrakr_list_items_next', 'wetrakr_list_cal_2026-12-01_2026-12-31'])
    cache.clear()
    expect([...s.map.keys()]).toEqual(['wetrakr_oauth'])
  })

  it('en nyckel utanför wetrakr_list_ avvisas (cachen får aldrig röra annan data)', () => {
    const cache = createListCache(store())
    expect(() => cache.writeJson('wetrakr_oauth', {})).toThrow()
  })
})
