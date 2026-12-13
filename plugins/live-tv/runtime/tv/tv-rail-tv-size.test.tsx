import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { TvRail } from './tv-rail'

/**
 * TV-lägets räls (Jerry 2026-10-31, provat live på Mi Boxen): samma bredd,
 * större text och ikoner, ingen L-bricka — platsen går till posterna.
 */
afterEach(cleanup)

describe('rälsen i TV-läget', () => {
  it('posterna delar höjden jämnt: ingen fast höjd, 60–92 px, 18 px etiketter, 30 px ikoner', () => {
    // Mi Box 2026-12-13: tolv poster à 92 px är 1260 px i en 1080 px hög räls —
    // de trycktes ihop och "Recordings" kapades. Nu delar de på höjden, som
    // skrivbordets proportioner.
    render(<TvRail active="hub" onSelect={() => {}} isTv narrow={false} labels />)
    const rail = screen.getByTestId('tv-rail')
    expect(rail.querySelector('[data-live-tv-rail-badge]')).toBeNull()
    expect((rail.querySelector('[data-live-tv-rail-label]') as HTMLElement).style.fontSize).toBe('18px')
    expect(rail.querySelector('[data-testid=rail-hub] svg')!.getAttribute('width')).toBe('30')
    const item = screen.getByTestId('rail-hub')
    expect(item.style.flex).toBe('1 1 0px')
    expect(item.style.height).toBe('')
    expect(item.style.minHeight).toBe('60px')
    expect(item.style.maxHeight).toBe('92px')
    // (Rälsens luft, 28/24, går inte att läsa här: testmiljön tappar calc(var()).)
    expect(rail.style.gap).toBe('4px')
  })
  it('skrivbordet: ingen L-bricka (platsen går till posterna), 15 px etiketter, 84 px poster', () => {
    render(<TvRail active="hub" onSelect={() => {}} isTv={false} narrow={false} labels />)
    const rail = screen.getByTestId('tv-rail')
    expect(rail.querySelector('[data-live-tv-rail-badge]')).toBeNull()
    expect((rail.querySelector('[data-live-tv-rail-label]') as HTMLElement).style.fontSize).toBe('15px')
    expect(screen.getByTestId('rail-hub').style.height).toBe('84px')
  })
})
