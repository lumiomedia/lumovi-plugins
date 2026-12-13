import { useEffect, useState } from 'react'
import { getTvSettings, onTvSettingsChanged, setTvSettings, type TvSettings } from './tv/tv-settings-store'

/*
  TIMESHIFT — pausa och spola i direktsändning.

  Appen (mpv) håller en bakre buffert på disk och skickar det sökbara
  intervallet som `cacheRange` via `useMpvPlayer`. Här räknas det om till det
  kromet ritar: hur långt efter sändningen man ligger, var knoppen står och
  om man är vid live-kanten. Inställningen speglas till appen över HTTP så
  mpv får rätt optioner redan när kanalen öppnas.
*/

export interface CacheRange { start: number; end: number }

/** Så nära live-kanten (sekunder) räknas som live: etiketten visar LIVE, inte "−0:02". */
export const LIVE_EDGE_SLACK_S = 3
/** Samma sak för den lokala HLS-bufferten på Android: ExoPlayer ligger några sekunder (sitt liveoffset) efter listans slut. */
export const LIVE_EDGE_SLACK_S_HLS = 8
export const TIMESHIFT_MINUTES = [15, 30, 60, 120] as const
export type TimeshiftMinutes = (typeof TIMESHIFT_MINUTES)[number]
export const TIMESHIFT_API = '/api/live-tv/timeshift/settings'

export function timeshiftModel(a: { range: CacheRange | null; timePos: number; slackS?: number }): { available: boolean; behindMs: number; fraction: number; atLive: boolean } {
  const { range, timePos, slackS = LIVE_EDGE_SLACK_S } = a
  if (!range || !(range.end > range.start)) return { available: false, behindMs: 0, fraction: 1, atLive: true }
  const behindS = Math.max(0, range.end - timePos)
  const atLive = behindS <= slackS
  const fraction = Math.min(1, Math.max(0, (timePos - range.start) / (range.end - range.start)))
  return { available: true, behindMs: atLive ? 0 : Math.round(behindS * 1000), fraction: atLive ? 1 : fraction, atLive }
}

/** "−4:32", "−1:02:05". */
/**
 * Play efter paus: utan buffert laddas kanalen om (livekanten har rullat
 * vidare och en omladdning räddar en hängd motor); med buffert fortsätter
 * bilden där den stannade. `<video>` sköter sin egen buffert.
 */
export function resumeAction(a: { engine: 'mpv' | 'droid' | 'html'; timeshiftAvailable: boolean }): 'unpause' | 'reload' {
  return a.engine === 'html' || a.timeshiftAvailable ? 'unpause' : 'reload'
}

export function formatBehind(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m)
  return `−${h > 0 ? `${h}:` : ''}${mm}:${String(s).padStart(2, '0')}`
}

export function timeshiftBody(s: Pick<TvSettings, 'timeshiftEnabled' | 'timeshiftMinutes'>): { enabled: boolean; minutes: number } {
  return { enabled: s.timeshiftEnabled, minutes: s.timeshiftMinutes }
}

/*
  ÄLDRE APPAR: en app från före 2 h-valet gör om 120 till 30 tyst. Svaret
  bär värdet appen faktiskt använder; skiljer det sig går inställningen
  tillbaka dit och det valet döljs för den här appen (sessionen).
*/
const unsupported = new Set<number>()
const choiceListeners = new Set<() => void>()

export function timeshiftMinuteChoices(): number[] {
  return TIMESHIFT_MINUTES.filter((m) => !unsupported.has(m))
}

export function onTimeshiftMinuteChoicesChanged(listener: () => void): () => void {
  choiceListeners.add(listener)
  return () => { choiceListeners.delete(listener) }
}

export function __resetTimeshiftHostForTests(): void {
  unsupported.clear()
}

export function __markTimeshiftUnsupportedForTests(minutes: number): void {
  unsupported.add(minutes)
}

/** Nästa val i bläddringen (TV/telefon), bara bland dem appen klarar. */
export function nextTimeshiftChoice(current: number): TimeshiftMinutes {
  const choices = timeshiftMinuteChoices()
  const i = choices.indexOf(current)
  return choices[(i + 1) % choices.length] as TimeshiftMinutes
}

/** Ritar om när ett val visat sig saknas i appen. */
export function useTimeshiftMinuteChoices(): number[] {
  const [, bump] = useState(0)
  useEffect(() => onTimeshiftMinuteChoicesChanged(() => bump((n) => n + 1)), [])
  return timeshiftMinuteChoices()
}

/** Appens svar: värdet den faktiskt använder, eller null (äldre app/nätfel). */
export async function pushTimeshiftSettings(s: { enabled: boolean; minutes: number }): Promise<{ enabled: boolean; minutes: number } | null> {
  try {
    const res = await fetch(TIMESHIFT_API, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(s) })
    const body = (await res.json()) as { enabled?: unknown; minutes?: unknown }
    return typeof body?.minutes === 'number' ? { enabled: body.enabled === true, minutes: body.minutes } : null
  } catch {
    // Äldre app utan rutten, eller nätfel: bufferten blir bara av.
    return null
  }
}

function applyHostAnswer(sent: { minutes: number }, answer: { minutes: number } | null): void {
  if (!answer || answer.minutes === sent.minutes) return
  if (!(TIMESHIFT_MINUTES as readonly number[]).includes(answer.minutes)) return
  unsupported.add(sent.minutes)
  choiceListeners.forEach((l) => l())
  if (getTvSettings().timeshiftMinutes === sent.minutes) setTvSettings({ timeshiftMinutes: answer.minutes as TimeshiftMinutes })
}

/** Speglar inställningen till appen nu och vid varje ändring. */
export function startTimeshiftSettingsSync(): () => void {
  const push = (body: { enabled: boolean; minutes: number }) => {
    void pushTimeshiftSettings(body).then((answer) => applyHostAnswer(body, answer))
  }
  let last = JSON.stringify(timeshiftBody(getTvSettings()))
  push(JSON.parse(last) as { enabled: boolean; minutes: number })
  return onTvSettingsChanged(() => {
    const next = JSON.stringify(timeshiftBody(getTvSettings()))
    if (next === last) return
    last = next
    push(JSON.parse(next) as { enabled: boolean; minutes: number })
  })
}
