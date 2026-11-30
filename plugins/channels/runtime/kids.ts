/**
 * Barnprofilen sedd från Kanaler. Med en aktiv barnprofil visas och spelas
 * bara titlar som värdens åldersregister godkänt för barnets gräns
 * (SDK:ns `kidsAllowedTitles`, kärnans lib/kids/ratings-client.ts).
 *
 * Regeln: okänt = inte godkänt. En post utan TMDb-id, en titel vars
 * kontroll pågår, ett fel i registret och en äldre värd utan
 * `kidsAllowedTitles` ger alla "dold och ej spelbar" — inget okontrollerat
 * visas någonsin. Avsnitt kontrolleras på seriens TMDb-id.
 *
 * Svaren cachas per session; ett nej prövas om efter en stund (registret kan
 * ha saknat titeln), ett fel cachas inte alls. Ändrade barninställningar
 * (ny åldersgräns, profilbyte) släpper alla svar.
 *
 * SDK:n läses DYNAMISKT (som channel-locks i Live TV): exporterna saknas på
 * äldre värdar och i testernas mockar, och en saknad export får aldrig fälla
 * pluginet — den räknas som "barnprofil okänd" och stänger, inte öppnar.
 */
import { useEffect, useState } from 'react'
import * as sdk from '@/lib/plugin-sdk'

type KidsRef = { type: 'movie' | 'tv'; id: number }
type KidsBridge = {
  isKidsProfileActive?: () => boolean
  onKidsSettingsChanged?: (cb: () => void) => () => void
  kidsAllowedTitles?: (items: KidsRef[]) => Promise<Map<string, boolean>>
}

function bridgeFn<K extends keyof KidsBridge>(name: K): KidsBridge[K] | undefined {
  try {
    const fn = (sdk as unknown as KidsBridge)[name]
    return typeof fn === 'function' ? fn : undefined
  } catch {
    return undefined
  }
}

/** Är en barnprofil aktiv? En värd utan exporten har ingen barnprofil. */
export function kidsActive(): boolean {
  const fn = bridgeFn('isKidsProfileActive')
  try {
    return fn ? fn() === true : false
  } catch {
    return false
  }
}

/** Det enda en post behöver för kontrollen. */
export interface KidsCheckable { kind: 'movie' | 'episode'; tmdbId?: number }

/** Registrets nyckel för posten (`movie:1`, avsnitt på serien `tv:2`), null utan TMDb-id. */
export function kidsKeyOf(item: KidsCheckable): string | null {
  const id = item.tmdbId
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
  return `${item.kind === 'movie' ? 'movie' : 'tv'}:${id}`
}

/** Ett nej prövas om efter så här lång tid. */
const DENIED_RETRY_MS = 5 * 60_000

const verdicts = new Map<string, { ok: boolean; at: number }>()
const inflight = new Set<string>()
const listeners = new Set<() => void>()
let version = 0
/** Ökar när barninställningarna ändras; ett svar från en äldre generation slängs. */
let generation = 0
let unsubscribeSettings: (() => void) | null = null

function notify(): void {
  version += 1
  for (const fn of [...listeners]) fn()
}

/** Lyssnar på barninställningarna första gången något frågar. */
function watchSettings(): void {
  if (unsubscribeSettings) return
  const on = bridgeFn('onKidsSettingsChanged')
  if (!on) return
  try {
    unsubscribeSettings = on(() => {
      generation += 1
      verdicts.clear()
      inflight.clear()
      notify()
    })
  } catch { /* utan lyssnare gäller svaren tills sessionen slutar */ }
}

/** Synkront: får posten visas/spelas? Utan barnprofil alltid ja. */
export function kidsApproved(item: KidsCheckable): boolean {
  if (!kidsActive()) return true
  watchSettings()
  const key = kidsKeyOf(item)
  return key != null && verdicts.get(key)?.ok === true
}

/** Bara godkända poster (i ordning). Utan barnprofil samma lista orörd. */
export function filterKidsApproved<T extends KidsCheckable>(items: T[]): T[] {
  if (!kidsActive()) return items
  return items.filter(kidsApproved)
}

const needsCheck = (key: string, now: number): boolean => {
  const v = verdicts.get(key)
  return !v || (!v.ok && now - v.at > DENIED_RETRY_MS)
}

/** Väntar någon post fortfarande på ett svar som kan komma? */
export function kidsPending(items: KidsCheckable[]): boolean {
  if (!kidsActive() || !bridgeFn('kidsAllowedTitles')) return false
  return items.some((item) => {
    const key = kidsKeyOf(item)
    return key != null && !verdicts.has(key)
  })
}

/** Frågar registret om de poster som saknar svar (en gång per titel). */
export async function requestKidsVerdicts(items: KidsCheckable[]): Promise<void> {
  if (!kidsActive()) return
  watchSettings()
  const ask = bridgeFn('kidsAllowedTitles')
  if (!ask) return
  const now = Date.now()
  const refs: KidsRef[] = []
  const keys: string[] = []
  for (const item of items) {
    const key = kidsKeyOf(item)
    if (key == null || inflight.has(key) || keys.includes(key) || !needsCheck(key, now)) continue
    keys.push(key)
    refs.push({ type: item.kind === 'movie' ? 'movie' : 'tv', id: item.tmdbId! })
  }
  if (refs.length === 0) return
  for (const key of keys) inflight.add(key)
  const asked = generation
  try {
    const answer = await ask(refs)
    // Inställningarna ändrades medan frågan gick: svaret gäller en annan gräns.
    if (generation !== asked) return
    const at = Date.now()
    for (const key of keys) verdicts.set(key, { ok: answer.get(key) === true, at })
    notify()
  } catch {
    // Fel cachas inte: posterna förblir dolda och prövas igen nästa gång.
  } finally {
    if (generation === asked) for (const key of keys) inflight.delete(key)
  }
}

/** Ändringsräknare för vyer: ökar när svar kommer in eller inställningarna ändras. */
export function useKidsVersion(): number {
  const [v, setV] = useState(version)
  useEffect(() => {
    watchSettings()
    const fn = () => setV(version)
    listeners.add(fn)
    fn()
    return () => { listeners.delete(fn) }
  }, [])
  return v
}

export function __resetKidsForTests(): void {
  verdicts.clear()
  inflight.clear()
  listeners.clear()
  unsubscribeSettings?.()
  unsubscribeSettings = null
  version = 0
  generation = 0
}
