import { useEffect, useRef } from 'react'

/**
 * PILARNA PÅ DATORN (Jerry 2026-12-17: "pilar på datorn borde gå att bläddra
 * med"). Vänster/höger bläddrar i den vy som står överst och lyssnar: hemmets
 * hero, eller coverflow i Spelas nu när den ligger över hemmet. Bara den
 * senast monterade vyn får tangenterna, så de två aldrig bläddrar samtidigt.
 *
 * Tangenterna lämnas orörda när man skriver (fält), står på en reglage-rad
 * (tidslinjen spolar själv), håller en modifierare, eller när någon annan
 * redan tagit händelsen. På TV är den avstängd: där flyttar fjärren fokus.
 */
const stack: Array<{ current: (d: number) => void }> = []
let listening = false

function busyTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false
  return !!target.closest('input, textarea, select, [contenteditable=""], [contenteditable="true"], [role="slider"]')
}

function onKey(e: KeyboardEvent): void {
  if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
  if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey || e.shiftKey) return
  if (busyTarget(e.target) || busyTarget(document.activeElement)) return
  const top = stack[stack.length - 1]
  if (!top) return
  e.preventDefault()
  top.current(e.key === 'ArrowRight' ? 1 : -1)
}

export function useArrowSteps(onStep: (d: number) => void, enabled: boolean): void {
  const ref = useRef(onStep)
  ref.current = onStep
  useEffect(() => {
    if (!enabled || typeof window === 'undefined') return
    const entry = { get current() { return ref.current } }
    stack.push(entry)
    if (!listening) { window.addEventListener('keydown', onKey); listening = true }
    return () => {
      const i = stack.indexOf(entry)
      if (i >= 0) stack.splice(i, 1)
      if (stack.length === 0 && listening) { window.removeEventListener('keydown', onKey); listening = false }
    }
  }, [enabled])
}
