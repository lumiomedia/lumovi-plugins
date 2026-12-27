import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { Icons, TV } from '../tv-ui'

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

  // Äldre TV-webbvyer (Fire OS, Chromium före 111) kan inte color-mix(): hela
  // deklarationen faller bort, och med den fokusringen (Arjun 2026-12-27).
  it('accent tints use rgb alpha, not color-mix', () => {
    expect(TV.accMix(35)).toBe('rgb(var(--accent-500) / 35%)')
  })

  it('no plugin source fades a colour with color-mix', () => {
    const offenders: string[] = []
    const PLUGINS = join(KIT, '..', '..')
    for (const dir of ['_shared', 'live-tv/runtime', 'music/runtime']) {
      for (const file of sources(join(PLUGINS, dir))) {
        if (/color-mix\(.{0,80}transparent/.test(readFileSync(file, 'utf8'))) offenders.push(file.slice(PLUGINS.length + 1))
      }
    }
    expect(offenders).toEqual([])
  })

  it('Icons.Note renders an svg', () => {
    const { container } = render(<Icons.Note />)
    expect(container.querySelector('svg')).not.toBeNull()
  })
})
