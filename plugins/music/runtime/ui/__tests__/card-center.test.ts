import { afterEach, describe, expect, it, vi } from 'vitest'
import { EXPAND_SETTLE_MS, centerExpandedCard } from '../card-fx'

afterEach(() => { vi.useRealTimers(); document.body.innerHTML = '' })

describe('an expanded card', () => {
  it('is brought to the middle of the view once it has grown (Jerry 2026-12-17)', () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    const scroll = vi.fn()
    el.scrollIntoView = scroll
    document.body.appendChild(el)
    centerExpandedCard(el)
    // Inte förrän kortet vuxit klart: annars räknas mitten på det smala kortet.
    expect(scroll).not.toHaveBeenCalled()
    vi.advanceTimersByTime(EXPAND_SETTLE_MS)
    expect(scroll).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  })

  it('does nothing for a card that has left the page meanwhile', () => {
    vi.useFakeTimers()
    const el = document.createElement('div')
    const scroll = vi.fn()
    el.scrollIntoView = scroll
    centerExpandedCard(el, () => false)
    vi.advanceTimersByTime(EXPAND_SETTLE_MS)
    expect(scroll).not.toHaveBeenCalled()
  })
})
