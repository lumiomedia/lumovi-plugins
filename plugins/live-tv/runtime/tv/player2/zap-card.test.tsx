import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { ZapCard } from './zap-card'
import { channelKey } from '../../live-tv-data'

const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const list = [ch('SVT 1'), ch('SVT2'), ch('V Sport Premium FHD SE')]
const now = 1_000_000
const nowFor = (c: { name: string }) => (c.name === 'SVT2'
  ? { now: { title: 'Fanny och Alexander', start: now - 600_000, stop: now + 600_000 }, next: null, later: null }
  : { now: null, next: null, later: null })

afterEach(cleanup)

describe('ZapCard', () => {
  it('visar föregående, kandidat och nästa; kandidaten är märkt', () => {
    render(<ZapCard list={list} index={1} playingKey={channelKey(list[0])} nowFor={nowFor} nowMs={now} locale="en-GB" />)
    const rows = screen.getAllByTestId('zap-row')
    expect(rows).toHaveLength(3)
    expect(rows[1]).toHaveAttribute('aria-current', 'true')
    expect(rows[0]).toHaveTextContent('SVT 1')
    expect(rows[1]).toHaveTextContent('Fanny och Alexander')
    expect(rows[2]).toHaveTextContent('V Sport Premium')
    expect(rows[2]).not.toHaveTextContent('FHD')
  })
  it('kanal utan tablå: kanalnamnet är rubriken, ingen text om saknad tablå', () => {
    render(<ZapCard list={list} index={0} playingKey={channelKey(list[0])} nowFor={nowFor} nowMs={now} locale="en-GB" />)
    const card = screen.getByTestId('zap-card')
    expect(screen.getAllByTestId('zap-row')[1].querySelector('[data-zap-title]')).toHaveTextContent('SVT 1')
    expect(card).not.toHaveTextContent('No programme information')
  })
  it('minsta text är 23 px och kortet är 860 brett', () => {
    render(<ZapCard list={list} index={1} playingKey={channelKey(list[0])} nowFor={nowFor} nowMs={now} locale="en-GB" />)
    const card = screen.getByTestId('zap-card')
    expect(card.style.width).toBe('860px')
    // Kortet var för stort på TV:n (Jerry 2026-12-27): ritat i 70 %.
    expect(card.style.transform).toBe('scale(0.7)')
    // Raderna ovanför och under: 44/38 px i kortets mått, så de går att läsa i 70 %.
    const side = screen.getAllByTestId('zap-row')[0]
    expect([...side.querySelectorAll<HTMLElement>('span')].map((el) => el.style.fontSize)).toEqual(['44px', '38px'])
    for (const el of card.querySelectorAll<HTMLElement>('span, div')) {
      if (el.style.fontSize && !el.closest('[data-p2-logo]')) expect(parseFloat(el.style.fontSize)).toBeGreaterThanOrEqual(23)
    }
  })
})
