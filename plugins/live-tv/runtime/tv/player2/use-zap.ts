'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'

/** Kanalen byts så här långt efter senaste tryck (handoffen: 0,8 s). */
export const ZAP_COMMIT_MS = 800
/** Kortet försvinner så här långt efter senaste tryck (handoffen: 3,5 s). */
export const ZAP_DISMISS_MS = 3500

/**
 * Zappningen: upp/ned bläddrar bland kanalerna i ett kort, och kanalen byts
 * först när man stannat. Då öppnas ingen ström för kanalerna man bara
 * bläddrar förbi (varje byte river en uppspelning och startar en ny).
 */
export function useZap(a: { channel: M3uChannel; list: M3uChannel[]; blocked: boolean; onSwitch(channel: M3uChannel): void }): {
  open: boolean
  index: number
  candidate: M3uChannel | null
  step(dir: 1 | -1): void
  commit(): void
  cancel(): void
} {
  const [index, setIndex] = useState<number | null>(null)
  const live = useRef({ ...a, index })
  live.current = { ...a, index }
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dismissTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const clear = useCallback(() => {
    if (commitTimer.current) clearTimeout(commitTimer.current)
    if (dismissTimer.current) clearTimeout(dismissTimer.current)
    commitTimer.current = null
    dismissTimer.current = null
  }, [])

  const switchTo = useCallback((i: number | null) => {
    const { list, channel, onSwitch } = live.current
    const target = i === null ? null : list[i]
    if (target && channelKey(target) !== channelKey(channel)) onSwitch(target)
  }, [])

  const step = useCallback((dir: 1 | -1) => {
    const { list, channel, blocked, index: current } = live.current
    if (blocked || list.length === 0) return
    const playing = list.findIndex((c) => channelKey(c) === channelKey(channel))
    // Kanalen kan ligga utanför listan (öppnad från sök): börja då i listans början/slut.
    const base = current ?? (playing >= 0 ? playing : dir > 0 ? -1 : 0)
    const next = (base + dir + list.length) % list.length
    live.current.index = next
    setIndex(next)
    clear()
    commitTimer.current = setTimeout(() => { commitTimer.current = null; switchTo(live.current.index) }, ZAP_COMMIT_MS)
    dismissTimer.current = setTimeout(() => { dismissTimer.current = null; live.current.index = null; setIndex(null) }, ZAP_DISMISS_MS)
  }, [clear, switchTo])

  const close = useCallback(() => {
    clear()
    live.current.index = null
    setIndex(null)
  }, [clear])

  const commit = useCallback(() => {
    const target = live.current.index
    close()
    switchTo(target)
  }, [close, switchTo])

  // PIN-rutan för en låst kanal ligger ovanpå: kortet står tillbaka.
  useEffect(() => { if (a.blocked) close() }, [a.blocked, close])
  useEffect(() => clear, [clear])

  return { open: index !== null, index: index ?? -1, candidate: index === null ? null : a.list[index] ?? null, step, commit, cancel: close }
}
