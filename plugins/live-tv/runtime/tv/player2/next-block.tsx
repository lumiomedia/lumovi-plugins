'use client'

import { P2 } from './tokens'

/**
 * Nästa program, nere till höger ovanför tidslinjen (handoffen: flyttad från
 * mitten upptill). Tonas bort medan man spolar så att tidsbubblan inte
 * hamnar ovanpå.
 */
export function NextBlock({ label, title, hidden, tv }: { label: string; title: string; hidden: boolean; tv: boolean }) {
  return (
    <div data-testid="p2-next" style={{ opacity: hidden ? 0 : 1, transition: 'opacity .15s', flex: 'none', maxWidth: '40%', textAlign: 'right', display: 'flex', flexDirection: 'column', gap: 4 }}>
      <span style={{ fontSize: tv ? 23 : 13, color: P2.textMuted, fontVariantNumeric: 'tabular-nums' }}>{label}</span>
      <span style={{ fontSize: tv ? 25 : 16, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{title}</span>
    </div>
  )
}
