'use client'

import type { CSSProperties } from 'react'
import { MIcons } from './mobile-icons'
import { MT } from './mobile-tokens'
import { useTvText } from '../tv-strings'

/**
 * MINISPELARENS RUTA (telefon, Jerry 2026-12-09).
 *
 * Spelaren krymper hit när man backar ur en kanal: nere till höger, ovanför
 * flikraden, så att man kan bläddra bland kanalerna medan den spelar. Rutan
 * är spelarens egen rot (samma portal, samma motor) — bara ramen byts, så
 * strömmen öppnas aldrig om.
 *
 * Nativa ytan (Android) ritas BAKOM webbvyn: rutan måste vara genomskinlig
 * och spelaren klipper ett hål i skalets bakgrund där den står.
 */
export const MINI_TILE_RADIUS = 12
const MINI_TILE_GAP = 12

export function miniTileStyle(nativeSurface: boolean): CSSProperties {
  return {
    position: 'fixed',
    right: MINI_TILE_GAP,
    bottom: `calc(${MT.TAB_BAR}px + ${MT.SAFE_BOTTOM} + ${MINI_TILE_GAP}px)`,
    width: 'min(46vw, 240px)',
    aspectRatio: '16 / 9',
    zIndex: 60,
    borderRadius: MINI_TILE_RADIUS,
    overflow: 'hidden',
    background: nativeSurface ? 'transparent' : '#000',
    boxShadow: '0 8px 24px rgba(0,0,0,0.55), 0 0 0 1px rgba(255,255,255,0.14)',
  }
}

/** Trycket på rutan förstorar; krysset stänger. Ligger över videon. */
export function MiniTileControls({ onExpand, onClose }: { onExpand: () => void; onClose: () => void }) {
  const { tt } = useTvText()
  return (
    <>
      <button
        type="button"
        data-testid="live-tv-mini-expand"
        aria-label={tt('miniExpand')}
        onClick={onExpand}
        style={{ position: 'absolute', inset: 0, zIndex: 30, background: 'transparent', border: 0, padding: 0, cursor: 'pointer' }}
      />
      <button
        type="button"
        data-testid="live-tv-mini-close"
        aria-label={tt('miniClose')}
        onClick={(event) => { event.stopPropagation(); onClose() }}
        style={{ position: 'absolute', top: 4, right: 4, zIndex: 31, width: 32, height: 32, borderRadius: 999, border: 0, background: 'rgba(0,0,0,0.6)', color: MT.text, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
      >
        <MIcons.X size={16} />
      </button>
    </>
  )
}
