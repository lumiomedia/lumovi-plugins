import { useLayoutEffect, useRef, useState } from 'react'

/**
 * LISTEN I BOTTEN OCKSÅ PÅ EN KORT SIDA (Jerry 2026-12-19, skrivbordet:
 * "playern är inte botten-ankrad innan content kommer"). Listen fäster med
 * `sticky` och `margin-top: auto`, och det räcker bara när sidans behållare
 * har en bestämd höjd. På en kort sida ("Loading…", "Can't reach the server")
 * stod listen ändå direkt under texten i appen.
 *
 * Luften ovanför listen mäts därför ur det som faktiskt syns: från där
 * innehållet slutar ned till den synliga ytans nederkant, minus listens höjd.
 * Måtten läses i skärmpixlar och räknas om till sidans egna, så svaret är
 * detsamma vare sig värden ritar sidan skalad eller inte.
 */
export function anchorGap(m: { anchorTop: number; barHeight: number; visibleBottom: number; scale: number }): number {
  if (!(m.scale > 0)) return 0
  const gap = (m.visibleBottom - m.anchorTop - m.barHeight) / m.scale
  return Number.isFinite(gap) && gap > 0 ? Math.round(gap) : 0
}

/** Nederkanten av det som syns: fönstret, beskuret av varje förfader som klipper eller rullar. */
function visibleBottomOf(el: HTMLElement): number {
  let bottom = window.innerHeight
  for (let p = el.parentElement; p && p !== document.body; p = p.parentElement) {
    const o = getComputedStyle(p).overflowY
    if (o !== 'visible') bottom = Math.min(bottom, p.getBoundingClientRect().bottom)
  }
  return bottom
}

/** Står direkt före listen i sidans kolumn och tar den luft som fattas. */
export function BarAnchor() {
  const ref = useRef<HTMLDivElement | null>(null)
  const [gap, setGap] = useState(0)
  useLayoutEffect(() => {
    const el = ref.current
    const bar = el?.nextElementSibling as HTMLElement | null
    if (!el || !bar || typeof ResizeObserver === 'undefined') return
    let frame = 0
    const measure = () => {
      frame = 0
      const rect = bar.getBoundingClientRect()
      if (rect.height <= 0 || bar.offsetHeight <= 0) return
      const next = anchorGap({ anchorTop: el.getBoundingClientRect().top, barHeight: rect.height, visibleBottom: visibleBottomOf(el), scale: rect.height / bar.offsetHeight })
      setGap((g) => (Math.abs(g - next) < 1 ? g : next))
    }
    const later = () => { if (!frame) frame = requestAnimationFrame(measure) }
    measure()
    // Innehållet före listen växer och krymper (laddat album, fel, sökning): varje syskon bevakas.
    const sizes = new ResizeObserver(later)
    const watch = () => { sizes.disconnect(); for (const c of Array.from(el.parentElement?.children ?? [])) { if (c !== el) sizes.observe(c) } }
    watch()
    const kids = new MutationObserver(() => { watch(); later() })
    if (el.parentElement) kids.observe(el.parentElement, { childList: true })
    window.addEventListener('resize', later)
    return () => { sizes.disconnect(); kids.disconnect(); window.removeEventListener('resize', later); if (frame) cancelAnimationFrame(frame) }
  }, [])
  return <div ref={ref} aria-hidden="true" data-music-bar-anchor="" style={{ height: gap, flexShrink: 0 }} />
}
