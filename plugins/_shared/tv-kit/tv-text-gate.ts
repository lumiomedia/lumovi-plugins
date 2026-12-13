import { useEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type RefObject } from 'react'

const BACK_KEYS = new Set(['Escape', 'GoBack', 'BrowserBack'])

/** Märket lagerstacken (layers.ts) läser: Bakåt i ett öppet fält stänger fältet, inte sidan. */
export const EDITING_ATTR = 'data-editing'

type InputMode = 'none' | 'text' | 'url' | 'search' | 'email' | 'numeric' | 'tel' | 'decimal'

export interface TextGateProps {
  ref: RefObject<HTMLInputElement | null>
  readOnly?: boolean
  inputMode?: InputMode
  onKeyDown?: (e: KeyboardEvent<HTMLInputElement>) => void
  onBlur?: (e: FocusEvent<HTMLInputElement>) => void
  onClick?: () => void
  [EDITING_ATTR]?: '1'
}

/**
 * TEXTFÄLT PÅ TV: TANGENTBORDET KOMMER PÅ OK, INTE PÅ FOKUS (Jerry, Mi Box
 * 2026-12-13: "varje gång jag försöker hoppa mellan textfälten startar den
 * tangentbordet").
 *
 * Android visar skärmtangentbordet så fort ett skrivbart fält får fokus. Ett
 * fält som inte går att skriva i gör det inte. På TV är fältet därför
 * skrivskyddat (och `inputmode="none"`) tills OK trycks på det; då öppnas det,
 * och det stängs igen av OK/Klar, Bakåt eller när fokus lämnar det. Stängt
 * släpper fältet pilarna orörda, så fokus går vidare till nästa fält eller knapp.
 *
 * Utanför TV är fältet ett vanligt fält.
 */
export function useTvTextGate(tv: boolean, inputMode?: InputMode): TextGateProps {
  const ref = useRef<HTMLInputElement | null>(null)
  const [editing, setEditing] = useState(false)
  // Fältet har redan fokus när det öppnas, och Android höjer bara
  // tangentbordet vid ett fokusbyte: släpp och ta fokus igen.
  const raising = useRef(false)
  useEffect(() => {
    const el = ref.current
    if (!tv || !editing || !el || typeof document === 'undefined' || document.activeElement !== el) return
    raising.current = true
    try { el.blur(); el.focus({ preventScroll: true }) } finally { raising.current = false }
  }, [tv, editing])

  if (!tv) return { ref, ...(inputMode ? { inputMode } : {}) }
  return {
    ref,
    readOnly: !editing,
    inputMode: editing ? (inputMode ?? 'text') : 'none',
    ...(editing ? { [EDITING_ATTR]: '1' as const } : {}),
    onKeyDown: (e) => {
      if (!editing) {
        if (e.key !== 'Enter') return
        e.preventDefault()
        e.stopPropagation()
        setEditing(true)
        return
      }
      if (e.key === 'Enter' || BACK_KEYS.has(e.key)) {
        e.preventDefault()
        e.stopPropagation()
        setEditing(false)
        return
      }
      // Medan man skriver flyttar vänster/höger markören, inte fokus.
      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') e.stopPropagation()
    },
    onBlur: () => { if (!raising.current) setEditing(false) },
    // Pekare (luftmus, klick): ett tryck på fältet öppnar det.
    onClick: () => setEditing(true),
  }
}
