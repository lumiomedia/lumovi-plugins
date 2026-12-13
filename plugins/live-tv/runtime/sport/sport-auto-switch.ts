/**
 * BYT TILL MATCHEN VID AVSPARK (2026-12-13, inställningen `sportAutoSwitch`).
 *
 * Avsparksnotisens påminnelser (`origin: 'sport'`, sport-alerts.ts) säger
 * vilken kanal som visar matchen. En minut före avspark byter Live TV dit
 * av sig själv — men bara medan en kanal spelas: står man i en film eller
 * någon annanstans i appen tar notisen hand om det som förut.
 *
 * Varje match byts till en gång per körning. Fönstret är en minut före till
 * två minuter efter avspark, så att en app som vaknar strax efter ändå byter.
 */
import type { Reminder } from '../reminders'

export const AUTO_SWITCH_LEAD_MS = 60_000
const AUTO_SWITCH_LATE_MS = 2 * 60_000
const TICK_MS = 5_000

/** Den tidigaste matchen i fönstret som inte redan bytts till, annars null. */
export function autoSwitchDue(reminders: readonly Reminder[], now: number, done: ReadonlySet<string>): Reminder | null {
  let pick: Reminder | null = null
  for (const r of reminders) {
    if (r.origin !== 'sport' || done.has(r.id)) continue
    if (now < r.start - AUTO_SWITCH_LEAD_MS || now > r.start + AUTO_SWITCH_LATE_MS) continue
    if (!pick || r.start < pick.start) pick = r
  }
  return pick
}

export interface SportAutoSwitchDeps {
  reminders: () => readonly Reminder[]
  enabled: () => boolean
  playerOpen: () => boolean
}

export function startSportAutoSwitch(onSwitch: (reminder: Reminder) => void, deps: SportAutoSwitchDeps): () => void {
  const done = new Set<string>()
  const tick = () => {
    if (!deps.enabled() || !deps.playerOpen()) return
    const due = autoSwitchDue(deps.reminders(), Date.now(), done)
    if (!due) return
    done.add(due.id)
    onSwitch(due)
  }
  const timer = window.setInterval(tick, TICK_MS)
  return () => window.clearInterval(timer)
}
