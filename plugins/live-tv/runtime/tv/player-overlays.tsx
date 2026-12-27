'use client'

import { useEffect, useState } from 'react'

/*
  Överlägg som både den gamla kromen och den nya TV-kromen (player2/) ritar.
  Egen fil: player2/chrome-tv.tsx importeras av tv-player-chrome.tsx, så de
  kan inte ligga kvar där utan en importcykel.
*/

/**
 * Skärm av för musikkanaler: svart lager över videon medan ljudet spelar
 * vidare. Tipset tonar ut efter några sekunder så att skärmen blir helt
 * svart (OLED-paneler släcker då pixlarna). Klick/tryck väcker skärmen;
 * fjärrknappar fångas i kromets tangentlyssnare.
 */
export function ScreenOffLayer({ hint, ps, onWake }: { hint: string; ps: (n: number) => number; onWake: () => void }) {
  const [showHint, setShowHint] = useState(true)
  useEffect(() => {
    const timer = window.setTimeout(() => setShowHint(false), 4000)
    return () => window.clearTimeout(timer)
  }, [])
  return (
    <div
      data-testid="tv-screen-off"
      onClick={onWake}
      style={{ position: 'fixed', inset: 0, zIndex: 2147483000, background: '#000', pointerEvents: 'auto', cursor: 'none', display: 'flex', alignItems: 'flex-end', justifyContent: 'center' }}
    >
      <div style={{ marginBottom: ps(48), color: 'rgba(255,255,255,0.55)', fontSize: ps(16), opacity: showHint ? 1 : 0, transition: 'opacity 1200ms' }}>{hint}</div>
    </div>
  )
}

/** Statistiköverlägget (player-stats.ts): uppe till höger, svart glas, monospace. */
export function PlayerStatsPanel({ lines, ps }: { lines: string[]; ps: (n: number) => number }) {
  return (
    <div
      data-testid="tv-player-stats"
      style={{ position: 'absolute', top: ps(84), right: ps(20), zIndex: 31, pointerEvents: 'none', padding: `${ps(10)}px ${ps(14)}px`, borderRadius: ps(12), background: 'rgba(0,0,0,0.72)', backdropFilter: 'blur(12px)', WebkitBackdropFilter: 'blur(12px)', border: '1px solid rgba(255,255,255,0.12)', color: '#f3f4f8', fontFamily: 'ui-monospace, SFMono-Regular, Menlo, monospace', fontSize: ps(12), lineHeight: 1.5, whiteSpace: 'pre' }}
    >
      {lines.map((line, i) => <div key={i}>{line}</div>)}
    </div>
  )
}
