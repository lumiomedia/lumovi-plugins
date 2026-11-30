'use client'

import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, channelKey } from '../live-tv-data'
import { reminderId, replaceSportReminders, type Reminder } from '../reminders'
import { reconcileAutoRecordings, reconcileIfNeeded, type AutoRecordWant } from '../auto-record'
import { fetchSportDay, localDayKey, shiftDay } from './sport-epg'
import { matchTitle, sourceChannel, type SportDay, type SportMatch } from './sport-model'
import { followState, rankedSources, statusAt } from './sport-day-model'
import {
  SPORT_ALERT_SKIP_KEY, SPORT_FOLLOWS_KEY, SPORT_OVERRIDES_KEY, SPORT_SETTINGS_KEY, getAlertSkips, getFollows, getOverrides, getSportSettings,
  followAlert, followOriginId, type KickoffAlert, type SportFollow, type SportOverrides,
} from './sport-store'

/*
  AVSPARKSNOTISEN = VANLIGA PÅMINNELSER.

  Följda lags kommande matcher blir `Reminder` med `origin: 'sport'` och en
  egen förvarning. Schemaläggaren i `reminders.ts` visar dem som vilken
  påminnelse som helst — bara medan appen körs (spec). Synken läser dagen
  lokalt (`/sport/day`) och anropar ingenting alls när inget följs.
*/

export const KICKOFF_LEAD_MS = { '15': 15 * 60_000, kickoff: 0 } as const

/*
  REPRISER EN ANNAN DAG (tm34fun 2026-11-30: notis om Arsenal - Man City
  dagen efter matchen).

  Appen märker en sändning som repris när beskrivningen har ett annat
  sändningsdatum, eller när samma match sänts LIVE tidigare SAMMA dag. En
  repris dagen efter utan datum gick därför igenom som en ny match: i Jerrys
  tablå sändes matchen 17:25 med live-markering, och dagen efter fanns tre
  sändningar utan markering (03:30, 09:00, 17:00) — alla `rerun: false`.

  Pluginet minns därför när en följd match sänts med live-markering
  (`sport_live_seen_v1`, några dagar, bara följda matcher), och en senare
  sändning UTAN markering av samma match räknas som repris. Inom tre timmar
  från livestarten är det samma sändning (förprogram, sen start), inte en
  repris. En sändning som själv bär markeringen är aldrig en repris här.
*/
export const SPORT_LIVE_SEEN_KEY = 'sport_live_seen_v1'
const LIVE_SEEN_KEEP_MS = 5 * 86_400_000
const SAME_AIRING_MS = 3 * 3_600_000
export type LiveSeen = Record<string, number>

export function matchIdentity(m: Pick<SportMatch, 'leagueKey' | 'homeKey' | 'awayKey'>): string | null {
  return m.homeKey && m.awayKey ? `${m.leagueKey}|${m.homeKey}|${m.awayKey}` : null
}

const airedLive = (m: SportMatch): boolean => !m.rerun && m.sources.some((s) => s.liveFlag)

/** Senare sändning, utan live-markering, av en match som redan sänts live. */
export function isLaterReplay(m: SportMatch, seen: LiveSeen): boolean {
  if (m.rerun) return true
  if (airedLive(m)) return false
  const id = matchIdentity(m)
  const liveAt = id ? seen[id] : undefined
  return liveAt !== undefined && m.start - liveAt >= SAME_AIRING_MS
}

/** Minnet efter en läsning: gamla poster bort, följda livesändningar in (tidigaste starten vinner). */
export function recordLiveAirings(seen: LiveSeen, days: (SportDay | null)[], follows: SportFollow[], now: number): LiveSeen {
  const out: LiveSeen = {}
  for (const [id, at] of Object.entries(seen)) if (typeof at === 'number' && now - at < LIVE_SEEN_KEEP_MS) out[id] = at
  for (const day of days) {
    for (const m of day?.matches ?? []) {
      if (!airedLive(m) || !followState(m, follows).any) continue
      const id = matchIdentity(m)
      if (id && (out[id] === undefined || m.start < out[id]!)) out[id] = m.start
    }
  }
  return out
}

function getLiveSeen(): LiveSeen {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, SPORT_LIVE_SEEN_KEY, {})
  return raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as LiveSeen) : {}
}

/** Gårdagen läses en gång per dag (den räcker för minnet); `/sport/day` är dyr. */
let yesterdayReadFor: string | null = null
export function __resetSportAlertsForTests(): void { yesterdayReadFor = null }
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
  /** Följda matcher som redan sänts live (`recordLiveAirings`). */
  liveSeen: LiveSeen = {},
): Reminder[] {
  if (!anyAlertOn(follows, alert)) return []
  const out: Reminder[] = []
  for (const day of days) {
    for (const m of day?.matches ?? []) {
      if (isLaterReplay(m, liveSeen) || m.id in skip || statusAt(m, now) !== 'upcoming') continue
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
  liveSeen: LiveSeen = {},
): AutoRecordWant[] {
  const recording = follows.filter((f) => f.record === true)
  if (recording.length === 0) return []
  const out: AutoRecordWant[] = []
  for (const day of days) {
    for (const m of day?.matches ?? []) {
      if (isLaterReplay(m, liveSeen) || statusAt(m, now) !== 'upcoming') continue
      const owner = recording.find((f) => followState(m, [f]).any)
      if (!owner) continue
      const reminder = matchReminder(m, overrides, now, KICKOFF_LEAD_MS['15'])
      if (reminder) out.push({ originId: followOriginId(owner), reminder, matchId: m.id })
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
  // Gårdagens livesändningar till minnet (en gång per dag): en repris i dag
  // av gårdagens match känns annars inte igen om appen inte gick i går.
  const yesterday = yesterdayReadFor === today ? null : await fetchSportDay(shiftDay(today, -1), now).catch(() => null)
  if (yesterday) yesterdayReadFor = today
  const before = getLiveSeen()
  const liveSeen = recordLiveAirings(before, [yesterday, ...days], follows, now)
  if (JSON.stringify(liveSeen) !== JSON.stringify(before)) writePluginJson(LIVE_TV_PLUGIN_ID, SPORT_LIVE_SEEN_KEY, liveSeen)
  const reminders = kickoffReminders(days, follows, alert, getOverrides(), now, getAlertSkips(), liveSeen)
  const skips = getAlertSkips()
  const wants = kickoffWants(days, follows, getOverrides(), now, liveSeen)
  // Aktiva källor = följningar som spelar in; deras planerade får stå kvar även
  // om en dag inte gick att läsa.
  const activeOriginIds = follows.filter((f) => f.record === true).map(followOriginId)
  const recorded = await reconcileIfNeeded('sport', wants, { activeOriginIds, now, reconcile })
  // Spelas ingenting in: påminn om matcherna i stället (en gång per sändning,
  // inte de användaren bockat av).
  const extra = recorded !== 'ok'
    ? wants.filter((w) => !(w.matchId && w.matchId in skips)).map((w) => w.reminder).filter((r) => !reminders.some((x) => x.id === r.id))
    : []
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
