'use client'

import { onPluginStorageChanged } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, channelKey } from '../live-tv-data'
import { reminderId, replaceSportReminders, type Reminder } from '../reminders'
import { reconcileAutoRecordings, reconcileIfNeeded, type AutoRecordWant } from '../auto-record'
import { fetchSportDay, localDayKey, shiftDay } from './sport-epg'
import { matchTitle, sourceChannel, type SportDay } from './sport-model'
import { followState, rankedSources, statusAt } from './sport-day-model'
import {
  SPORT_ALERT_SKIP_KEY, SPORT_FOLLOWS_KEY, SPORT_OVERRIDES_KEY, SPORT_SETTINGS_KEY, getAlertSkips, getFollows, getOverrides, getSportSettings,
  followAlert, type KickoffAlert, type SportFollow, type SportOverrides,
} from './sport-store'

/*
  AVSPARKSNOTISEN = VANLIGA PÅMINNELSER.

  Följda lags kommande matcher blir `Reminder` med `origin: 'sport'` och en
  egen förvarning. Schemaläggaren i `reminders.ts` visar dem som vilken
  påminnelse som helst — bara medan appen körs (spec). Synken läser dagen
  lokalt (`/sport/day`) och anropar ingenting alls när inget följs.
*/

export const KICKOFF_LEAD_MS = { '15': 15 * 60_000, kickoff: 0 } as const
export const SPORT_ALERT_SYNC_MS = 30 * 60_000

/** Finns det någon klocka på alls? Annars behöver synken inte läsa någon dag. */
export const anyAlertOn = (follows: SportFollow[], global: KickoffAlert) => follows.some((f) => followAlert(f, global) !== 'off')
const EARLIEST: KickoffAlert[] = ['15', 'kickoff']

export function kickoffReminders(
  days: (SportDay | null)[],
  follows: SportFollow[],
  alert: KickoffAlert,
  overrides: SportOverrides,
  now: number,
  /** Matcher där användaren bockat av påminnelsen (`sport_alert_skip_v1`). */
  skip: Record<string, number> = {},
): Reminder[] {
  if (!anyAlertOn(follows, alert)) return []
  const out: Reminder[] = []
  for (const day of days) {
    for (const m of day?.matches ?? []) {
      if (m.rerun || m.id in skip || statusAt(m, now) !== 'upcoming') continue
      // Flera följda på samma match (lag + liga): den tidigaste förvarningen gäller.
      const wanted = new Set(follows.filter((f) => followState(m, [f]).any).map((f) => followAlert(f, alert)))
      const lead = EARLIEST.find((a) => wanted.has(a))
      if (!lead) continue
      const reminder = matchReminder(m, overrides, now, KICKOFF_LEAD_MS[lead as '15' | 'kickoff'])
      if (reminder) out.push(reminder)
    }
  }
  return out
}

type Match = NonNullable<SportDay['matches']>[number]

/** Matchens sändning som påminnelse (bästa källan), eller null utan källa. */
function matchReminder(m: Match, overrides: SportOverrides, now: number, leadMs: number): Reminder | null {
  const source = rankedSources(m, overrides)[0]
  if (!source) return null
  const channel = sourceChannel(source)
  return {
    id: reminderId(channel, { start: source.programmeStart }),
    channelKey: channelKey(channel),
    channelName: channel.name,
    channelUrl: channel.url,
    channelLogo: channel.logo ?? null,
    channelGroup: channel.group,
    channelTvgId: channel.tvgId,
    title: matchTitle(m),
    start: source.programmeStart,
    stop: source.programmeStop,
    createdAt: now,
    leadMs,
    origin: 'sport',
  }
}

export const followOriginId = (f: Pick<SportFollow, 'sport' | 'kind' | 'key'>) => `${f.sport}:${f.kind}:${f.key}`
const anyRecordOn = (follows: SportFollow[]) => follows.some((f) => f.record === true)

/**
 * Matcher som ska SPELAS IN (följningar med `record`), en per match. Källan
 * (`originId`) är den första inspelande följningen som matchen gäller.
 */
export function kickoffWants(
  days: (SportDay | null)[],
  follows: SportFollow[],
  overrides: SportOverrides,
  now: number,
): AutoRecordWant[] {
  const recording = follows.filter((f) => f.record === true)
  if (recording.length === 0) return []
  const out: AutoRecordWant[] = []
  for (const day of days) {
    for (const m of day?.matches ?? []) {
      if (m.rerun || statusAt(m, now) !== 'upcoming') continue
      const owner = recording.find((f) => followState(m, [f]).any)
      if (!owner) continue
      const reminder = matchReminder(m, overrides, now, KICKOFF_LEAD_MS['15'])
      if (reminder) out.push({ originId: followOriginId(owner), reminder })
    }
  }
  return out
}

export async function syncKickoffReminders(
  now: number = Date.now(),
  deps: { reconcile?: typeof reconcileAutoRecordings } = {},
): Promise<void> {
  const reconcile = deps.reconcile ?? reconcileAutoRecordings
  const follows = getFollows()
  const { alert } = getSportSettings()
  if (!anyAlertOn(follows, alert) && !anyRecordOn(follows)) {
    replaceSportReminders([], now)
    // Ingen spelar in längre: planerade sportinspelningar ska bort.
    await reconcileIfNeeded('sport', [], { now, reconcile })
    return
  }
  const today = localDayKey(now)
  const days = await Promise.all([today, shiftDay(today, 1)].map((day) => fetchSportDay(day, now).catch(() => null)))
  const reminders = kickoffReminders(days, follows, alert, getOverrides(), now, getAlertSkips())
  // En dag som inte gick att läsa: rör inte de planerade (keep alla sport-källor).
  const incomplete = days.some((d) => d === null)
  const wants = kickoffWants(days, follows, getOverrides(), now)
  const keepOriginIds = incomplete ? follows.filter((f) => f.record === true).map(followOriginId) : []
  const recorded = await reconcileIfNeeded('sport', wants, { keepOriginIds, now, reconcile })
  // Utan Plus spelas ingenting in: påminn om matcherna i stället (en gång per sändning).
  const extra = recorded === 'locked' ? wants.map((w) => w.reminder).filter((r) => !reminders.some((x) => x.id === r.id)) : []
  replaceSportReminders([...reminders, ...extra], now)
}

/** Första synken väntar så att appstarten (och en film som startas direkt) inte delar tid med EPG-läsningen. */
export const SPORT_ALERT_START_DELAY_MS = 60_000

const hidden = () => typeof document !== 'undefined' && document.visibilityState === 'hidden'

/*
  `/sport/day` läser hela EPG-lagret till minnet. Därför: aldrig medan appen
  ligger i bakgrunden (Android släpper lagret där — en tick skulle läsa in det
  igen), och inte förrän en stund efter start. Blir appen synlig igen körs en
  ikappsynk.
*/
export function startSportAlertSync(): () => void {
  let stopped = false
  let ready = false
  const run = () => {
    if (stopped || !ready || hidden()) return
    void syncKickoffReminders().catch(() => {})
  }
  const startTimer = window.setTimeout(() => {
    ready = true
    run()
  }, SPORT_ALERT_START_DELAY_MS)
  const timer = window.setInterval(run, SPORT_ALERT_SYNC_MS)
  const onVisibility = () => { if (!hidden()) run() }
  document.addEventListener('visibilitychange', onVisibility)
  const offs = [SPORT_FOLLOWS_KEY, SPORT_SETTINGS_KEY, SPORT_OVERRIDES_KEY, SPORT_ALERT_SKIP_KEY].map((key) => onPluginStorageChanged(LIVE_TV_PLUGIN_ID, key, run))
  return () => {
    stopped = true
    window.clearTimeout(startTimer)
    window.clearInterval(timer)
    document.removeEventListener('visibilitychange', onVisibility)
    for (const off of offs) off()
  }
}
