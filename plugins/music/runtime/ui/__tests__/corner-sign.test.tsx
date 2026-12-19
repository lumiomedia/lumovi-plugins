import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest, getPlayerSnapshot } from '../../player/engine'
import { GlobalMiniPlayer } from '../global-mini'
import { CORNER_CONTROL_GAP, CORNER_SIGN_REST_MS, CORNER_SUB_FONT, CORNER_TITLE_FONT, cornerSignSizes } from '../corner-sign'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
let slot: HTMLElement

/**
 * Skylten på klockans plats (Jerry på Mi Box 2026-12-14): låt och artist i
 * klockans stil; OK byter texten mot föregående / paus / nästa.
 */
beforeEach(() => {
  __resetScopedStorage()
  __setTvModeForTests(true)
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
  slot = document.createElement('div')
  slot.setAttribute('data-tv-corner-slot', '')
  document.body.appendChild(slot)
})
afterEach(() => { vi.useRealTimers(); cleanup(); slot.remove(); __setTvModeForTests(false); _setClientFactoryForTest(null); _resetPlayerForTest() })

async function start() {
  render(<GlobalMiniPlayer />)
  musicPlayer.play([track('1'), track('2'), track('3')], 0)
  await flush()
}

describe('the now-playing sign in the clock corner', () => {
  it('takes the corner slot with song and artist, no cover, and the bottom indicator stays away', async () => {
    await start()
    const sign = screen.getByTestId('music-corner-sign')
    expect(slot.contains(sign)).toBe(true)
    expect(sign.textContent).toContain('Song 1')
    expect(sign.querySelector('img')).toBeNull()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
    expect(screen.getByTestId('music-corner-progress')).toBeTruthy()
  })

  it('the progress fill moves with a transform, not a width (a width write every tick re-laid out the TV home behind it, Mi Box 2026-12-18)', async () => {
    await start()
    const fill = screen.getByTestId('music-corner-progress').firstElementChild as HTMLElement
    expect(fill.style.width).toBe('100%')
    expect(fill.style.transform).toMatch(/^scaleX\(/)
    expect(fill.style.transformOrigin).toBe('left center')
  })

  it('draws its text like the clock beside it: pure white, no shadow and the page\'s own typeface', async () => {
    // Klockan (värdens tv-clock.tsx) har text-white, ingen textskugga och ärver sidans typsnitt.
    // Skylten byter plats med den, så minsta avvikelse syns som "annan font" (Jerry, Mi Box 2026-12-19).
    await start()
    const sign = screen.getByTestId('music-corner-sign')
    expect(sign.style.textShadow).toBe('')
    expect(sign.style.fontFamily).toBe('')
    expect(sign.style.color).toMatch(/^(#fff|rgb\(255, 255, 255\))$/)
  })

  it('the first line starts on the clock\'s line: the focus padding is pulled back on top as on the right', async () => {
    // Fokusytans luft (8 px upptill, 14 till höger) får inte flytta texten från klockans plats.
    await start()
    const text = screen.getByTestId('music-corner-text')
    expect(text.style.paddingTop).toBe('8px')
    expect(text.style.marginTop).toBe('-8px')
    expect(text.style.paddingRight).toBe('14px')
    expect(text.style.marginRight).toBe('-14px')
  })

  it('uses exactly the clock\'s type sizes: 13 and 11 units, real pixels on the desktop and TV units on TV', () => {
    // Klockan (värdens tv-clock.tsx): rad 1 0.8125rem / calc(13 * var(--tv-u)), rad 2 0.6875rem / calc(11 * var(--tv-u)).
    // Ett uttryck för båda: utan --tv-u (skrivbordet) är enheten 1/16 rem = 1 px.
    expect(CORNER_TITLE_FONT).toBe('calc(13 * var(--tv-u, 0.0625rem))')
    expect(CORNER_SUB_FONT).toBe('calc(11 * var(--tv-u, 0.0625rem))')
    expect(cornerSignSizes(true)).toEqual({ button: 52, icon: 24, minWidth: 230, maxWidth: 340 })
    expect(cornerSignSizes(false)).toEqual({ button: 34, icon: 16, minWidth: 150, maxWidth: 220 })
  })

  it('without a corner slot (pages with no clock) nothing is shown — the clock corner is its only place', async () => {
    slot.remove()
    await start()
    expect(screen.queryByTestId('music-corner-sign')).toBeNull()
    expect(screen.queryByTestId('music-global-mini')).toBeNull()
  })

  it('the text is one remote stop that leads down to the hero and does not mirror into it', async () => {
    await start()
    const text = screen.getByTestId('music-corner-text')
    expect(text.hasAttribute('data-corner-entry')).toBe(true)
    expect(text.getAttribute('data-f-down')).toContain('[data-zone="hero-buttons"]')
    expect(text.hasAttribute('data-tv-no-mirror')).toBe(true)
    expect(text.closest('[aria-hidden="true"]')).toBeNull()
  })

  it('left from the sign goes back to the menu item beside the corner, in text and in controls', async () => {
    // Granskning i TV-storlek 2026-12-14: geometrin räckte inte — i den
    // rullande menystilen har raden inget slut. Vägen är därför uttalad.
    await start()
    expect(screen.getByTestId('music-corner-text').getAttribute('data-f-left')).toBe('[data-quick-menu] [data-qm-from-corner]')
    fireEvent.click(screen.getByTestId('music-corner-text'))
    await flush()
    expect(screen.getByTestId('music-corner-prev').getAttribute('data-f-left')).toBe('[data-quick-menu] [data-qm-from-corner]')
    expect(screen.getByTestId('music-corner-toggle').getAttribute('data-f-left')).toBeNull()
  })

  it('Right at the sign\'s right edge does nothing: on the text and on Next, but Play still steps to Next', async () => {
    // Skylten står längst till höger. Motorns ▸ hittade annars närmaste stopp långt ner på sidan (Jerry, Mi Box 2026-12-19).
    await start()
    const press = (id: string) => {
      const ev = new KeyboardEvent('keydown', { key: 'ArrowRight', bubbles: true, cancelable: true })
      let reachedWindow = false
      const onWin = () => { reachedWindow = true }
      window.addEventListener('keydown', onWin)
      try { act(() => { screen.getByTestId(id).dispatchEvent(ev) }) } finally { window.removeEventListener('keydown', onWin) }
      return { stopped: ev.defaultPrevented, reachedWindow }
    }
    expect(press('music-corner-text')).toEqual({ stopped: true, reachedWindow: false })
    fireEvent.click(screen.getByTestId('music-corner-text'))
    expect(press('music-corner-next')).toEqual({ stopped: true, reachedWindow: false })
    expect(press('music-corner-toggle')).toEqual({ stopped: false, reachedWindow: true })
    expect(press('music-corner-prev')).toEqual({ stopped: false, reachedWindow: true })
  })

  it('the three buttons stand together against the right edge, not spread over the text\'s width', async () => {
    await start()
    fireEvent.click(screen.getByTestId('music-corner-text'))
    const row = screen.getByTestId('music-corner-toggle').parentElement as HTMLElement
    expect(row.style.justifyContent).toBe('flex-end')
    expect(CORNER_CONTROL_GAP).toBe('calc(10 * var(--tv-u, 0.0625rem))')
  })

  it('Up on the sign does nothing, like the menu row beside it (the top edge would open the side menu)', async () => {
    await start()
    const ev = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true })
    let reachedWindow = false
    const onWin = () => { reachedWindow = true }
    window.addEventListener('keydown', onWin)
    try {
      act(() => { screen.getByTestId('music-corner-text').dispatchEvent(ev) })
      expect(ev.defaultPrevented).toBe(true)
      expect(reachedWindow).toBe(false)
    } finally { window.removeEventListener('keydown', onWin) }
  })

  it('OK swaps the text for previous / pause / next with focus on pause, and hides the time line', async () => {
    await start()
    fireEvent.click(screen.getByTestId('music-corner-text'))
    await flush()
    expect(screen.getByTestId('music-corner-prev')).toBeTruthy()
    expect(screen.getByTestId('music-corner-next')).toBeTruthy()
    expect(document.activeElement).toBe(screen.getByTestId('music-corner-toggle'))
    expect(screen.queryByTestId('music-corner-progress')).toBeNull()
    // Texten ligger kvar som breddmall men är inte längre ett fjärrstopp.
    expect(screen.getByTestId('music-corner-text').closest('[aria-hidden="true"]')).not.toBeNull()
  })

  it('pause keeps the controls up and the sign stays while paused', async () => {
    await start()
    fireEvent.click(screen.getByTestId('music-corner-text'))
    await flush()
    fireEvent.click(screen.getByTestId('music-corner-toggle'))
    await flush()
    expect(getPlayerSnapshot().playing).toBe(false)
    expect(screen.getByTestId('music-corner-toggle')).toBeTruthy()
    expect(screen.getByTestId('music-corner-sign')).toBeTruthy()
  })

  it('next switches straight back to the text with the new song, focus on the text', async () => {
    await start()
    fireEvent.click(screen.getByTestId('music-corner-text'))
    await flush()
    fireEvent.click(screen.getByTestId('music-corner-next'))
    await flush()
    expect(screen.queryByTestId('music-corner-next')).toBeNull()
    expect(screen.getByTestId('music-corner-sign').textContent).toContain('Song 2')
    expect(document.activeElement).toBe(screen.getByTestId('music-corner-text'))
  })

  it('after focus leaves the controls the text returns a few seconds later, without pulling focus back', async () => {
    await start()
    fireEvent.click(screen.getByTestId('music-corner-text'))
    await flush()
    vi.useFakeTimers()
    const elsewhere = document.createElement('button')
    document.body.appendChild(elsewhere)
    try {
      act(() => { elsewhere.focus() })
      act(() => { vi.advanceTimersByTime(CORNER_SIGN_REST_MS - 100) })
      expect(screen.queryByTestId('music-corner-toggle')).not.toBeNull()
      act(() => { vi.advanceTimersByTime(200) })
      expect(screen.queryByTestId('music-corner-toggle')).toBeNull()
      expect(document.activeElement).toBe(elsewhere)
    } finally { elsewhere.remove() }
  })

  it('the song text is back at most 3 s after the last press, also when focus never leaves (mouse, finger)', async () => {
    await start()
    fireEvent.click(screen.getByTestId('music-corner-text'))
    await flush()
    vi.useFakeTimers()
    expect(CORNER_SIGN_REST_MS).toBeLessThanOrEqual(3000)
    // Ett tryck på paus räknar om tiden.
    act(() => { vi.advanceTimersByTime(2000) })
    fireEvent.click(screen.getByTestId('music-corner-toggle'))
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.queryByTestId('music-corner-toggle')).not.toBeNull()
    act(() => { vi.advanceTimersByTime(1100) })
    expect(screen.queryByTestId('music-corner-toggle')).toBeNull()
    expect(screen.getByTestId('music-corner-text')).toBeTruthy()
  })

  it('the sign leaves the corner when the queue is closed', async () => {
    await start()
    act(() => { musicPlayer.stop() })
    await flush()
    expect(slot.childElementCount).toBe(0)
  })
  it('a held OK does not act twice: the repeat that lands on pause after the swap is ignored', async () => {
    await start()
    fireEvent.keyDown(screen.getByTestId('music-corner-text'), { key: 'Enter' })
    await flush()
    const toggle = screen.getByTestId('music-corner-toggle')
    fireEvent.keyDown(toggle, { key: 'Enter', repeat: true })
    await flush()
    expect(getPlayerSnapshot().playing).toBe(true)
    // Ett nytt, eget tryck gäller som vanligt.
    fireEvent.keyDown(toggle, { key: 'Enter' })
    await flush()
    expect(getPlayerSnapshot().playing).toBe(false)
  })
  it('is a remote stop only while focus is inside it, so arrows from the page content never land on it by geometry', async () => {
    await start()
    const text = () => screen.getByTestId('music-corner-text')
    expect(text().hasAttribute('data-f')).toBe(false)
    act(() => { text().focus() })
    expect(text().hasAttribute('data-f')).toBe(true)
    const elsewhere = document.createElement('button')
    document.body.appendChild(elsewhere)
    try {
      act(() => { elsewhere.focus() })
      expect(text().hasAttribute('data-f')).toBe(false)
    } finally { elsewhere.remove() }
  })

  it('a corner slot that is hidden is not used', async () => {
    const hidden = document.createElement('div')
    hidden.setAttribute('aria-hidden', 'true')
    slot.remove()
    hidden.appendChild(slot)
    document.body.appendChild(hidden)
    try {
      await start()
      expect(screen.queryByTestId('music-corner-sign')).toBeNull()
      expect(screen.queryByTestId('music-global-mini')).toBeNull()
    } finally { hidden.remove() }
  })

  it('page changes that do not touch the corner slot never force a style read (scrolling stayed jerky on Mi Box, Jerry 2026-12-18)', async () => {
    await start()
    expect(screen.getByTestId('music-corner-sign')).toBeTruthy()
    const spy = vi.spyOn(window, 'getComputedStyle')
    try {
      await act(async () => {
        for (let i = 0; i < 5; i++) document.body.appendChild(document.createElement('div'))
        await new Promise((r) => setTimeout(r, 250))
      })
      expect(spy).not.toHaveBeenCalled()
      expect(screen.getByTestId('music-corner-sign')).toBeTruthy()
    } finally { spy.mockRestore() }
  })

  it('a corner slot that appears is taken at once, not a beat later', async () => {
    slot.remove()
    await start()
    expect(screen.queryByTestId('music-corner-sign')).toBeNull()
    // Väl under de 200 ms som den gamla strypningen väntade före första läsningen.
    await act(async () => { document.body.appendChild(slot); await new Promise((r) => setTimeout(r, 20)) })
    expect(screen.getByTestId('music-corner-sign')).toBeTruthy()
  })

  it('if the sign goes away while it has focus, focus moves to the menu item beside it', async () => {
    const nav = document.createElement('nav')
    nav.setAttribute('data-quick-menu', '')
    const item = document.createElement('button')
    item.setAttribute('data-qm-from-corner', '')
    nav.appendChild(item)
    document.body.appendChild(nav)
    try {
      await start()
      act(() => { screen.getByTestId('music-corner-text').focus() })
      act(() => { musicPlayer.stop() })
      await flush()
      expect(document.activeElement).toBe(item)
    } finally { nav.remove() }
  })
  it('the stop mark is on the element before the focus event reaches the app (the focus ring follows on arrival)', async () => {
    // Granskning i TV-storlek 2026-12-14: ringen stod kvar på menyposten, för
    // märket kom först med nästa rendering — efter att appens lyssnare kört.
    await start()
    const text = screen.getByTestId('music-corner-text')
    let seen: boolean | null = null
    const onWin = (e: Event) => { seen = (e.target as HTMLElement).hasAttribute('data-f') }
    window.addEventListener('focusin', onWin)
    try {
      text.focus()
      expect(seen).toBe(true)
    } finally { window.removeEventListener('focusin', onWin) }
    await flush()
  })

  describe('with a mouse on the desktop (Jerry 2026-12-17: "man måste vara precis under knapparna")', () => {
    beforeEach(() => { __setTvModeForTests(false) })

    it('the mouse over the sign makes its buttons stops at once, so the hover lands on them', async () => {
      await start()
      const sign = screen.getByTestId('music-corner-sign')
      expect(screen.getByTestId('music-corner-text').hasAttribute('data-f')).toBe(false)
      fireEvent.pointerEnter(sign)
      expect(screen.getByTestId('music-corner-text').hasAttribute('data-f')).toBe(true)
      fireEvent.pointerLeave(sign)
      expect(screen.getByTestId('music-corner-text').hasAttribute('data-f')).toBe(false)
    })

    it('a click anywhere on the sign opens the buttons, not just on the song name', async () => {
      await start()
      fireEvent.click(screen.getByTestId('music-corner-progress'))
      await flush()
      expect(screen.queryByTestId('music-corner-toggle')).not.toBeNull()
    })

    it('the buttons stay while the mouse rests on them, and the text is back a few seconds after it leaves', async () => {
      await start()
      const sign = screen.getByTestId('music-corner-sign')
      fireEvent.pointerEnter(sign)
      fireEvent.click(screen.getByTestId('music-corner-text'))
      await flush()
      vi.useFakeTimers()
      act(() => { vi.advanceTimersByTime(CORNER_SIGN_REST_MS * 3) })
      expect(screen.queryByTestId('music-corner-toggle')).not.toBeNull()
      fireEvent.pointerLeave(sign)
      act(() => { vi.advanceTimersByTime(CORNER_SIGN_REST_MS + 50) })
      expect(screen.queryByTestId('music-corner-toggle')).toBeNull()
    })
  })

  it('a slot whose page is hidden (a film plays over it) is not used, and the sign comes back when the page does', async () => {
    const page = document.createElement('div')
    page.appendChild(slot)
    document.body.appendChild(page)
    await start()
    expect(slot.querySelector('[data-testid="music-corner-sign"]')).not.toBeNull()
    page.style.display = 'none'
    await act(async () => { await new Promise((r) => setTimeout(r, 1300)) })
    expect(slot.querySelector('[data-testid="music-corner-sign"]')).toBeNull()
    page.style.display = ''
    await act(async () => { await new Promise((r) => setTimeout(r, 1300)) })
    expect(slot.querySelector('[data-testid="music-corner-sign"]')).not.toBeNull()
    page.remove()
  })

  it('the push below the Mac title bar is measured from the slot, so it never grows while the page is hidden', async () => {
    ;(window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ = true
    try {
      // Platsen ligger 10 px från överkanten; skylten ska skjutas ner 20 px, en gång.
      slot.getBoundingClientRect = () => ({ top: 10, bottom: 50, left: 0, right: 100, width: 100, height: 40, x: 0, y: 10, toJSON() {} }) as DOMRect
      await start()
      const sign = screen.getByTestId('music-corner-sign')
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
      expect(sign.style.top).toBe('20px')
      // Dold sida: platsen mäts till noll — ingen ny knuff.
      slot.getBoundingClientRect = () => ({ top: 0, bottom: 0, left: 0, right: 0, width: 0, height: 0, x: 0, y: 0, toJSON() {} }) as DOMRect
      window.dispatchEvent(new Event('resize'))
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
      expect(sign.style.top).toBe('20px')
    } finally { delete (window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ }
  })

  it('a slot measured while the page is scrolled never pushes the sign further than the title bar, and scrolling back restores it', async () => {
    ;(window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ = true
    const rect = (top: number) => ({ top, bottom: top + 40, left: 0, right: 100, width: 100, height: 40, x: 0, y: top, toJSON() {} }) as DOMRect
    try {
      // Sidan är nedrullad 500 px när skylten kommer till: platsen ligger ovanför fönstret.
      slot.getBoundingClientRect = () => rect(-500)
      await start()
      const sign = screen.getByTestId('music-corner-sign')
      await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
      // Knuffen var 530 px och låg kvar när sidan rullades upp (Jerry 2026-12-19: skylten mitt i bilden).
      expect(sign.style.top).toBe('30px')
      // Tillbaka i toppen: platsen står 10 px ner, och en rullning räcker för ny mätning.
      slot.getBoundingClientRect = () => rect(10)
      document.dispatchEvent(new Event('scroll'))
      await act(async () => { await new Promise((r) => setTimeout(r, 40)) })
      expect(sign.style.top).toBe('20px')
    } finally { delete (window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__ }
  })
})
