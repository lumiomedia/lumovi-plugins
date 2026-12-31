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

/** Väntan efter sista rullningen innan fönstret flyttas, och takten det sedan flyttas i. */
const ROW_SETTLE_MS = 140
const ROW_STEP_MS = 50
const ROW_STEP = 2

/** Högst `ROW_STEP` rader närmare målet. */
export function stepToward(from: number, to: number): number {
  if (from === to) return to
  return from < to ? Math.min(to, from + ROW_STEP) : Math.max(to, from - ROW_STEP)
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

  /*
    Nya rader monteras inte i samma ögonblick som knapptrycket (mätt på Mi Boxen
    2026-12-31: fyra–fem rader på en gång gav 380 ms upptagen huvudtråd i stället
    för 150–190). Så länge det som syns ryms i de redan monterade raderna väntar
    fönstret tills rullningen stannat och flyttar sig sedan två rader i taget.
    Bara om skärmen håller på att hinna ikapp marginalen flyttas det direkt.
  */
  const rangeRef = useRef<RowRange | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const commit = useCallback((next: RowRange | null) => {
    const prev = rangeRef.current
    if (prev && next && prev.start === next.start && prev.end === next.end) return
    rangeRef.current = next
    setRange(next)
  }, [])
  const targetOf = useCallback((margin: number): RowRange | null => {
    const node = nodeRef.current
    const now = latest.current
    if (!node || !now.enabled) return null
    return rowWindowRange({ count: now.count, scrollTop: node.scrollTop, viewport: node.clientHeight, pitch: now.pitch, overscan: margin })
  }, [])
  const step = useCallback(() => {
    timer.current = null
    const target = targetOf(latest.current.overscan)
    const cur = rangeRef.current
    if (!target || !cur) { commit(target); return }
    const next = { start: stepToward(cur.start, target.start), end: stepToward(cur.end, target.end) }
    commit(next)
    if (next.start !== target.start || next.end !== target.end) timer.current = setTimeout(step, ROW_STEP_MS)
  }, [commit, targetOf])
  const measure = useCallback((settled = false) => {
    const target = targetOf(latest.current.overscan)
    const cur = rangeRef.current
    const needed = targetOf(1)
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    // Första mätningen, avstängt läge, eller skärmen är på väg utanför det monterade: direkt.
    if (!target || !needed || !cur || settled || needed.start < cur.start || needed.end > cur.end || cur.end > latest.current.count) { commit(target); return }
    timer.current = setTimeout(step, ROW_SETTLE_MS)
  }, [commit, step, targetOf])
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])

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
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => measure(true))
    observer?.observe(node)
    cleanup.current = () => {
      node.removeEventListener('scroll', onScroll)
      observer?.disconnect()
      if (frame) window.cancelAnimationFrame(frame)
    }
    measure(true)
  }, [measure])

  useEffect(() => { measure(true) }, [measure, count, pitch, enabled])
  useEffect(() => () => cleanup.current?.(), [])

  const start = enabled && range ? Math.min(range.start, count) : 0
  const end = enabled && range ? Math.min(Math.max(range.end, start), count) : count
  const block = (rows: number, id: string) => (rows > 0 ? <div key={id} aria-hidden="true" data-row-window-pad={id} style={{ height: Math.max(0, rows * pitch - gapPx), flexShrink: 0 }} /> : null)
  return { ref, start, end, before: block(start, 'before'), after: block(count - end, 'after'), windowed: start > 0 || end < count }
}
