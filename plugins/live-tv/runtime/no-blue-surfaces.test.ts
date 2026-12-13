import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/**
 * Paneler, menyer och dialoger ska ha den nya svarta eller glas-ytan, inte den
 * gamla marinblå (Jerry 2026-12-13: "använd inte den blå gamla bakgrunden").
 * Listan är de blå ytor som fanns; nya ytor tar `TV.panel`/`TV.glass` eller
 * svart glas som spelarens AV-panel.
 */
const OLD_BLUE = [
  '#111b2f', '#161826', '#050816', '#080c1a',
  'rgba(8,12,24', 'rgba(17, 20, 32', 'rgba(15,23,42', 'rgba(2,6,23', 'rgba(10,11,18',
  'bg-slate-9',
]

function sources(dir: string): string[] {
  const out: string[] = []
  for (const name of readdirSync(dir)) {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) { if (name !== '__test-stubs__') out.push(...sources(path)); continue }
    if (/\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name)) out.push(path)
  }
  return out
}

describe('inga gamla blå ytor', () => {
  it('runtime-koden använder inte den gamla marinblå bakgrunden', () => {
    const hits: string[] = []
    for (const file of sources(join(__dirname))) {
      const text = readFileSync(file, 'utf8')
      for (const color of OLD_BLUE) if (text.includes(color)) hits.push(`${file.replace(__dirname, '')}: ${color}`)
    }
    expect(hits).toEqual([])
  })
})
