import { useEffect, useState } from 'react'
import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'
import { epgLinkSignature, onEpgLinksChanged } from './epg-link'

/**
 * FÖRSKJUT TABLÅN. Många IPTV-leverantörer märker tablåns tider med fel zon
 * (lokal tid som `+0000`), och då ligger hela guiden jämna timmar fel trots
 * att enhetens klocka står rätt (feedback 2026-10-25: "I want the guide to
 * follow my time"). Andra IPTV-appar har samma inställning (`tvg-shift`).
 *
 * Förskjutningen läggs på i klienten (`index-client.ts`, sportdagen och
 * länkningen): frågefönstret mot värden flyttas bakåt och programmens tider
 * framåt med lika mycket. Värdens butik rörs inte, så ingen ny app behövs och
 * inget behöver hämtas om. Cacherna har förskjutningen i nyckeln.
 *
 * Gäller hela guiden (alla EPG-källor). Minuter, steg om 30, ±12 h.
 */
const KEY = 'live_tv_epg_shift_v1'
export const EPG_SHIFT_LIMIT_MIN = 12 * 60
export const EPG_SHIFT_STEP_MIN = 30

const clamp = (min: number): number => {
  if (!Number.isFinite(min)) return 0
  const stepped = Math.round(min / EPG_SHIFT_STEP_MIN) * EPG_SHIFT_STEP_MIN
  return Math.max(-EPG_SHIFT_LIMIT_MIN, Math.min(EPG_SHIFT_LIMIT_MIN, stepped))
}

export function getEpgShiftMinutes(): number {
  const raw = readPluginJson<number | null>(LIVE_TV_PLUGIN_ID, KEY, null)
  return typeof raw === 'number' ? clamp(raw) : 0
}

export function setEpgShiftMinutes(min: number): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, KEY, clamp(min))
}

export const epgShiftMs = (): number => getEpgShiftMinutes() * 60_000

/**
 * FÖRSKJUTNING PER KANAL (2026-12-13). Ibland är bara EN kanals tablå fel
 * (en annan zon, en "+1"-kanal som delar tablå med originalet). Läggs ovanpå
 * den globala, per kanalnyckel; samma steg och gräns. Klienten frågar värden
 * med varje kanals eget fönster (index-client.ts).
 */
const CHANNEL_KEY = 'live_tv_epg_channel_shift_v1'

export function getChannelEpgShifts(): Record<string, number> {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, CHANNEL_KEY, null)
  const out: Record<string, number> = {}
  if (raw && typeof raw === 'object') {
    for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
      const min = typeof value === 'number' ? clamp(value) : 0
      if (key && min !== 0) out[key] = min
    }
  }
  return out
}

/** 0 tar bort kanalens egen förskjutning. */
export function setChannelEpgShift(key: string, min: number): void {
  const next = getChannelEpgShifts()
  const clamped = clamp(min)
  if (clamped === 0) delete next[key]
  else next[key] = clamped
  writePluginJson(LIVE_TV_PLUGIN_ID, CHANNEL_KEY, next)
}

export function useChannelEpgShifts(): Record<string, number> {
  const [value, setValue] = useState(getChannelEpgShifts)
  useEffect(() => onPluginStorageChanged(LIVE_TV_PLUGIN_ID, CHANNEL_KEY, () => setValue(getChannelEpgShifts())), [])
  return value
}

/** Kanalens totala förskjutning (global + egen) i ms. */
/**
 * Global + per kanal som en sträng, för hooks som ska hämta om när någon av
 * dem ändras (guiden och nu/nästa; granskning 2026-12-13 — förut syntes en ny
 * förskjutning först när guiden monterades om).
 */
export function useEpgShiftSignature(): string {
  // Guidekopplingarna (epg-link.ts) ingår: en ny koppling ska synas direkt.
  const read = () => `${getEpgShiftMinutes()}|${channelEpgShiftSignature()}|${epgLinkSignature()}`
  const [value, setValue] = useState(read)
  useEffect(() => {
    const update = () => setValue(read())
    const offGlobal = onPluginStorageChanged(LIVE_TV_PLUGIN_ID, KEY, update)
    const offChannel = onPluginStorageChanged(LIVE_TV_PLUGIN_ID, CHANNEL_KEY, update)
    const offLinks = onEpgLinksChanged(update)
    return () => { offGlobal(); offChannel(); offLinks() }
  }, [])
  return value
}

export function channelEpgShiftMs(key: string, shifts: Record<string, number> = getChannelEpgShifts()): number {
  return (getEpgShiftMinutes() + (shifts[key] ?? 0)) * 60_000
}

/** Kort signatur av kanalernas förskjutningar — för cachenycklar. */
export function channelEpgShiftSignature(shifts: Record<string, number> = getChannelEpgShifts()): string {
  return Object.keys(shifts).sort().map((key) => `${key}=${shifts[key]}`).join(',')
}

/** Nycklarna grupperade per total förskjutning (ms), i ursprunglig ordning. */
export function groupKeysByShift(keys: readonly string[], shifts: Record<string, number> = getChannelEpgShifts()): Map<number, string[]> {
  const groups = new Map<number, string[]>()
  for (const key of keys) {
    const ms = channelEpgShiftMs(key, shifts)
    const group = groups.get(ms)
    if (group) group.push(key)
    else groups.set(ms, [key])
  }
  return groups
}

/** Nästa steg uppåt eller nedåt, inom gränsen. */
export function stepEpgShift(min: number, dir: 1 | -1): number {
  return clamp(min + dir * EPG_SHIFT_STEP_MIN)
}

/** Ett program med tiderna flyttade (`null` passerar). */
export function shiftTimes<T extends { start: number; stop: number }>(p: T, ms: number): T
export function shiftTimes<T extends { start: number; stop: number }>(p: T | null | undefined, ms: number): T | null
export function shiftTimes<T extends { start: number; stop: number }>(p: T | null | undefined, ms: number): T | null {
  if (!p) return null
  return ms === 0 ? p : { ...p, start: p.start + ms, stop: p.stop + ms }
}

/** "+2 h", "−1 h 30 min", "0" — för inställningsraden. */
export function formatEpgShift(min: number): string {
  if (min === 0) return '0'
  const sign = min > 0 ? '+' : '−'
  const abs = Math.abs(min)
  const h = Math.floor(abs / 60)
  const m = abs % 60
  return `${sign}${h ? `${h} h` : ''}${h && m ? ' ' : ''}${m ? `${m} min` : ''}`
}
