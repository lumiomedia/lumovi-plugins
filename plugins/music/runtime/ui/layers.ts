import { useCallback, useEffect, useRef } from 'react'

const BACK_KEYS = new Set(['Escape', 'Backspace', 'GoBack', 'BrowserBack'])
/** Värdens Android-brygga ber om menyn när den inte ser en öppen yta (se Live TV:s skal). */
const HOST_OPEN_MENU_EVENT = 'lumio-tv-open-menu'

/**
 * Musiksidans lagerstack: Bakåt stänger översta lagret (ark → kö → Spelas nu →
 * undersida). Utan lager rörs inte tangenten utanför TV — då är det värdens
 * Bakåt, som lämnar sidan.
 *
 * PÅ TV LÄMNAR BAKÅT SIDAN SJÄLV (`onRootBack`). Värdens fokusmotor flyttar
 * annars fokus till sidomenyn, och Android-bryggan ber om menyn
 * (`lumio-tv-open-menu`) när den inte ser en öppen yta — Bakåt öppnade alltså
 * sidomenyn i stället för att gå tillbaka dit man kom ifrån (Jerry 2026-12-13).
 * Regeln: Bakåt backar hela vägen; sidomenyn hör till vänsterpilen vid kanten.
 */
export function useLayers(rootRef: { current: HTMLElement | null }, onRootBack?: () => void) {
  const layers = useRef<Array<() => void>>([])
  const rootBack = useRef(onRootBack)
  rootBack.current = onRootBack

  const pushLayer = useCallback((close: () => void) => {
    layers.current.push(close)
    return () => { layers.current = layers.current.filter((c) => c !== close) }
  }, [])

  useEffect(() => {
    const closeTop = (): boolean => {
      const top = layers.current[layers.current.length - 1]
      if (!top) return false
      top()
      return true
    }
    const onKey = (event: KeyboardEvent) => {
      if (!BACK_KEYS.has(event.key)) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA') && event.key === 'Backspace') return
      // Ett fält som är öppet för skrivning (TV, tv-text-gate.ts) tar Bakåt själv.
      if (target?.closest?.('[data-editing="1"]')) return
      // Värdens egna paneler (glasmenyn, tangentbordet) stänger sig själva.
      if (target?.closest?.('[data-panel-root]') && !rootRef.current?.contains(target)) return
      // Musikens meny (ramen) har sitt eget Tillbaka; samma tryck får inte
      // också stänga ett lager eller gå ut via sidan (music-frame.tsx).
      if (target?.closest?.('[data-music-frame]')) return
      if (layers.current.length === 0 && !rootBack.current) return
      event.preventDefault()
      event.stopPropagation()
      if (!closeTop()) rootBack.current?.()
    }
    const onOpenMenu = (event: Event) => {
      // Android-fjärrens Bakåt med ett fält öppet: stäng fältet (tangentbordet), inget mer.
      const active = typeof document !== 'undefined' ? document.activeElement : null
      if (active instanceof HTMLElement && active.getAttribute('data-editing') === '1' && rootRef.current?.contains(active)) {
        event.stopImmediatePropagation()
        active.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
        return
      }
      if (layers.current.length === 0 && !rootBack.current) return
      const root = rootRef.current
      if (!root || !root.isConnected) return
      event.stopImmediatePropagation()
      if (!closeTop()) rootBack.current?.()
    }
    window.addEventListener('keydown', onKey, true)
    window.addEventListener(HOST_OPEN_MENU_EVENT, onOpenMenu, true)
    return () => {
      window.removeEventListener('keydown', onKey, true)
      window.removeEventListener(HOST_OPEN_MENU_EVENT, onOpenMenu, true)
    }
  }, [rootRef])

  return { pushLayer }
}
