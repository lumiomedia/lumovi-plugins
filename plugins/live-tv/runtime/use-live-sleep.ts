'use client'

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import {
  armLiveSleep, getLiveSleep, liveSleepRemainingMin, nextLiveSleepMode, onLiveSleepChanged, setLiveSleep, type LiveSleepMode,
} from './live-sleep-timer'

const LIVE_SLEEP_STALE_MS = 5_000

export interface LiveSleepControl {
  mode: LiveSleepMode
  /** Hela minuter kvar, eller null när timern är av. */
  remainingMin: number | null
  onCycle(): void
}

/**
 * Sömntimern i spelaren (live-sleep-timer.ts). `onDue` stänger spelaren.
 * Klockan tickar en gång i minuten bara medan timern är på; utlösningen har
 * en egen timeout på exakt tidpunkt.
 */
export function useLiveSleep({ programmeStop, onDue }: { programmeStop: number | null; onDue: () => void }): LiveSleepControl {
  const state = useSyncExternalStore(onLiveSleepChanged, getLiveSleep, getLiveSleep)
  const [nowMs, setNowMs] = useState(() => Date.now())
  const onDueRef = useRef(onDue)
  useEffect(() => { onDueRef.current = onDue })

  useEffect(() => {
    if (!state) return
    // Gick ut för mer än en stund sedan = ingen spelare var öppen då (den
    // stängdes på annat sätt). Släng den i stället för att stänga nästa kanal.
    if (Date.now() - state.dueAt > LIVE_SLEEP_STALE_MS) {
      setLiveSleep(null)
      return
    }
    setNowMs(Date.now())
    const tick = window.setInterval(() => setNowMs(Date.now()), 60_000)
    const due = window.setTimeout(() => {
      // Bara om det fortfarande är SAMMA timer (inte omställd under tiden).
      if (getLiveSleep() !== state) return
      setLiveSleep(null)
      onDueRef.current()
    }, Math.max(0, state.dueAt - Date.now()))
    return () => { window.clearInterval(tick); window.clearTimeout(due) }
  }, [state])

  const onCycle = useCallback(() => {
    const now = Date.now()
    const next = nextLiveSleepMode(getLiveSleep()?.mode ?? 'off', programmeStop != null && programmeStop > now)
    setLiveSleep(armLiveSleep(next, now, programmeStop))
  }, [programmeStop])

  return {
    mode: state?.mode ?? 'off',
    remainingMin: state ? liveSleepRemainingMin(state, nowMs) : null,
    onCycle,
  }
}

/** "Off", "27 min", "End of programme · 12 min" — knappens och menyns text. */
export function liveSleepLabel(
  sleep: Pick<LiveSleepControl, 'mode' | 'remainingMin'>,
  tt: (key: 'playerSleepOff' | 'playerSleepProgramme' | 'playerSleepMin', vars?: Record<string, string | number>) => string,
): string {
  if (sleep.mode === 'off' || sleep.remainingMin == null) return tt('playerSleepOff')
  const left = tt('playerSleepMin', { min: sleep.remainingMin })
  return sleep.mode === 'programme' ? `${tt('playerSleepProgramme')} · ${left}` : left
}
