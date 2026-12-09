'use client'

import { useCallback, useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { MIcons } from './mobile-icons'
import { MT } from './mobile-tokens'
import { useTvText } from '../tv-strings'

/**
 * MINISPELARENS RUTA (telefon, Jerry 2026-12-09).
 *
 * Spelaren krymper hit när man backar ur en kanal, så att man kan bläddra
 * medan den spelar. Rutan är spelarens egen rot (samma portal, samma motor) —
 * bara ramen byts, så strömmen öppnas aldrig om. Den börjar nere till höger
 * och går att dra dit man vill.
 *
 * Två sätt att visa Androids nativa bild:
 * - OVANPÅ webbvyn (`onTop`, app ≥ 0.1.654): sidan under lämnas orörd.
 *   Videon täcker då allt som ligger under den, så kontrollerna står i en
 *   list under bilden.
 * - BAKOM webbvyn (äldre app): rutan är genomskinlig och spelaren klipper ett
 *   hål i Live TV:s bakgrund; kontrollerna ligger över bilden.
 */
export const MINI_TILE_RADIUS = 12
const MINI_TILE_GAP = 12
const MINI_BAR_H = 36
/** Så långt måste fingret röra sig för att det ska vara ett drag, inte ett tryck. */
const DRAG_THRESHOLD = 8

/** Var rutan står: där den släpptes (px från skärmens övre vänstra hörn), eller `null` = startplatsen nere till höger. */
export type MiniPosition = { left: number; top: number } | null

/** Platsen lever över ägarbyten och nya kanaler under sessionen. */
let lastPosition: MiniPosition = null
export function __resetMiniTileForTests(): void { lastPosition = null }

/** Luft mot skärmkanten, och uppe mot statusfältet. */
const EDGE = 8
const EDGE_TOP = 40

/** Håller rutan inom skärmen. */
export function clampMiniPosition(left: number, top: number, width: number, height: number, viewport: { width: number; height: number }): { left: number; top: number } {
  const maxLeft = Math.max(EDGE, viewport.width - width - EDGE)
  const maxTop = Math.max(EDGE_TOP, viewport.height - height - EDGE)
  return { left: Math.round(Math.min(Math.max(left, EDGE), maxLeft)), top: Math.round(Math.min(Math.max(top, EDGE_TOP), maxTop)) }
}

export function miniTileStyle(nativeSurface: boolean, position: MiniPosition = null, onTop = false): CSSProperties {
  const place: CSSProperties = position
    ? { left: position.left, top: position.top }
    : { right: MINI_TILE_GAP, bottom: `calc(${MT.TAB_BAR}px + ${MT.SAFE_BOTTOM} + ${MINI_TILE_GAP}px)` }
  return {
    position: 'fixed',
    ...place,
    width: 'min(46vw, 240px)',
    // Med listen under bilden bestämmer innehållet höjden (bild + list).
    ...(onTop ? { display: 'flex', flexDirection: 'column' } : { aspectRatio: '16 / 9' }),
    zIndex: 60,
    borderRadius: MINI_TILE_RADIUS,
    overflow: 'hidden',
    background: nativeSurface && !onTop ? 'transparent' : '#000',
    boxShadow: '0 8px 24px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.14)',
    // Draget är rutans: sidan under ska inte rulla med.
    touchAction: 'none',
    userSelect: 'none',
  }
}

/** Scenen (bildens plats) i rutan. */
export function miniStageStyle(onTop: boolean): CSSProperties {
  return onTop
    ? { position: 'relative', width: '100%', aspectRatio: '16 / 9', flexShrink: 0 }
    : { position: 'absolute', inset: 0 }
}

/**
 * Dra rutan dit man vill (Jerry 2026-12-09: "går ej att flytta runt den vart
 * jag vill, den snappar"). Under draget följer den fingret (`transform`); när
 * man släpper står den kvar där, inom skärmen. `onMoved` anropas för varje
 * flytt så att spelaren kan flytta den nativa ytan med.
 */
export function useMiniTileDrag(enabled: boolean, onMoved: () => void) {
  const [position, setPosition] = useState<MiniPosition>(lastPosition)
  const [offset, setOffset] = useState<{ dx: number; dy: number } | null>(null)
  const start = useRef<{ id: number; x: number; y: number; dragging: boolean } | null>(null)
  const dragged = useRef(false)
  const onMovedRef = useRef(onMoved)
  onMovedRef.current = onMoved

  // Efter varje flytt (drag eller ny plats) står rutan någon annanstans.
  useEffect(() => {
    if (enabled) onMovedRef.current()
  }, [enabled, position, offset])

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    start.current = { id: event.pointerId, x: event.clientX, y: event.clientY, dragging: false }
  }, [])
  const onPointerMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const s = start.current
    if (!s || s.id !== event.pointerId) return
    const dx = event.clientX - s.x
    const dy = event.clientY - s.y
    if (!s.dragging) {
      if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return
      s.dragging = true
      try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* pekaren kan redan vara släppt */ }
    }
    setOffset({ dx, dy })
  }, [])
  const end = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const s = start.current
    start.current = null
    if (!s || s.id !== event.pointerId || !s.dragging) return
    // Rutans mått där den släpptes (måttet följer `transform`) blir dess plats.
    const box = event.currentTarget.getBoundingClientRect()
    const next = clampMiniPosition(box.left, box.top, box.width, box.height, { width: window.innerWidth, height: window.innerHeight })
    lastPosition = next
    setPosition(next)
    setOffset(null)
    // Trycket som följer på ett släppt drag är inte ett tryck på rutan.
    dragged.current = true
    window.setTimeout(() => { dragged.current = false }, 0)
  }, [])

  return {
    position,
    dragStyle: offset ? { transform: `translate(${offset.dx}px, ${offset.dy}px)`, transition: 'none' } as CSSProperties : null,
    handlers: enabled ? { onPointerDown, onPointerMove, onPointerUp: end, onPointerCancel: end } : {},
    /** Sant om trycket kom direkt efter ett drag — då ska det inte förstora. */
    wasDragged: () => dragged.current,
  }
}

interface MiniTileControlsProps {
  onExpand: () => void
  onClose: () => void
  /** Videon ligger ovanpå webbvyn: kontrollerna i en list under bilden. */
  onTop?: boolean
  title?: string
}

/** Trycket på bilden förstorar; krysset stänger. */
export function MiniTileControls({ onExpand, onClose, onTop = false, title = '' }: MiniTileControlsProps) {
  const { tt } = useTvText()
  const close = (
    <button
      type="button"
      data-testid="live-tv-mini-close"
      aria-label={tt('miniClose')}
      onClick={(event) => { event.stopPropagation(); onClose() }}
      style={onTop
        ? { flexShrink: 0, width: MINI_BAR_H, height: MINI_BAR_H, border: 0, background: 'transparent', color: MT.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }
        : { position: 'absolute', top: 4, right: 4, zIndex: 31, width: 32, height: 32, borderRadius: 999, border: 0, background: 'rgba(0,0,0,0.6)', color: MT.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
    >
      <MIcons.X size={16} />
    </button>
  )
  if (!onTop) {
    return (
      <>
        <button
          type="button"
          data-testid="live-tv-mini-expand"
          aria-label={tt('miniExpand')}
          onClick={onExpand}
          style={{ position: 'absolute', inset: 0, zIndex: 30, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
        />
        {close}
      </>
    )
  }
  return (
    <>
      {/* Över scenen: videon ritas ovanpå, men trycket landar här. */}
      <button
        type="button"
        data-testid="live-tv-mini-expand"
        aria-label={tt('miniExpand')}
        onClick={onExpand}
        style={{ position: 'absolute', top: 0, left: 0, right: 0, aspectRatio: '16 / 9', zIndex: 30, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
      />
      <div data-testid="live-tv-mini-bar" style={{ display: 'flex', alignItems: 'center', height: MINI_BAR_H, flexShrink: 0, background: '#16181d', color: MT.text }}>
        <button
          type="button"
          aria-label={tt('miniExpand')}
          onClick={onExpand}
          style={{ flex: 1, minWidth: 0, height: '100%', border: 0, background: 'transparent', color: 'inherit', padding: '0 0 0 10px', textAlign: 'left', fontSize: 13, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', cursor: 'pointer' }}
        >
          {title}
        </button>
        {close}
      </div>
    </>
  )
}
