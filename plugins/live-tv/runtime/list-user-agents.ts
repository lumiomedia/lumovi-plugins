'use client'

/**
 * User-Agent per spellista (2026-12-13), pluginets halva.
 *
 * Appen gör egna hämtningar (listan, strömproxyn, HLS-proxyn, timeshift,
 * inspelning) och behöver veta strängen: `syncListUserAgents` skickar
 * källa → sträng till `/api/live-tv/user-agents`, och appen kopplar den till
 * värdarna kanalerna i källan ligger på. Spellisteadressen skickas som egen
 * nyckel så att själva listhämtningen också får den.
 *
 * Spelaren (mpv/ExoPlayer) hämtar strömmen själv och får strängen som header:
 * `userAgentForChannelUrl` hittar listan på kanalens värd, och appen svarar
 * för värdar som bara indexet känner till (CDN), se `resolveChannelUserAgent`.
 */

import { getDefaultUserAgent, getLiveTvLists, listUserAgent, onDefaultUserAgentChanged, onLiveTvListsChanged, type LiveTvList } from './live-tv-data'

const ENDPOINT = '/api/live-tv/user-agents'

export function userAgentPayload(lists: LiveTvList[]): Record<string, string> {
  const out: Record<string, string> = {}
  for (const list of lists) {
    if (list.disabled) continue
    const ua = listUserAgent(list)
    if (!ua) continue
    if (list.source) out[list.source] = ua
    if (list.url) out[list.url] = ua
  }
  return out
}

function hostKey(url: string): string | null {
  try {
    const u = new URL(url)
    if (!u.hostname) return null
    const port = u.port || (u.protocol === 'https:' ? '443' : u.protocol === 'http:' ? '80' : '')
    return `${u.hostname.toLowerCase()}:${port}`
  } catch {
    return null
  }
}

/** Snabbvägen: kanalen ligger på samma värd som en lista med egen sträng. */
export function userAgentForChannelUrl(url: string, lists: LiveTvList[]): string | null {
  const host = hostKey(url)
  if (!host) return null
  for (const list of lists) {
    if (list.disabled) continue
    const ua = listUserAgent(list)
    if (!ua) continue
    for (const candidate of [list.url, list.source]) {
      if (candidate && hostKey(candidate) === host) return ua
    }
  }
  return null
}

/**
 * Strängen spelaren ska skicka för kanalen, eller null (= spelarens vanliga).
 * Frågar appen bara när någon lista alls har en egen sträng.
 */
export async function resolveChannelUserAgent(url: string, lists: LiveTvList[] = getLiveTvLists()): Promise<string | null> {
  const fallback = getDefaultUserAgent()
  if (!lists.some((list) => !list.disabled && listUserAgent(list))) return fallback
  const quick = userAgentForChannelUrl(url, lists)
  if (quick) return quick
  try {
    const res = await fetch(`${ENDPOINT}?url=${encodeURIComponent(url)}`, { cache: 'no-store' })
    if (!res.ok) return fallback
    const data = (await res.json()) as { userAgent?: string | null }
    return typeof data.userAgent === 'string' && data.userAgent ? data.userAgent : fallback
  } catch {
    return fallback
  }
}

let lastSent: string | null = null

/** Skicka strängarna till appen (äldre appar 404:ar — det är ofarligt). */
export async function syncListUserAgents(lists: LiveTvList[] = getLiveTvLists(), opts: { force?: boolean } = {}): Promise<void> {
  const payload = userAgentPayload(lists)
  const body = JSON.stringify({ agents: payload })
  // Inget att säga och inget sagt förut: ingen begäran alls. `force` skickar
  // samma strängar igen (en omstartad server har glömt dem), men aldrig en
  // tom lista som ingen bett om.
  if (Object.keys(payload).length === 0 && lastSent === null) return
  if (body === lastSent && !(opts.force && Object.keys(payload).length > 0)) return
  lastSent = body
  try {
    await fetch(ENDPOINT, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body })
  } catch {
    lastSent = null
  }
}

let subscription: (() => void) | null = null

/** Registret i appen ligger bara i minnet: skicka igen så här ofta. */
const RESYNC_MS = 2 * 60_000

/**
 * Startar synken: nu, varje gång listorna ändras, och igen varannan minut och
 * när fönstret får fokus — appens server kan ha startats om (registret glömt)
 * medan sidan stod öppen.
 */
export function startListUserAgentSync(): void {
  if (subscription || typeof window === 'undefined') return
  void syncListUserAgents()
  const offLists = onLiveTvListsChanged(() => { void syncListUserAgents() })
  const offDefault = onDefaultUserAgentChanged(() => { void syncListUserAgents() })
  const again = () => { void syncListUserAgents(getLiveTvLists(), { force: true }) }
  const timer = setInterval(again, RESYNC_MS)
  window.addEventListener('focus', again)
  subscription = () => {
    offLists()
    offDefault()
    clearInterval(timer)
    window.removeEventListener('focus', again)
  }
}

export function __resetListUserAgentsForTests(): void {
  subscription?.()
  subscription = null
  lastSent = null
}
