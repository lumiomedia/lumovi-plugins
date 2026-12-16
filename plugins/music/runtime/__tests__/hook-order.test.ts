// @ts-nocheck — testet läser källfilerna med Nodes fs; pluginets tsconfig har inga Node-typer.
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

/*
  KROKAR FÖRE VARJE TIDIG RETUR. Två komponenter hade en krok EFTER en
  `if (…) return`: musikens ram (telefongrenen före useCoverTone) och
  artistsidan (useCardFx efter "inga källor"). När villkoret slog om mellan två
  ritningar — telefonen vreds, källorna kom — föll hela appen med React-fel 310
  (Jerry på en S21, 2026-12-16). Pluginet har ingen linter, så det här testet
  läser källorna: i en komponent får ingen krok stå efter en tidig retur på
  komponentens översta nivå.
*/
const root = join(__dirname, '..')
const files = (dir: string): string[] => readdirSync(dir).flatMap((n) => {
  const p = join(dir, n)
  if (statSync(p).isDirectory()) return n === '__tests__' || n === 'node_modules' ? [] : files(p)
  return p.endsWith('.tsx') ? [p] : []
})

describe('hook order', () => {
  it('no component calls a hook after an early return at its top level', () => {
    const found: string[] = []
    for (const file of files(root)) {
      const lines = readFileSync(file, 'utf8').split('\n')
      let fn: string | null = null
      let early: number | null = null
      lines.forEach((l, i) => {
        const start = /^(?:export )?function ([A-Z]\w*|use[A-Z]\w*)\(/.exec(l)
        if (start) { fn = start[1]!; early = null; return }
        if (l.startsWith('}')) { fn = null; early = null; return }
        if (!fn) return
        const returnsHere = /^  if \(.*\) (?:return\b|\{ ?.*\breturn\b)/.test(l) || (/^  if \(.*\) \{$/.test(l) && /^    return\b/.test(lines[i + 1] ?? ''))
        if (returnsHere) { early ??= i + 1; return }
        if (early !== null && /^  (?:const|let|use)/.test(l) && /\buse[A-Z]\w*\(/.test(l)) found.push(`${file.slice(root.length + 1)}:${i + 1} ${fn}: hook after the early return on line ${early}`)
      })
    }
    expect(found).toEqual([])
  })
})
