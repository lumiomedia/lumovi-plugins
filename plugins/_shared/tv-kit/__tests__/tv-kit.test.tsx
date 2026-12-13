import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Icons } from '../tv-ui'

const KIT = join(dirname(fileURLToPath(import.meta.url)), '..')

function sources(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return name === '__tests__' ? [] : sources(path)
    return /\.tsx?$/.test(name) && !/\.test\./.test(name) ? [path] : []
  })
}

describe('tv-kit', () => {
  it('tv-kit has no live-tv imports', () => {
    const offenders: string[] = []
    for (const file of sources(KIT)) {
      const text = readFileSync(file, 'utf8')
      for (const m of text.matchAll(/from\s+['"]([^'"]+)['"]/g)) {
        const spec = m[1]
        const ok = spec === 'react' || spec === '@/lib/plugin-sdk' || spec.startsWith('./') || spec.startsWith('../')
        if (!ok || /live-tv|tv-strings|tv-settings-store|tv-shell/.test(spec)) offenders.push(`${file.slice(KIT.length)}: ${spec}`)
        if (spec.startsWith('../') && !file.slice(KIT.length + 1).includes('/') ) offenders.push(`${file.slice(KIT.length)}: ${spec} (leaves the kit)`)
      }
    }
    expect(offenders).toEqual([])
  })

  it('Icons.Note renders an svg', () => {
    const { container } = render(<Icons.Note />)
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
