/**
 * SÖMNTIMERN I LIVE TV (2026-12-13). Appens VOD-spelare har en egen
 * (lib/sleep-timer.ts); Live TV:s spelare har ingen tidslinje att räkna "till
 * slutet" på, så här finns minutlägen plus "när programmet slutar" (tablån).
 *
 * Tillståndet bor i minnet, delat mellan spelarens instanser: ett kanalbyte
 * ska inte nollställa timern. Programslutets tid låses när timern sätts —
 * att byta kanal efteråt flyttar den inte. Inget sparas: en omstart av appen
 * slår av timern, som i appens spelare.
 */
export type LiveSleepMode = 'off' | 15 | 30 | 60 | 90 | 120 | 'programme'

export const LIVE_SLEEP_MODES: readonly LiveSleepMode[] = ['off', 15, 30, 60, 90, 120, 'programme']

export interface LiveSleepState { mode: Exclude<LiveSleepMode, 'off'>; dueAt: number }

/** Nästa läge; "programslutet" hoppas över när kanalen saknar tablå. */
export function nextLiveSleepMode(mode: LiveSleepMode, hasProgrammeEnd: boolean): LiveSleepMode {
  let index = LIVE_SLEEP_MODES.indexOf(mode)
  for (;;) {
    index = (index + 1) % LIVE_SLEEP_MODES.length
    const next = LIVE_SLEEP_MODES[index]
    if (next !== 'programme' || hasProgrammeEnd) return next
  }
}

export function armLiveSleep(mode: LiveSleepMode, nowMs: number, programmeStop: number | null): LiveSleepState | null {
  if (mode === 'off') return null
  if (mode === 'programme') return programmeStop != null && programmeStop > nowMs ? { mode, dueAt: programmeStop } : null
  return { mode, dueAt: nowMs + mode * 60_000 }
}

export const liveSleepDue = (state: LiveSleepState | null, nowMs: number): boolean => state != null && nowMs >= state.dueAt

/** Hela minuter kvar, avrundat uppåt (för knappens text). */
export const liveSleepRemainingMin = (state: LiveSleepState, nowMs: number): number => Math.max(0, Math.ceil((state.dueAt - nowMs) / 60_000))

let current: LiveSleepState | null = null
const listeners = new Set<() => void>()

export const getLiveSleep = (): LiveSleepState | null => current

export function setLiveSleep(next: LiveSleepState | null): void {
  current = next
  for (const listener of [...listeners]) listener()
}

export function onLiveSleepChanged(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}
