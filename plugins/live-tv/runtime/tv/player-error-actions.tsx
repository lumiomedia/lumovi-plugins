'use client'

import { useEffect, useRef } from 'react'
import { useTvMode } from '@/lib/plugin-sdk'
import { channelKey, type M3uChannel } from '../live-tv-data'
import { station } from './tv-ui'
import { useTvText } from './tv-strings'

/** Kanalen efter `current` i listan, runt till början; null när det inte finns någon annan. */
export function nextNeighbour(list: M3uChannel[], current: M3uChannel): M3uChannel | null {
  if (list.length === 0) return null
  const key = channelKey(current)
  const at = list.findIndex((c) => channelKey(c) === key)
  for (let step = 1; step <= list.length; step++) {
    const candidate = list[(Math.max(at, -1) + step) % list.length]
    if (channelKey(candidate) !== key) return candidate
  }
  return null
}

/**
 * Knapparna på felskärmen (punkt 4): Försök igen, Nästa kanal och — när
 * reserven hittat en — samma kanal från en annan källa. Roten bär
 * `data-player-error`, som TV-kromet räknar som sitt eget så att OK och
 * pilarna når knapparna i stället för att slukas av spelaren.
 */
export function PlayerErrorActions({ onRetry, onNext, other, onOther }: {
  onRetry: () => void
  onNext?: () => void
  other?: M3uChannel | null
  onOther?: () => void
}) {
  const { tt } = useTvText()
  const isTv = useTvMode()
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (!isTv) return
    const t = window.setTimeout(() => rootRef.current?.querySelector<HTMLElement>('[data-init]')?.focus({ preventScroll: true }), 0)
    return () => window.clearTimeout(t)
  }, [isTv])
  const btn = (key: string, label: string, run: () => void, first = false) => (
    <div
      key={key}
      {...station(run, undefined, first ? { 'data-init': '', 'aria-label': label } : { 'aria-label': label })}
      style={{ minHeight: 44, padding: '0 18px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: 15, fontWeight: 600, cursor: 'pointer', color: '#f3f4f8', background: 'rgba(252,252,255,0.12)' }}
    >
      {label}
    </div>
  )
  return (
    <div ref={rootRef} data-player-error="" data-testid="player-error-actions" style={{ display: 'flex', flexWrap: 'wrap', gap: 10, justifyContent: 'center', marginTop: 10, pointerEvents: 'auto' }}>
      {btn('retry', tt('errTryAgain'), onRetry, true)}
      {other && onOther ? btn('other', tt('errOtherSource', { name: other.name }), onOther) : null}
      {onNext ? btn('next', tt('errNextChannel'), onNext) : null}
    </div>
  )
}
