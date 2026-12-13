'use client'

import { useEffect, useState } from 'react'
import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

/**
 * KOPPLA KANAL TILL GUIDEN MANUELLT (2026-12-13). Värden matchar en kanal mot
 * tablån via tvg-id eller namnet; ibland blir det fel (en "+1"-kanal, en
 * kanal utan tvg-id, en felmatchning) eller så vill man inte ha någon tablå
 * alls. Per kanalnyckel:
 *
 * - `links[key] = källnyckel` — kanalen visar en annan kanals tablå.
 * - `none` — kanalen visar ingen tablå.
 *
 * Läggs på i klienten (`index-client.ts`): frågorna går till källans nyckel
 * och svaren läggs tillbaka på kanalens. Värdens butik rörs inte, så ingen
 * ny app behövs. Kanalens egen tidsförskjutning (epg-shift.ts) gäller
 * fortfarande ovanpå.
 */
const KEY = 'live_tv_epg_link_v1'

export interface EpgLinks { links: Record<string, string>; none: string[] }

const EMPTY: EpgLinks = { links: {}, none: [] }

function sanitize(raw: unknown): EpgLinks {
  if (!raw || typeof raw !== 'object') return EMPTY
  const r = raw as { links?: unknown; none?: unknown }
  const none = Array.isArray(r.none) ? [...new Set(r.none.filter((k): k is string => typeof k === 'string' && k.length > 0))] : []
  const links: Record<string, string> = {}
  if (r.links && typeof r.links === 'object') {
    for (const [key, value] of Object.entries(r.links as Record<string, unknown>)) {
      if (key && typeof value === 'string' && value && value !== key && !none.includes(key)) links[key] = value
    }
  }
  return { links, none }
}

export function getEpgLinks(): EpgLinks {
  return sanitize(readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, KEY, EMPTY))
}

export type EpgLinkChoice = { kind: 'auto' } | { kind: 'none' } | { kind: 'channel'; key: string }

export function epgLinkFor(key: string, links: EpgLinks = getEpgLinks()): EpgLinkChoice {
  if (links.none.includes(key)) return { kind: 'none' }
  const source = links.links[key]
  return source ? { kind: 'channel', key: source } : { kind: 'auto' }
}

export function setEpgLink(key: string, choice: EpgLinkChoice): void {
  const current = getEpgLinks()
  const links = { ...current.links }
  delete links[key]
  const none = current.none.filter((k) => k !== key)
  if (choice.kind === 'none') none.push(key)
  if (choice.kind === 'channel' && choice.key !== key) links[key] = choice.key
  writePluginJson(LIVE_TV_PLUGIN_ID, KEY, { links, none })
}

export function onEpgLinksChanged(listener: () => void): () => void {
  return onPluginStorageChanged(LIVE_TV_PLUGIN_ID, KEY, listener)
}

export function useEpgLinks(): EpgLinks {
  const [value, setValue] = useState(getEpgLinks)
  useEffect(() => onEpgLinksChanged(() => setValue(getEpgLinks())), [])
  return value
}

/** Kort signatur för cachenycklar och hooks som ska hämta om. */
export function epgLinkSignature(links: EpgLinks = getEpgLinks()): string {
  const linked = Object.keys(links.links).sort().map((k) => `${k}>${links.links[k]}`).join(',')
  return `${linked}|${[...links.none].sort().join(',')}`
}

export function hasEpgLinks(links: EpgLinks = getEpgLinks()): boolean {
  return links.none.length > 0 || Object.keys(links.links).length > 0
}

/** Nyckeln värden ska frågas om, eller null för "Ingen guide". */
export function hostKeyFor(key: string, links: EpgLinks = getEpgLinks()): string | null {
  if (links.none.includes(key)) return null
  return links.links[key] ?? key
}

/**
 * Svar per värdnyckel tillbaka till de efterfrågade nycklarna: en kopplad
 * kanal får källans post, "Ingen guide" får ingen, och en kanal vars egen
 * nyckel bara kom med som någon annans källa får inte sin egen tablå om den
 * själv är kopplad vidare.
 */
export function remapToRequested<V>(requested: readonly string[], byHost: Record<string, V>, links: EpgLinks = getEpgLinks()): Record<string, V> {
  const out: Record<string, V> = {}
  for (const key of requested) {
    const host = hostKeyFor(key, links)
    if (host !== null && host in byHost) out[key] = byHost[host]
  }
  return out
}

const NOISE = new Set(['hd', 'fhd', 'uhd', 'sd', '4k', '8k', 'hevc', 'h265', 'tv', 'channel', 'kanal', 'the', 'raw', 'backup', 'vip'])

function tokens(name: string): string[] {
  return name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/\[[^\]]*\]|\([^)]*\)/g, ' ')
    .split(/[^a-z0-9+]+/)
    // Landstaggar ("se", "uk") säger inget om vilken kanal det är.
    .filter((t) => t.length > 0 && !NOISE.has(t) && !/^[a-z]{2}$/.test(t))
}

/**
 * Kanaler som troligen har rätt tablå för `name`: flest gemensamma ord
 * först, namnordning vid lika. Själva kanalen och dubbletter av nyckeln
 * räknas inte. Till panelen i hållmenyn — en fjärrkontroll kan inte bläddra
 * bland tusentals kanaler.
 */
export function epgLinkSuggestions<T extends { key: string; name: string }>(selfKey: string, name: string, channels: readonly T[], limit = 30): T[] {
  const own = new Set(tokens(name))
  if (own.size === 0) return []
  const seen = new Set<string>([selfKey])
  const scored: { channel: T; score: number }[] = []
  for (const channel of channels) {
    if (seen.has(channel.key)) continue
    seen.add(channel.key)
    let score = 0
    for (const t of tokens(channel.name)) if (own.has(t)) score += /^\d+$/.test(t) ? 1 : 2
    if (score > 0) scored.push({ channel, score })
  }
  scored.sort((a, b) => b.score - a.score || a.channel.name.localeCompare(b.channel.name))
  return scored.slice(0, limit).map((s) => s.channel)
}
