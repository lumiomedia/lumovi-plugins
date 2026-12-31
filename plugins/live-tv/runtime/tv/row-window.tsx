import { useCallback, useEffect, useRef, useState, type JSX } from 'react'

/**
 * Radfönstret för guidens långa listor på TV: bara raderna nära skärmen
 * ligger i DOM, resten ersätts av två tomma block med samma höjd. Listan
 * rullar som förut (webbläsarens egen rullning, fokus drar med sig vyn);
 * det som ändras är hur många rader sidan måste stilberäkna och rita om.
 *
 * Kräver fast radhöjd. Innan behållaren har en mätt höjd (första bilden, och
 * i tester) ritas allt, så att startfokus alltid hittar sin rad.
 */
export interface RowRange { start: number; end: number }

export function rowWindowRange(o: { count: number; scrollTop: number; viewport: number; pitch: number; overscan: number }): RowRange {
  if (o.viewport <= 0 || o.pitch <= 0) return { start: 0, end: o.count }
  const first = Math.floor(Math.max(0, o.scrollTop) / o.pitch)
  const visible = Math.ceil(o.viewport / o.pitch)
  const start = Math.max(0, Math.min(first - o.overscan, o.count))
  return { start, end: Math.max(start, Math.min(o.count, first + visible + o.overscan)) }
}

export interface RowWindow extends RowRange {
  /** Sätts på rullbehållaren. */
  ref: (node: HTMLElement | null) => void
  /** Tomt block före respektive efter de ritade raderna (null när inget behövs). */
  before: JSX.Element | null
  after: JSX.Element | null
  /** Sant när någon rad faktiskt är utelämnad. */
  windowed: boolean
}

export function useRowWindow(opts: { enabled: boolean; count: number; rowPx: number; gapPx: number; overscan?: number }): RowWindow {
  const { enabled, count, rowPx, gapPx, overscan = 6 } = opts
  const pitch = rowPx + gapPx
  const nodeRef = useRef<HTMLElement | null>(null)
  const [range, setRange] = useState<RowRange | null>(null)
  const latest = useRef({ count, pitch, overscan, enabled })
  latest.current = { count, pitch, overscan, enabled }

  const measure = useCallback(() => {
    const node = nodeRef.current
    const now = latest.current
    if (!node || !now.enabled) { setRange(null); return }
    const next = rowWindowRange({ count: now.count, scrollTop: node.scrollTop, viewport: node.clientHeight, pitch: now.pitch, overscan: now.overscan })
    setRange((prev) => (prev && prev.start === next.start && prev.end === next.end ? prev : next))
  }, [])

  const cleanup = useRef<(() => void) | null>(null)
  const ref = useCallback((node: HTMLElement | null) => {
    cleanup.current?.()
    cleanup.current = null
    nodeRef.current = node
    if (!node) return
    let frame = 0
    const onScroll = () => {
      if (frame) return
      frame = window.requestAnimationFrame(() => { frame = 0; measure() })
    }
    node.addEventListener('scroll', onScroll, { passive: true })
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure())
    observer?.observe(node)
    cleanup.current = () => {
      node.removeEventListener('scroll', onScroll)
      observer?.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
    measure()
  }, [measure])

  useEffect(() => { measure() }, [measure, count, pitch, enabled])
  useEffect(() => () => cleanup.current?.(), [])

  const start = enabled && range ? Math.min(range.start, count) : 0
  const end = enabled && range ? Math.min(Math.max(range.end, start), count) : count
  const block = (rows: number, id: string) => (rows > 0 ? <div key={id} aria-hidden="true" data-row-window-pad={id} style={{ height: Math.max(0, rows * pitch - gapPx), flexShrink: 0 }} /> : null)
  return { ref, start, end, before: block(start, 'before'), after: block(count - end, 'after'), windowed: start > 0 || end < count }
}
