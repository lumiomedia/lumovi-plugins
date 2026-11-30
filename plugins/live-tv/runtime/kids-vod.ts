// runtime/kids-vod.ts
//
// IPTV-bibliotekets filmer och serier (VOD) i barnprofilen. Live-kanalerna
// följer bara `liveTv` (kids.ts); titlarna i biblioteket följer dessutom
// barnets åldersgräns:
//
//   · En titel MED TMDb-träff visas och spelas bara när värdens åldersregister
//     (SDK:ns `kidsAllowedTitles`) godkänt den. Inte godkänd, okänd gräns,
//     kontroll som pågår och fel i registret = dold och inte spelbar.
//   · En titel UTAN TMDb-träff döljs, utom när föräldern slagit på
//     `allowUnratedAddons`.
//   · En äldre värd utan `kidsAllowedTitles`: inget med TMDb-id visas (fail
//     closed).
//
// Svaren cachas per session (serier på seriens tv-id); ett nej prövas om
// efter en stund, ett fel cachas inte, och ändrade barninställningar släpper
// allt. SDK:n läses dynamiskt: en saknad export (äldre värd) får aldrig fälla
// pluginet — den stänger, den öppnar inte.

import { useEffect, useState } from 'react'
import * as sdk from '@/lib/plugin-sdk'
import type { VodItem } from './vod-client'

type KidsRef = { type: 'movie' | 'tv'; id: number }
type KidsBridge = {
  isKidsProfileActive?: () => boolean
  getKidsSettings?: () => { allowUnratedAddons?: boolean }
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

function kidsActive(): boolean {
  const fn = bridgeFn('isKidsProfileActive')
  try { return fn ? fn() === true : false } catch { return false }
}

function allowUnrated(): boolean {
  const fn = bridgeFn('getKidsSettings')
  try { return fn ? fn().allowUnratedAddons === true : false } catch { return false }
}

type Checkable = Pick<VodItem, 'kind' | 'tmdbId'>

/** Registrets nyckel (`movie:1`, `tv:2`), null utan TMDb-träff. */
export function vodKidsKey(item: Checkable): string | null {
  const id = item.tmdbId
  if (typeof id !== 'number' || !Number.isInteger(id) || id <= 0) return null
  return `${item.kind === 'series' ? 'tv' : 'movie'}:${id}`
}

/** Ett nej prövas om efter så här lång tid (registret kan ha saknat titeln). */
const DENIED_RETRY_MS = 5 * 60_000

const verdicts = new Map<string, { ok: boolean; at: number }>()
const inflight = new Map<string, Promise<void>>()
const listeners = new Set<() => void>()
let version = 0
let generation = 0
let unsubscribeSettings: (() => void) | null = null

function notify(): void {
  version += 1
  for (const fn of [...listeners]) fn()
}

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
  } catch { /* utan lyssnare gäller svaren sessionen ut */ }
}

/** Synkront: får titeln visas och spelas? Vanlig profil: alltid. */
export function vodKidsAllowed(item: Checkable): boolean {
  if (!kidsActive()) return true
  watchSettings()
  const key = vodKidsKey(item)
  if (key == null) return allowUnrated()
  return verdicts.get(key)?.ok === true
}

/** Bara tillåtna titlar, i ordning. Vanlig profil: samma lista orörd. */
export function filterVodForKids<T extends Checkable>(items: T[]): T[] {
  if (!kidsActive()) return items
  return items.filter(vodKidsAllowed)
}

/** Väntar någon titel på ett svar som kan komma? */
export function vodKidsPending(items: Checkable[]): boolean {
  if (!kidsActive() || !bridgeFn('kidsAllowedTitles')) return false
  return items.some((item) => {
    const key = vodKidsKey(item)
    return key != null && !verdicts.has(key)
  })
}

/** Frågar registret om titlar som saknar svar (en gång per titel). */
export async function requestVodKidsVerdicts(items: Checkable[]): Promise<void> {
  if (!kidsActive()) return
  watchSettings()
  const ask = bridgeFn('kidsAllowedTitles')
  if (!ask) return
  const now = Date.now()
  const refs: KidsRef[] = []
  const keys: string[] = []
  const waits: Promise<void>[] = []
  for (const item of items) {
    const key = vodKidsKey(item)
    if (key == null || keys.includes(key)) continue
    const running = inflight.get(key)
    if (running) { waits.push(running); continue }
    const v = verdicts.get(key)
    if (v && (v.ok || now - v.at <= DENIED_RETRY_MS)) continue
    keys.push(key)
    refs.push({ type: item.kind === 'series' ? 'tv' : 'movie', id: item.tmdbId! })
  }
  if (refs.length > 0) {
    const asked = generation
    const job = (async () => {
      try {
        const answer = await ask(refs)
        if (generation !== asked) return
        const at = Date.now()
        for (const key of keys) verdicts.set(key, { ok: answer.get(key) === true, at })
        notify()
      } catch {
        // Fel cachas inte: titlarna förblir dolda och prövas igen nästa gång.
      } finally {
        if (generation === asked) for (const key of keys) inflight.delete(key)
      }
    })()
    for (const key of keys) inflight.set(key, job)
    waits.push(job)
  }
  await Promise.all(waits)
}

/** För uppspelning: frågar vid behov och svarar för just den här titeln. */
export async function ensureVodKidsAllowed(item: Checkable): Promise<boolean> {
  if (!kidsActive()) return true
  await requestVodKidsVerdicts([item])
  return vodKidsAllowed(item)
}

/** Ändringsräknare för vyer: ökar när svar kommer in eller inställningarna ändras. */
export function useVodKidsVersion(): number {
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

export function __resetVodKidsForTests(): void {
  verdicts.clear()
  inflight.clear()
  listeners.clear()
  unsubscribeSettings?.()
  unsubscribeSettings = null
  version = 0
  generation = 0
}
