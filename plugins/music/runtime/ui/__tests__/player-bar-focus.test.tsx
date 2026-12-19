import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render } from '@testing-library/react'
import { HOLD_DOWN_MS, PLAYER_TOGGLE, chainRow, useHoldDownToPlayer, usePlayerUpTo } from '../player-bar-focus'

afterEach(() => { cleanup(); document.body.innerHTML = ''; vi.restoreAllMocks() })

const bar = () => {
  const host = document.createElement('div')
  host.innerHTML = '<div data-music-mini-bar=""><div data-f="" tabindex="0" data-testid="music-mini-toggle"></div><div data-f="" tabindex="0" data-testid="music-mini-next"></div></div>'
  document.body.appendChild(host)
  return host.querySelector<HTMLElement>('[data-testid="music-mini-toggle"]')!
}

describe('chainRow', () => {
  it('links each station to its neighbours and points down at the given target', () => {
    const row = document.createElement('div')
    row.innerHTML = '<div data-f="" data-testid="a"></div><span>x</span><div data-f="" data-testid="b"></div><input data-f="" data-testid="c" />'
    chainRow(row, '[data-testid="t0"]')
    const [a, b, c] = ['a', 'b', 'c'].map((id) => row.querySelector(`[data-testid="${id}"]`)!)
    expect(a.hasAttribute('data-f-left')).toBe(false)
    expect(a.getAttribute('data-f-right')).toBe('[data-testid="b"]')
    expect(b.getAttribute('data-f-left')).toBe('[data-testid="a"]')
    expect(b.getAttribute('data-f-right')).toBe('[data-testid="c"]')
    expect(c.getAttribute('data-f-left')).toBe('[data-testid="b"]')
    expect(c.hasAttribute('data-f-right')).toBe(false)
    for (const el of [a, b, c]) expect(el.getAttribute('data-f-down')).toBe('[data-testid="t0"]')
    chainRow(row, null)
    expect(a.hasAttribute('data-f-down')).toBe(false)
  })
})

function UpTo({ target, from }: { target: string; from: string }) { usePlayerUpTo(true, target, from); return null }

describe('usePlayerUpTo', () => {
  it('up from the player goes back to the target only when focus came from its page, and never wipes another page’s value', () => {
    const toggle = bar()
    const page = document.createElement('div')
    page.setAttribute('data-page', '')
    page.innerHTML = '<div tabindex="0" data-testid="inside"></div>'
    const other = document.createElement('div')
    other.tabIndex = 0
    document.body.append(page, other)
    render(<UpTo target='[data-testid="play"]' from="[data-page]" />)
    page.querySelector<HTMLElement>('[data-testid="inside"]')!.focus()
    toggle.focus()
    expect(toggle.getAttribute('data-f-up')).toBe('[data-testid="play"]')
    other.focus()
    toggle.setAttribute('data-f-up', '[data-testid="someone-else"]')
    toggle.focus()
    expect(toggle.getAttribute('data-f-up')).toBe('[data-testid="someone-else"]')
  })
})

function Hold({ now }: { now: () => number }) { useHoldDownToPlayer(true, now); return null }

describe('useHoldDownToPlayer', () => {
  it('holding ▾ for two seconds jumps to the player’s play button and eats the rest of the repeats', () => {
    vi.spyOn(HTMLElement.prototype, 'getClientRects').mockReturnValue([{}] as unknown as DOMRectList)
    const toggle = bar()
    const start = document.createElement('div')
    start.tabIndex = 0
    document.body.appendChild(start)
    start.focus()
    let t = 0
    render(<Hold now={() => t} />)
    const key = (repeat: boolean) => { const e = new KeyboardEvent('keydown', { key: 'ArrowDown', repeat, bubbles: true, cancelable: true }); start.dispatchEvent(e); return e }
    key(false)
    t = HOLD_DOWN_MS - 100
    expect(key(true).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(start)
    t = HOLD_DOWN_MS + 50
    expect(key(true).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(toggle)
    expect(document.querySelector(PLAYER_TOGGLE)).toBe(toggle)
    t += 100
    expect(key(true).defaultPrevented).toBe(true)
    // Släppt och tryckt igen: ett vanligt tryck, inget hopp.
    window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowDown' }))
    start.focus()
    expect(key(false).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(start)
  })
})
