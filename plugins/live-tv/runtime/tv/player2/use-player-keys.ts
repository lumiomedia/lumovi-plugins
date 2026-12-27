'use client'

import { useCallback, useEffect, useRef, useState, type MutableRefObject } from 'react'
import { TV_HOLD_MS } from '@/lib/plugin-sdk'
import { NAV_INITIAL, navReconcile, navReduce, type NavCtx, type NavEffect, type NavKey, type NavState } from './player-nav'

const KEYS: Record<string, NavKey> = {
  ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  Enter: 'ok',
  Escape: 'back', Backspace: 'back', GoBack: 'back', BrowserBack: 'back',
  ChannelUp: 'chUp', PageUp: 'chUp', ChannelDown: 'chDown', PageDown: 'chDown',
}

/** Hållen vänster/höger hoppar högst så här ofta (Android skickar ett hållet tryck som upprepade keydown). */
const SEEK_REPEAT_MS = 250

function isTyping(target: EventTarget | null): boolean {
  return target instanceof HTMLElement && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)
}

/**
 * Fjärrens tangenter för nya spelaren på TV. Lyssnar i fångstfasen på
 * `window` och stoppar tangenterna den tar (`stopImmediatePropagation`, som
 * den gamla kromen): appens fokusmotor och vyn bakom spelaren får dem aldrig.
 * Själva reglerna bor i `navReduce`; här finns bara det som har med tid att
 * göra — håll OK, upprepade tryck och att kontrollerna göms.
 */
export function usePlayerKeys(a: {
  /** Falskt medan PIN-rutan eller glasmenyn ligger ovanpå: då rörs inga tangenter. */
  enabled: boolean
  /** Det som ritas just nu; fylls av kromen varje rendering. */
  ctxRef: MutableRefObject<NavCtx>
  onEffect(effect: NavEffect): void
  /** OK hållen på Paus: alternativmenyn. */
  onHoldOk(): void
  /** Kontrollerna göms efter så här lång tid utan tangent. 0 = aldrig. */
  hideMs: number
  /** Får första tjing på varje tangent; sant = tangenten är förbrukad (skärm av väcks). */
  intercept?(): boolean
  /** Piltangenter som bär ett eget hållkommando (inställningen Remote): deras korta tryck avgörs vid släpp. */
  holdKeys?(): readonly string[]
  initial?: NavState
}): { nav: NavState; setNav(next: NavState): void; dispatch(key: NavKey): void; poke(): void } {
  const [nav, setNavState] = useState<NavState>(a.initial ?? NAV_INITIAL)
  const navRef = useRef(nav)
  const live = useRef(a)
  live.current = a
  /** Räknas upp vid varje tangent: göm-klockan börjar om. */
  const [activity, setActivity] = useState(0)

  const setNav = useCallback((next: NavState) => { navRef.current = next; setNavState(next) }, [])
  const dispatch = useCallback((key: NavKey) => {
    const { state, effects } = navReduce(navRef.current, key, live.current.ctxRef.current)
    navRef.current = state
    setNavState(state)
    setActivity((n) => n + 1)
    for (const effect of effects) live.current.onEffect(effect)
  }, [])

  useEffect(() => {
    let holdTimer: ReturnType<typeof setTimeout> | null = null
    /** OK trycktes ned på Paus och väntar på släpp eller håll. */
    let okDown = false
    let lastSeek = 0
    /** Pil med eget hållkommando som väntar på släpp. */
    let heldArrow: { key: string; at: number } | null = null
    const clearHold = () => { if (holdTimer) clearTimeout(holdTimer); holdTimer = null }

    const onKeyDown = (event: KeyboardEvent) => {
      const key = KEYS[event.key]
      if (!key || !live.current.enabled || isTyping(event.target)) return
      // Felskärmens knappar (player-error-actions.tsx) äger sina tangenter.
      if (event.target instanceof Element && event.target.closest('[data-player-error]')) return
      // Ett kanalnummer skrivs: OK bekräftar det i skalet (tv-shell.tsx).
      if (key === 'ok' && document.querySelector('[data-testid="zap-digits"]')) return
      event.preventDefault()
      event.stopImmediatePropagation()
      if (live.current.intercept?.()) return
      const s = navRef.current
      if (key === 'ok') {
        if (event.repeat) return
        // Paus bär alternativmenyn på håll: trycket avgörs först vid släpp.
        if (s.mode === 'controls' && s.focus === 'pause') {
          okDown = true
          clearHold()
          holdTimer = setTimeout(() => { holdTimer = null; okDown = false; live.current.onHoldOk() }, TV_HOLD_MS)
          return
        }
        dispatch('ok')
        return
      }
      // Pilen bär ett eget hållkommando: skalet kör det efter TV_HOLD_MS. Det korta
      // trycket får därför vänta på släppet — annars zappade eller spolade varje håll.
      if ((key === 'up' || key === 'down' || key === 'left' || key === 'right') && live.current.holdKeys?.().includes(event.key)) {
        if (!event.repeat) heldArrow = { key: event.key, at: Date.now() }
        return
      }
      if (key === 'left' || key === 'right') {
        const seeking = s.mode === 'off' || s.mode === 'zap' || s.mode === 'timeline'
        if (seeking && event.repeat && Date.now() - lastSeek < SEEK_REPEAT_MS) return
        if (seeking) lastSeek = Date.now()
      }
      dispatch(key)
    }
    const onKeyUp = (event: KeyboardEvent) => {
      if (heldArrow && heldArrow.key === event.key) {
        const tapped = Date.now() - heldArrow.at < TV_HOLD_MS
        heldArrow = null
        const arrow = KEYS[event.key]
        if (tapped && arrow && live.current.enabled) dispatch(arrow)
        return
      }
      if (KEYS[event.key] !== 'ok' || !okDown) return
      okDown = false
      clearHold()
      if (live.current.enabled) dispatch('ok')
    }
    window.addEventListener('keydown', onKeyDown, true)
    window.addEventListener('keyup', onKeyUp, true)
    return () => {
      clearHold()
      window.removeEventListener('keydown', onKeyDown, true)
      window.removeEventListener('keyup', onKeyUp, true)
    }
  }, [dispatch])

  // Kontrollerna och tidslinjen göms av sig själva; listor står kvar tills man stänger dem.
  useEffect(() => {
    if (a.hideMs <= 0 || !a.enabled) return
    if (nav.mode !== 'controls' && nav.mode !== 'timeline') return
    const timer = setTimeout(() => { if (navRef.current.mode === 'controls' || navRef.current.mode === 'timeline') setNav({ ...navRef.current, mode: 'off' }) }, a.hideMs)
    return () => clearTimeout(timer)
  }, [nav.mode, activity, a.hideMs, a.enabled, setNav])

  // Jämka mot det som ritas: en knapp som försvann (Go live) lämnar fokus till Paus.
  useEffect(() => {
    const next = navReconcile(navRef.current, a.ctxRef.current)
    if (next !== navRef.current) setNav(next)
  })

  const poke = useCallback(() => setActivity((n) => n + 1), [])
  return { nav, setNav, dispatch, poke }
}
