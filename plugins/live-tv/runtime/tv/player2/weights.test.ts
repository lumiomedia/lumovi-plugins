import { readdirSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

/*
  Spelarens text följer appens vikt: halvfet (600) som tyngst, medium (500) för
  det mesta. Handoffens 700/800 såg främmande ut bredvid filmspelaren och
  resten av appen (Jerry på Mac 2026-12-27; samma på TV).
*/
describe('nya spelarens textvikt', () => {
  it('ingen text är tyngre än 600', () => {
    const dir = dirname(fileURLToPath(import.meta.url))
    const heavy: string[] = []
    for (const name of readdirSync(dir)) {
      if (!name.endsWith('.tsx') || name.includes('.test.')) continue
      const text = readFileSync(join(dir, name), 'utf8')
      if (/fontWeight: (700|800|900)\b/.test(text)) heavy.push(name)
    }
    expect(heavy).toEqual([])
  })
})
