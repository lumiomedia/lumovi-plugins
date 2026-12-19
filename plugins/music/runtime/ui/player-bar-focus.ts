import { useEffect, useLayoutEffect, type RefObject } from 'react'

/*
  SPELAREN SOM FOKUSMÅL PÅ TV (Jerry 2026-12-19). Bottenlisten bär
  data-music-mini-bar både på TV:n och i desktop-appens TV-läge (där den
  ligger i en egen docka i <body>), så väljarna utgår från den.
*/
export const PLAYER_BAR = '[data-music-mini-bar]'
export const PLAYER_TOGGLE = `${PLAYER_BAR} [data-testid="music-mini-toggle"]`
export const byTestId = (id: string) => `[data-testid="${id}"]`
/** Så länge ▾ hålls innan fokus hoppar ner till spelaren. */
export const HOLD_DOWN_MS = 2000

const visible = (el: HTMLElement) => el.isConnected && el.getClientRects().length > 0

/**
 * ▴ från spelaren går till `target` när fokus kom in i spelaren inifrån `from`;
 * annars bestämmer geometrin som vanligt. Rör bara sitt eget värde, så två
 * sidor ovanpå varandra inte suddar ut varandras.
 */
export function usePlayerUpTo(on: boolean, target: string, from: string) {
  useEffect(() => {
    if (!on) return
    let last: Element | null = null
    const stations = () => [...document.querySelectorAll<HTMLElement>(`${PLAYER_BAR} [data-f]`)]
    const onFocusIn = (e: FocusEvent) => {
      const el = e.target instanceof HTMLElement ? e.target : null
      const prev = last
      last = el
      if (!el?.closest(PLAYER_BAR) || prev?.closest(PLAYER_BAR)) return
      const ours = !!prev?.closest(from)
      for (const c of stations()) {
        if (ours) c.setAttribute('data-f-up', target)
        else if (c.getAttribute('data-f-up') === target) c.removeAttribute('data-f-up')
      }
    }
    document.addEventListener('focusin', onFocusIn)
    return () => {
      document.removeEventListener('focusin', onFocusIn)
      for (const c of stations()) if (c.getAttribute('data-f-up') === target) c.removeAttribute('data-f-up')
    }
  }, [on, target, from])
}

/** Kedjar radens stationer: ◂/▸ till grannen, ▾ till `down`. Stationer utan testid hoppas över. */
export function chainRow(row: HTMLElement, down: string | null) {
  const items = [...row.querySelectorAll<HTMLElement>('[data-f][data-testid]')]
  items.forEach((el, i) => {
    const prev = items[i - 1]
    const next = items[i + 1]
    if (prev) el.setAttribute('data-f-left', byTestId(prev.dataset.testid!)); else el.removeAttribute('data-f-left')
    if (next) el.setAttribute('data-f-right', byTestId(next.dataset.testid!)); else el.removeAttribute('data-f-right')
    if (down) el.setAttribute('data-f-down', down); else el.removeAttribute('data-f-down')
  })
}

/**
 * Håller raden kedjad: efter varje rendering, och när en knapp byts ut inne i
 * raden (nedladdningsknappen byter skepnad utan att sidan renderas om).
 */
export function useChainedRow(ref: RefObject<HTMLElement | null>, on: boolean, down: string | null) {
  useLayoutEffect(() => {
    const row = ref.current
    if (!on || !row) return
    chainRow(row, down)
    if (typeof MutationObserver === 'undefined') return
    const observer = new MutationObserver(() => chainRow(row, down))
    observer.observe(row, { childList: true, subtree: true, attributeFilter: ['data-testid'] })
    return () => observer.disconnect()
  })
}

/**
 * Hållen ▾ i två sekunder: fokus hoppar ner till spelarens Spela/Pausa
 * (Jerry 2026-12-19: "om man håller nere neråt-knappen, så hoppar den ner till
 * playern efter 2 s"). Lyssnar i capture före värdens fokusmotor; efter hoppet
 * äts resten av upprepningarna tills knappen släpps.
 */
export function useHoldDownToPlayer(on: boolean, now: () => number = () => Date.now()) {
  useEffect(() => {
    if (!on) return
    let start: number | null = null
    let jumped = false
    const onDown = (e: KeyboardEvent) => {
      if (e.key !== 'ArrowDown') return
      if (!e.repeat || start === null) { start = now(); jumped = false; return }
      if (jumped) { e.preventDefault(); e.stopPropagation(); return }
      if (now() - start < HOLD_DOWN_MS) return
      const active = document.activeElement
      if (active instanceof Element && active.closest(PLAYER_BAR)) return
      const toggle = [...document.querySelectorAll<HTMLElement>(PLAYER_TOGGLE)].find(visible)
      if (!toggle) return
      e.preventDefault()
      e.stopPropagation()
      jumped = true
      toggle.focus({ preventScroll: true })
    }
    const onUp = (e: KeyboardEvent) => { if (e.key === 'ArrowDown') { start = null; jumped = false } }
    window.addEventListener('keydown', onDown, true)
    window.addEventListener('keyup', onUp, true)
    return () => { window.removeEventListener('keydown', onDown, true); window.removeEventListener('keyup', onUp, true) }
  }, [on, now])
}
