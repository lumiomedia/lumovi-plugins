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
import { isAndroidTauriEnv, isDesktopTauriEnv, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

export type AutoRecordKind = 'watch' | 'sport'

export interface AutoRecordWant {
  /** Bevakningens id, eller följningens `sport:kind:key`. */
  originId: string
  reminder: Reminder
  /** Sportens match-id, för användarens avbockade påminnelser. */
  matchId?: string
}

export interface AutoRecordDeps {
  list: () => Promise<RecordingList>
  schedule: (body: ScheduleBody) => Promise<Recording>
  remove: (id: string) => Promise<void>
  margins: () => RecordMargins
  /** Inspelning påslagen på den här enheten (`TvSettings.recordingEnabled`). */
  enabled: () => boolean
}

const defaultDeps: AutoRecordDeps = {
  list: listRecordings,
  schedule: scheduleRecording,
  remove: deleteRecording,
  margins: () => recordMargins(getTvSettings()),
  enabled: () => getTvSettings().recordingEnabled !== false && getAutoRecordHere(),
}

/**
 * SPELA IN AUTOMATISKT PÅ DEN HÄR ENHETEN. Bevakningar och följningar synkas,
 * men varje enhet spelar in till sin egen disk — utan valet hade samma match
 * spelats in på dator, box och telefon. Enhetslokalt (kärnans
 * DEVICE_LOCAL_KEYS). Standard: på för dator och Android TV-box, av för
 * telefon och webb (Jerry 2026-11-29).
 */
const HERE_KEY = 'auto_record_device_v1'

export function autoRecordHereDefault(env: { desktop: boolean; android: boolean; androidTv: boolean }): boolean {
  return env.desktop || (env.android && env.androidTv)
}

function currentEnv() {
  const androidTv = typeof window !== 'undefined' && (window as unknown as { __LUMIO_ANDROID_TV__?: unknown }).__LUMIO_ANDROID_TV__ === true
  return { desktop: Boolean(isDesktopTauriEnv), android: Boolean(isAndroidTauriEnv), androidTv }
}

export function getAutoRecordHere(): boolean {
  const stored = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, HERE_KEY, null)
  return typeof stored === 'boolean' ? stored : autoRecordHereDefault(currentEnv())
}

export function setAutoRecordHere(on: boolean): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, HERE_KEY, on)
}

export type AutoRecordResult = 'ok' | 'locked' | 'unavailable'

/** Ingen borttagning så här nära start: värdens svep kan precis ha startat jobbet. */
export const AUTO_RECORD_DELETE_GRACE_MS = 5 * 60_000

/**
 * Har den här enheten planerat automatiska inspelningar av en typ som kan
 * behöva städas? Utan markeringen frågar synkerna inte värden alls när inget
 * spelar in (sporten: "anropar ingenting alls när inget följs"). Markeringen
 * är ENHETSLOKAL (kärnans DEVICE_LOCAL_KEYS): inspelningarna ligger hos den
 * här enhetens värd, och en annan enhets städning säger inget om dem.
 */
const markerKey = (kind: AutoRecordKind) => `auto_recorded_${kind}_v1`
export function hasAutoRecordings(kind: AutoRecordKind): boolean {
  return readPluginJson<boolean>(LIVE_TV_PLUGIN_ID, markerKey(kind), false) === true
}
export function markAutoRecordings(kind: AutoRecordKind, on: boolean): void {
  if (hasAutoRecordings(kind) !== on) writePluginJson(LIVE_TV_PLUGIN_ID, markerKey(kind), on)
}

const programKey = (channelKey: string, programmeStart: number | null | undefined) => `${channelKey}@${programmeStart ?? ''}`

/**
 * "Inte den här": program där användaren själv tagit bort eller stoppat en
 * automatisk inspelning. Synkas (gäller alla enheter) och rensas när
 * programmet passerat.
 */
const SKIPS_KEY = 'auto_record_skips_v1'
type Skip = { key: string; until: number }
function readSkips(now: number): Skip[] {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, SKIPS_KEY, [])
  if (!Array.isArray(raw)) return []
  return raw.filter((s): s is Skip => Boolean(s) && typeof (s as Skip).key === 'string' && typeof (s as Skip).until === 'number' && (s as Skip).until > now)
}
export function skipAutoRecording(rec: Pick<Recording, 'origin' | 'channelKey' | 'programmeStart' | 'stopAt'>, now: number = Date.now()): void {
  if (!rec.origin) return
  const key = programKey(rec.channelKey, rec.programmeStart)
  const skips = readSkips(now).filter((s) => s.key !== key)
  writePluginJson(LIVE_TV_PLUGIN_ID, SKIPS_KEY, [...skips, { key, until: Math.max(rec.stopAt, now) + 24 * 3_600_000 }])
}

/** Senaste önskade program per typ i den här sessionen — den andra typen tar inte bort dem. */
const lastWanted: Record<AutoRecordKind, Set<string>> = { watch: new Set(), sport: new Set() }
export function __resetAutoRecordForTests(): void {
  lastWanted.watch = new Set()
  lastWanted.sport = new Set()
}

/**
 * Stämmer av om det behövs: önskemål eller aktiva källor finns, eller något
 * planerat kan behöva städas. Sätter markeringen efter en lyckad avstämning.
 */
export async function reconcileIfNeeded(
  kind: AutoRecordKind,
  wanted: AutoRecordWant[],
  opts: { activeOriginIds?: string[]; now?: number; reconcile?: typeof reconcileAutoRecordings } = {},
): Promise<AutoRecordResult> {
  const active = opts.activeOriginIds ?? []
  if (wanted.length === 0 && active.length === 0 && !hasAutoRecordings(kind)) return 'ok'
  const run = opts.reconcile ?? reconcileAutoRecordings
  const result = await run(kind, wanted, { activeOriginIds: active, now: opts.now }).catch(() => 'unavailable' as const)
  if (result === 'ok') markAutoRecordings(kind, wanted.length > 0 || active.length > 0)
  return result
}

/**
 * - Schemalägger önskade program som saknas (en gång per program, inte
 *   passerade, inte överhoppade).
 * - Tar bort en PLANERAD inspelning av samma typ bara när dess källa inte
 *   längre spelar in (`activeOriginIds`) — inte för att programmet saknas i
 *   ett svar (tablån kan vara tom precis efter start). Aldrig nära start,
 *   aldrig ett program den andra typen vill ha.
 */
export async function reconcileAutoRecordings(
  kind: AutoRecordKind,
  wanted: AutoRecordWant[],
  opts: { activeOriginIds?: string[]; now?: number; deps?: AutoRecordDeps } = {},
): Promise<AutoRecordResult> {
  const deps = opts.deps ?? defaultDeps
  const now = opts.now ?? Date.now()
  const active = new Set(opts.activeOriginIds ?? wanted.map((w) => w.originId))
  if (!deps.enabled()) return 'unavailable'

  let list: RecordingList
  try {
    list = await deps.list()
  } catch {
    // Ingen inspelningsmapp hos värden (503), äldre värd eller nätet nere.
    return 'unavailable'
  }
  const existing = new Set(list.recordings.map((r) => programKey(r.channelKey, r.programmeStart)))
  const skipped = new Set(readSkips(now).map((s) => s.key))

  const wantedByKey = new Map<string, AutoRecordWant>()
  for (const want of wanted) {
    if (want.reminder.stop <= now) continue
    const key = programKey(want.reminder.channelKey, want.reminder.start)
    if (skipped.has(key)) continue
    if (!wantedByKey.has(key)) wantedByKey.set(key, want)
  }
  lastWanted[kind] = new Set(wantedByKey.keys())
  const otherKind: AutoRecordKind = kind === 'watch' ? 'sport' : 'watch'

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
    if (active.has(rec.origin.id)) continue
    if (rec.startAt <= now + AUTO_RECORD_DELETE_GRACE_MS) continue
    if (lastWanted[otherKind].has(programKey(rec.channelKey, rec.programmeStart))) continue
    try {
      await deps.remove(rec.id)
    } catch {
      /* Nästa synk försöker igen. */
    }
  }
  return 'ok'
}
