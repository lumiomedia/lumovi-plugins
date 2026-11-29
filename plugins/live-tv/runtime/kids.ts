// runtime/kids.ts
//
// Barnprofilen sedd från Live TV. Värden (lib/kids) äger inställningarna och
// tidsräknaren; pluginen läser dem via SDK:n och gör två saker:
//
//   · Live TV avstängt för profilen (`liveTv=false`) -> inget spelas, sidan och
//     hubben visar ett meddelande.
//   · Spelare meddelar värdens tidsräknare via `window`-händelsen
//     `lumio-player-open` {open, id} (pluginens spelare öppnar mpv/native
//     direkt och går inte genom appens setPlayerOpen) och stoppar på
//     `lumio-kids-time-up`.
//
// Allt är tolerant mot äldre värdar: saknas SDK-exporterna är läget `ok`.

import { useEffect, useState } from 'react'
import { getKidsRemainingSeconds, getKidsSettings, isKidsProfileActive, onKidsSettingsChanged } from '@/lib/plugin-sdk'

export const KIDS_PLAYER_OPEN_EVENT = 'lumio-player-open'
export const KIDS_TIME_UP_EVENT = 'lumio-kids-time-up'

/** ok = fritt, off = Live TV avstängt i barnprofilen, timeUp = dagens tid är slut. */
export type KidsLiveTvState = 'ok' | 'off' | 'timeUp'

export function kidsLiveTvState(): KidsLiveTvState {
  if (typeof isKidsProfileActive !== 'function' || !isKidsProfileActive()) return 'ok'
  if (typeof getKidsSettings === 'function' && !getKidsSettings().liveTv) return 'off'
  if (typeof getKidsRemainingSeconds === 'function' && getKidsRemainingSeconds() === 0) return 'timeUp'
  return 'ok'
}

/** Hur ofta ett "tiden slut"-läge omprövas (en förälder kan ha gett mer tid i appens spelare). */
const RECHECK_TIME_UP_MS = 5_000

/** Reaktivt läge: ändrade inställningar, profilbyte och time-up från värden. */
export function useKidsLiveTvState(): KidsLiveTvState {
  const [state, setState] = useState<KidsLiveTvState>(kidsLiveTvState)
  useEffect(() => {
    const update = () => setState(kidsLiveTvState())
    update()
    const off = typeof onKidsSettingsChanged === 'function' ? onKidsSettingsChanged(update) : undefined
    window.addEventListener(KIDS_TIME_UP_EVENT, update)
    return () => {
      off?.()
      window.removeEventListener(KIDS_TIME_UP_EVENT, update)
    }
  }, [])
  useEffect(() => {
    if (state !== 'timeUp') return
    const timer = window.setInterval(() => setState(kidsLiveTvState()), RECHECK_TIME_UP_MS)
    return () => window.clearInterval(timer)
  }, [state])
  return state
}

let seq = 0

/** Säger till värdens tidsräknare att en spelare är öppen; returnerar "stängd". */
export function announceLivePlayer(): () => void {
  seq += 1
  const id = `live-tv-${seq}`
  const send = (open: boolean) => {
    try {
      if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(KIDS_PLAYER_OPEN_EVENT, { detail: { open, id } }))
    } catch { /* tidsräknaren är en bonus: uppspelningen stoppas aldrig av den */ }
  }
  send(true)
  return () => send(false)
}

/** Medan `active`: spelaren räknas som öppen för barnprofilens tidsräknare. */
export function useAnnounceLivePlayer(active: boolean): void {
  useEffect(() => {
    if (!active) return
    return announceLivePlayer()
  }, [active])
}
