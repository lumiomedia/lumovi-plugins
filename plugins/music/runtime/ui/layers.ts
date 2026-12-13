import { useCallback, useEffect, useRef } from 'react'

const BACK_KEYS = new Set(['Escape', 'Backspace', 'GoBack', 'BrowserBack'])
/** Värdens Android-brygga ber om menyn när den inte ser en öppen yta (se Live TV:s skal). */
const HOST_OPEN_MENU_EVENT = 'lumio-tv-open-menu'

/**
 * Musiksidans lagerstack: Bakåt stänger översta lagret (ark → kö → Spelas nu →
 * undersida). Utan lager rörs inte tangenten — då är det värdens Bakåt, som
 * lämnar sidan.
 */
export function useLayers(rootRef: { current: HTMLElement | null }) {
  const layers = useRef<Array<() => void>>([])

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
      // Värdens egna paneler (glasmenyn, tangentbordet) stänger sig själva.
      if (target?.closest?.('[data-panel-root]') && !rootRef.current?.contains(target)) return
      if (layers.current.length === 0) return
      event.preventDefault()
      event.stopPropagation()
      closeTop()
    }
    const onOpenMenu = (event: Event) => {
      if (layers.current.length === 0) return
      const root = rootRef.current
      if (!root || !root.isConnected) return
      event.stopImmediatePropagation()
      closeTop()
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
