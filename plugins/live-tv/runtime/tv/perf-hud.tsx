import { useEffect, useRef } from 'react'
import { createPerfSampler, lastQueryTiming } from './perf-meter'
import { useTvSettings } from './tv-settings-store'

/**
 * Prestandarutan (Inställningar → Spelare → Prestandamätare): bilder per
 * sekund, längsta bildruta, antal element på sidan och senaste frågetid.
 * Skriver direkt i sina egna textnoder en gång per sekund, så att mätaren
 * inte själv ritar om React-trädet den mäter.
 */
export function PerfHud({ fontPx = 20 }: { fontPx?: number }) {
  const on = useTvSettings().perfMeter
  const ref = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!on) return
    const sampler = createPerfSampler(1000)
    let frame = 0
    const tick = (now: number) => {
      const sample = sampler.frame(now)
      const el = ref.current
      if (sample && el) {
        const q = lastQueryTiming()
        el.textContent = `${sample.fps} fps · ${sample.maxFrameMs} ms · ${document.getElementsByTagName('*').length} el${q ? ` · ${q.label} ${q.ms} ms` : ''}`
      }
      frame = window.requestAnimationFrame(tick)
    }
    frame = window.requestAnimationFrame(tick)
    return () => window.cancelAnimationFrame(frame)
  }, [on])
  if (!on) return null
  return (
    <div
      ref={ref}
      data-testid="perf-hud"
      aria-hidden="true"
      style={{ position: 'fixed', top: 6, left: 6, zIndex: 9999, padding: '4px 10px', borderRadius: 6, background: 'rgba(0,0,0,0.78)', color: '#9BE28A', fontSize: fontPx, fontVariantNumeric: 'tabular-nums', fontFamily: 'ui-monospace, Menlo, monospace', pointerEvents: 'none', whiteSpace: 'nowrap' }}
    >…</div>
  )
}
