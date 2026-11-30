'use client'

import { useEffect, useState } from 'react'
import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, type M3uChannel } from './live-tv-data'

/**
 * NYLIGEN TILLAGDA KANALER (Jerry 2026-11-30).
 *
 * Indexet har inget tilläggsdatum: appens Xtream-import läser inte panelens
 * `added`. Men panelen numrerar sina strömmar löpande, och id:t står sist i
 * varje kanals adress (`…/live/<user>/<pass>/<id>.ts`, eller `…/<user>/<pass>/<id>`
 * i en get.php-lista). Högst id = nyast. Det ger raden utan ett enda
 * leverantörsanrop och utan att spara kanallistan.
 *
 * FAMILJ = allt i adressen före id:t. Ett Xtream-konto ger en familj med alla
 * sina kanaler; id:n jämförs bara inom en familj (två leverantörers id säger
 * ingenting om varandra). En familj med färre än `MIN_FAMILY` kanaler räknas
 * inte — en vanlig M3U-lista med blandade adresser ska inte få en rad ur
 * slumpvisa siffror i filnamn.
 *
 * "NY"-MÄRKET kräver ett datum. Per familj sparas bara det högsta id som setts
 * och, när det växer, en sats `{ from, at }`: kanaler över `from` sågs första
 * gången vid `at`. Några tal per konto — aldrig kanalerna själva (lagringen
 * synkas mellan enheter och har ett tak på Android). Första gången en familj
 * ses är en baslinje: inget märks som nytt då.
 *
 * Familjenyckeln är en hash: adressen bär användarnamn och lösenord.
 */

export const RECENTLY_ADDED_COUNT = 10
/** Så länge en kanal bär Ny-märket efter att den först setts. */
export const NEW_FOR_MS = 7 * 86_400_000
export const RECENTLY_ADDED_MARKS_KEY = 'recently_added_marks'
const MIN_FAMILY = 10
const MAX_BATCHES = 12
const BATCH_KEEP_MS = 60 * 86_400_000

export interface FamilyMark {
  /** Högsta id som setts i familjen. */
  max: number
  /** Stigande `from`: id över `from` sågs första gången vid `at` (ms). */
  batches: { from: number; at: number }[]
}
export type RecentlyAddedMarks = Record<string, FamilyMark>

export interface RecentlyAddedItem {
  channel: M3uChannel
  /** När kanalen först sågs; `null` = fanns redan vid baslinjen. */
  addedAt: number | null
}

const ID_RE = /^(.+)\/(\d{1,10})(?:\.[A-Za-z0-9]{1,5})?$/

/** Familj + id ur en kanaladress, eller null när sista ledet inte är ett id. */
export function streamAddress(url: string): { family: string; id: number } | null {
  const clean = url.split(/[?#]/, 1)[0] ?? ''
  const match = ID_RE.exec(clean)
  if (!match) return null
  const id = Number(match[2])
  if (!Number.isSafeInteger(id) || id <= 0) return null
  return { family: match[1]!, id }
}

/** FNV-1a 32 bit, base36 — kort och stabil, ingen hemlighet i klartext. */
export function familyKey(family: string): string {
  let hash = 0x811c9dc5
  for (let i = 0; i < family.length; i++) {
    hash ^= family.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(36)
}

/** Familjernas kanaler med id, bara familjer stora nog att räknas. */
function families<T extends { url: string }>(channels: readonly T[]): Map<string, { item: T; id: number }[]> {
  const all = new Map<string, { item: T; id: number }[]>()
  for (const item of channels) {
    const address = streamAddress(item.url)
    if (!address) continue
    let members = all.get(address.family)
    if (!members) all.set(address.family, (members = []))
    members.push({ item, id: address.id })
  }
  for (const [family, members] of all) if (members.length < MIN_FAMILY) all.delete(family)
  return all
}

/**
 * Nya märken efter en laddning av kanaler, eller `null` när inget ändrats.
 * Ett id som sjunker (en kanal togs bort) rör inte märket.
 */
export function updateMarks(marks: RecentlyAddedMarks, channels: readonly { url: string }[], now: number): RecentlyAddedMarks | null {
  let next: RecentlyAddedMarks | null = null
  for (const [family, members] of families(channels)) {
    let max = 0
    for (const member of members) if (member.id > max) max = member.id
    const key = familyKey(family)
    const prev = marks[key]
    if (prev && max <= prev.max) continue
    next ??= { ...marks }
    next[key] = prev
      ? { max, batches: [...prev.batches.filter((b) => now - b.at < BATCH_KEEP_MS), { from: prev.max, at: now }].slice(-MAX_BATCHES) }
      : { max, batches: [] }
  }
  return next
}

function addedAtOf(id: number, mark: FamilyMark | undefined): number | null {
  if (!mark) return null
  for (let i = mark.batches.length - 1; i >= 0; i--) {
    const batch = mark.batches[i]!
    if (id > batch.from) return batch.at
  }
  return null
}

/**
 * De nyaste kanalerna. Med märken: datum först (nyast överst). Utan datum
 * turas familjerna om, var och en i fallande id-ordning, så att två konton
 * båda syns i stället för att det ena tar hela raden.
 */
export function recentlyAdded(channels: readonly M3uChannel[], marks: RecentlyAddedMarks, count = RECENTLY_ADDED_COUNT): RecentlyAddedItem[] {
  const candidates: { channel: M3uChannel; addedAt: number | null; rank: number; order: number }[] = []
  let order = 0
  for (const [family, members] of families(channels)) {
    const mark = marks[familyKey(family)]
    const top = members.slice().sort((a, b) => b.id - a.id).slice(0, count)
    // Turordningen räknas bland de odaterade: daterade står ändå först.
    let undated = 0
    for (const member of top) {
      const addedAt = addedAtOf(member.id, mark)
      candidates.push({ channel: member.item, addedAt, rank: addedAt === null ? undated++ : 0, order })
    }
    order++
  }
  candidates.sort((a, b) => (b.addedAt ?? -1) - (a.addedAt ?? -1) || a.rank - b.rank || a.order - b.order)
  return candidates.slice(0, count).map(({ channel, addedAt }) => ({ channel, addedAt }))
}

export function isNewlyAdded(addedAt: number | null | undefined, now: number): boolean {
  return typeof addedAt === 'number' && now - addedAt < NEW_FOR_MS
}

function sanitizeMarks(raw: unknown): RecentlyAddedMarks {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {}
  const out: RecentlyAddedMarks = {}
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const mark = value as { max?: unknown; batches?: unknown }
    if (!mark || typeof mark.max !== 'number' || !Number.isFinite(mark.max)) continue
    const batches = Array.isArray(mark.batches)
      ? mark.batches.filter((b): b is { from: number; at: number } => Boolean(b) && typeof (b as { from?: unknown }).from === 'number' && typeof (b as { at?: unknown }).at === 'number')
      : []
    out[key] = { max: mark.max, batches }
  }
  return out
}

export function getRecentlyAddedMarks(): RecentlyAddedMarks {
  return sanitizeMarks(readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, RECENTLY_ADDED_MARKS_KEY, {}))
}

/** Anropas med en källas råa kanaler varje gång de laddas ur indexet. */
export function recordLoadedChannels(channels: readonly { url: string }[], now = Date.now()): void {
  const next = updateMarks(getRecentlyAddedMarks(), channels, now)
  if (next) writePluginJson(LIVE_TV_PLUGIN_ID, RECENTLY_ADDED_MARKS_KEY, next)
}

export function useRecentlyAddedMarks(): RecentlyAddedMarks {
  const [marks, setMarks] = useState(getRecentlyAddedMarks)
  useEffect(() => onPluginStorageChanged(LIVE_TV_PLUGIN_ID, RECENTLY_ADDED_MARKS_KEY, () => setMarks(getRecentlyAddedMarks())), [])
  return marks
}
