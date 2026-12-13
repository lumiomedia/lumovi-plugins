import { useEffect, useState } from 'react'

/**
 * Appens synläge (Moviefinder docs/2026-11-28-stor-text-synlage-design.md).
 *
 * Appen märker `<html data-large-text="1">` och lägger synlägets extra
 * textskala i `--lt-text`. Pluginet delar DOM med appen, så det läses härifrån
 * utan SDK-ändring. Telefongrenens mått står i äkta px (mobile-tokens.ts) och
 * följer därför inte appens rem-skala av sig själv — `lt()` gör det åt dem.
 */
export interface LargeText {
  active: boolean
  textScale: number
}

const OFF: LargeText = { active: false, textScale: 1 }

function read(): LargeText {
  if (typeof document === 'undefined') return OFF
  const root = document.documentElement
  if (root.dataset.largeText !== '1') return OFF
  const raw = parseFloat(root.style.getPropertyValue('--lt-text'))
  return { active: true, textScale: Number.isFinite(raw) && raw > 0 ? raw : 1 }
}

export function useLargeText(): LargeText {
  const [state, setState] = useState<LargeText>(read)
  useEffect(() => {
    const update = () => {
      const next = read()
      setState((prev) => (prev.active === next.active && prev.textScale === next.textScale ? prev : next))
    }
    update()
    const observer = new MutationObserver(update)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['data-large-text', 'style'] })
    return () => observer.disconnect()
  }, [])
  return state
}

/** En px-storlek i synläget: skalad och avrundad; oförändrad annars. */
export function lt(px: number, state: LargeText): number {
  return state.active ? Math.round(px * state.textScale) : px
}
