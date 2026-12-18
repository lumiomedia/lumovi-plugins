// @ts-ignore -- pluginets tsconfig saknar Nodes typer; testet körs i Node.
import { readFileSync } from 'node:fs'
import { render } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { MusicStyles } from '../music-styles'

const css = () => { const { container } = render(<MusicStyles />); return container.querySelector('style')!.textContent ?? '' }
const P = ':root:not([data-focus-source="pointer"]) [data-live-tv-tv-root]:not([data-lt-phone="1"])'

describe('music cards on TV: no focus ring (Jerry 2026-12-18, "vill inte ha ram" … "ta bort skuggan med")', () => {
  it('a focused music card gets no outline and no shadow, with the prefix that beats Live TV\'s blue ring', () => {
    const s = css()
    expect(s).toContain(`${P} [data-f][data-music-card]:is(:focus, [data-fcur="1"])`)
    const rule = s.slice(s.indexOf(`${P} [data-f][data-music-card]:is(:focus, [data-fcur="1"])`))
    expect(rule.slice(0, rule.indexOf('}'))).toContain('outline: none !important; box-shadow: none !important')
  })
  it('a VHS card has no frame either', () => {
    expect(css()).toContain(':root[data-vhs]:not([data-vhs="off"]) [data-music-root] [data-f]:has(.vhs-box):is(:focus, [data-fcur="1"])')
  })
  it('song rows keep the blue ring (only cards are targeted)', () => {
    expect(css()).not.toMatch(/\[data-music-root\] \[data-f\]:is\(:focus/)
  })
})

describe('round cards ring the round picture: artists and playlists like radio', () => {
  for (const file of ['artists-page.tsx', 'playlists-page.tsx']) {
    it(file, () => {
      const src = readFileSync(`runtime/ui/sections/${file}`, 'utf8')
      expect(src).toContain("'data-music-round': ''")
      expect(src).toMatch(/data-music-card-art="" data-music-round-art=""/)
    })
  }
})
