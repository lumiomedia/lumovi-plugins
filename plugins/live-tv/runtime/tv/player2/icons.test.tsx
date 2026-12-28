import { describe, expect, it } from 'vitest'
import { render } from '@testing-library/react'
import { P2Icon, P2_ICON_NAMES } from './icons'

describe('player2 icons', () => {
  it('handoffens ikoner (omgång 1 och 2) plus Mer och de fyllda varianterna, alla ritar en svg i begärd storlek som ärver färgen', () => {
    expect(P2_ICON_NAMES).toHaveLength(31)
    expect(P2_ICON_NAMES).toContain('more')
    for (const name of P2_ICON_NAMES) {
      const { container, unmount } = render(<P2Icon name={name} size={40} />)
      const svg = container.querySelector('svg')!
      expect(svg.getAttribute('width')).toBe('40')
      expect(svg.getAttribute('aria-hidden')).toBe('true')
      expect(svg.outerHTML).toContain('currentColor')
      unmount()
    }
  })
})
