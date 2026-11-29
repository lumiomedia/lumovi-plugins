'use client'

/**
 * AUTOMATISKA INSPELNINGAR från tablåbevakningar och följda lag/ligor
 * (docs/2026-11-29-fem-funktioner-design.md §3 i appens repo).
 *
 * Synkerna (epg-watches.ts, sport/sport-alerts.ts) räknar fram vilka program
 * som ska spelas in; den här modulen stämmer av mot värdens lista:
 *   - saknas en inspelning på kanal + programstart → schemalägg med källa;
 *   - en PLANERAD inspelning av samma typ som inte längre önskas → ta bort.
 * Manuella inspelningar (utan källa), pågående och färdiga rörs aldrig, och
 * värden låter en manuell förbli manuell även om en bevakning vill ha samma
 * program. Utan Plus svarar värden 402 → `locked` och ingenting ändras.
 */

import { planFromProgramme, type RecordMargins } from './recording-plan'
import {
  RecordRequestError,
  deleteRecording,
  isSupporterRequired,
  listRecordings,
  scheduleRecording,
  type Recording,
  type RecordingList,
  type ScheduleBody,
} from './recordings'
import { reminderToChannel, type Reminder } from './reminders'
import { getTvSettings, recordMargins } from './tv/tv-settings-store'
import { readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

export type AutoRecordKind = 'watch' | 'sport'

export interface AutoRecordWant {
  /** Bevakningens id, eller följningens `sport:kind:key`. */
  originId: string
  reminder: Reminder
}

export interface AutoRecordDeps {
  list: () => Promise<RecordingList>
  schedule: (body: ScheduleBody) => Promise<Recording>
  remove: (id: string) => Promise<void>
  margins: () => RecordMargins
}

const defaultDeps: AutoRecordDeps = {
  list: listRecordings,
  schedule: scheduleRecording,
  remove: deleteRecording,
  margins: () => recordMargins(getTvSettings()),
}

export type AutoRecordResult = 'ok' | 'locked' | 'unavailable'

/**
 * Har den här enheten planerat automatiska inspelningar av en typ som kan
 * behöva städas? Utan markeringen frågar synkerna inte värden alls när inget
 * spelar in (sporten: "anropar ingenting alls när inget följs").
 */
const markerKey = (kind: AutoRecordKind) => `auto_recorded_${kind}_v1`
export function hasAutoRecordings(kind: AutoRecordKind): boolean {
  return readPluginJson<boolean>(LIVE_TV_PLUGIN_ID, markerKey(kind), false) === true
}
export function markAutoRecordings(kind: AutoRecordKind, on: boolean): void {
  if (hasAutoRecordings(kind) !== on) writePluginJson(LIVE_TV_PLUGIN_ID, markerKey(kind), on)
}

/**
 * Stämmer av om det behövs: önskemål finns eller något planerat kan behöva
 * städas. Sätter markeringen efter en lyckad avstämning.
 */
export async function reconcileIfNeeded(
  kind: AutoRecordKind,
  wanted: AutoRecordWant[],
  opts: { keepOriginIds?: string[]; now?: number; reconcile?: typeof reconcileAutoRecordings } = {},
): Promise<AutoRecordResult> {
  const keep = opts.keepOriginIds ?? []
  if (wanted.length === 0 && keep.length === 0 && !hasAutoRecordings(kind)) return 'ok'
  const run = opts.reconcile ?? reconcileAutoRecordings
  const result = await run(kind, wanted, { keepOriginIds: keep, now: opts.now }).catch(() => 'unavailable' as const)
  if (result === 'ok') markAutoRecordings(kind, wanted.length > 0 || keep.length > 0)
  return result
}

const programKey = (channelKey: string, programmeStart: number | null | undefined) => `${channelKey}@${programmeStart ?? ''}`

export async function reconcileAutoRecordings(
  kind: AutoRecordKind,
  wanted: AutoRecordWant[],
  opts: { keepOriginIds?: string[]; now?: number; deps?: AutoRecordDeps } = {},
): Promise<AutoRecordResult> {
  const deps = opts.deps ?? defaultDeps
  const now = opts.now ?? Date.now()
  const keep = new Set(opts.keepOriginIds ?? [])

  let list: RecordingList
  try {
    list = await deps.list()
  } catch {
    // Ingen inspelningsmapp hos värden (503), äldre värd eller nätet nere.
    return 'unavailable'
  }
  const existing = new Set(list.recordings.map((r) => programKey(r.channelKey, r.programmeStart)))

  // Önskade, en gång per program, bara sådant som inte redan slutat.
  const wantedByKey = new Map<string, AutoRecordWant>()
  for (const want of wanted) {
    if (want.reminder.stop <= now) continue
    const key = programKey(want.reminder.channelKey, want.reminder.start)
    if (!wantedByKey.has(key)) wantedByKey.set(key, want)
  }

  for (const [key, want] of wantedByKey) {
    if (existing.has(key)) continue
    const plan = planFromProgramme(reminderToChannel(want.reminder), want.reminder, deps.margins())
    try {
      await deps.schedule({ ...plan, origin: { kind, id: want.originId } })
      existing.add(key)
    } catch (err) {
      if (isSupporterRequired(err)) return 'locked'
      if (err instanceof RecordRequestError && err.status === 503) return 'unavailable'
      // Ett enskilt program som inte gick (t.ex. stopAt passerat precis): fortsätt med resten.
    }
  }

  for (const rec of list.recordings) {
    if (rec.status !== 'scheduled' || rec.origin?.kind !== kind) continue
    if (keep.has(rec.origin.id)) continue
    if (wantedByKey.has(programKey(rec.channelKey, rec.programmeStart))) continue
    try {
      await deps.remove(rec.id)
    } catch {
      /* Nästa synk försöker igen. */
    }
  }
  return 'ok'
}
