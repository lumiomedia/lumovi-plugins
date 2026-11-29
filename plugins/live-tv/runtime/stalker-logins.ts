'use client'

/**
 * Stalker/Ministra-portaler (portal-URL + MAC) — EXPERIMENTELLT.
 *
 * Appens värd har en brygga (`127.0.0.1:3014`, bara den här enheten) som
 * utåt är en Xtream-server och inåt pratar med portalen. Här sparas portalen
 * och MAC:en (`stalker_logins`, enhetslokal — följer inte med i synk eller
 * enhetsflytt), registreras hos värden, och en vanlig `XtreamLogin` skapas
 * mot bryggan. All Xtream-logik i pluginet (import, kategorier, film och
 * serier, tv-guide, catch-up) går sedan oförändrad.
 *
 * `XtreamLogin` mot bryggan bär bara inloggningens id och en slumpad
 * bryggnyckel — aldrig portal eller MAC. Design:
 * docs/2026-11-29-stalker-portal-design.md i appens repo.
 */

import { readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import {
  LIVE_TV_PLUGIN_ID,
  deleteXtreamLoginAndData,
  ensureXtreamList,
  getXtreamLogins,
  parseXtreamSource,
  saveXtreamLogin,
  type LiveTvList,
  type XtreamLogin,
} from './live-tv-data'

export const STALKER_BRIDGE_BASE = 'http://127.0.0.1:3014'
const STALKER_LOGINS_KEY = 'stalker_logins'
const MAG_PREFIX = '00:1A:79'
/** Tak för värdens test (handskakning, konto och strömprov). */
const TEST_TIMEOUT_MS = 30_000

export interface StalkerLogin {
  id: string
  portal: string
  mac: string
  login?: string
  password?: string
  serial?: string
  deviceId?: string
  /** Bryggans lösenord för den här inloggningen (slumpat, 32 hex-tecken). */
  bridgeKey: string
  /** Portalen kräver MAC-cookien även på strömmen → bryggan proxar. */
  streamNeedsCookie?: boolean
}

export type StalkerLoginInput = Omit<StalkerLogin, 'id' | 'bridgeKey'> & { id?: string }

export type StalkerTestResult =
  | { ok: true; expDate: number | null; status: string; streamNeedsCookie: boolean }
  | { ok: false; error: 'unreachable' | 'not_a_portal' | 'auth_failed' | 'blocked'; message?: string }

/** `00-1a-79-ab-cd-ef`, `001A79ABCDEF` … → `00:1A:79:AB:CD:EF`; annat → null. */
export function normalizeMac(raw: string): string | null {
  const hex = raw.trim().replace(/[\s:.-]/g, '').toUpperCase()
  if (!/^[0-9A-F]{12}$/.test(hex)) return null
  return hex.match(/.{2}/g)!.join(':')
}

/** En slumpad MAC med MAG-prefixet — användaren ger den till sin leverantör. */
export function randomMagMac(): string {
  const bytes = new Uint8Array(3)
  crypto.getRandomValues(bytes)
  return [MAG_PREFIX, ...Array.from(bytes, (b) => b.toString(16).padStart(2, '0').toUpperCase())].join(':')
}

function randomKey(): string {
  const bytes = new Uint8Array(16)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

/**
 * En spellista mot Stalker-bryggan — avgjort på källan, så att det stämmer
 * även på en enhet dit listan synkats men inloggningen inte (stalker_logins
 * följer inte med).
 */
export function isStalkerList(list: Pick<LiveTvList, 'kind' | 'source'>): boolean {
  return list.kind === 'xtream' && parseXtreamSource(list.source)?.host === new URL(STALKER_BRIDGE_BASE).host
}

export function isStalkerXtream(login: Pick<XtreamLogin, 'base'> & { via?: XtreamLogin['via'] }): boolean {
  return login.via === 'stalker' || login.base === STALKER_BRIDGE_BASE
}

function optionalText(value: unknown): string | undefined {
  const text = typeof value === 'string' ? value.trim() : ''
  return text ? text : undefined
}

export function getStalkerLogins(): StalkerLogin[] {
  const parsed = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, STALKER_LOGINS_KEY, [])
  if (!Array.isArray(parsed)) return []
  const out: StalkerLogin[] = []
  for (const entry of parsed) {
    if (!entry || typeof entry !== 'object') continue
    const e = entry as Record<string, unknown>
    const mac = normalizeMac(String(e.mac ?? ''))
    const id = String(e.id ?? '')
    const portal = String(e.portal ?? '').trim()
    const bridgeKey = String(e.bridgeKey ?? '')
    if (!id || !portal || !mac || !bridgeKey) continue
    out.push({
      id,
      portal,
      mac,
      bridgeKey,
      login: optionalText(e.login),
      password: optionalText(e.password),
      serial: optionalText(e.serial),
      deviceId: optionalText(e.deviceId),
      ...(e.streamNeedsCookie === true ? { streamNeedsCookie: true } : {}),
    })
  }
  return out
}

function writeStalkerLogins(logins: StalkerLogin[]): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, STALKER_LOGINS_KEY, logins)
}

/** Värdens form av inloggningen (Rusts `StalkerLogin`, camelCase). */
function hostLogin(login: Pick<StalkerLogin, 'portal' | 'mac' | 'login' | 'password' | 'serial' | 'deviceId'> & { id?: string }) {
  return {
    id: login.id ?? '',
    portal: login.portal,
    mac: login.mac,
    login: login.login ?? null,
    password: login.password ?? null,
    serial: login.serial ?? null,
    deviceId: login.deviceId ?? null,
  }
}

async function register(login: StalkerLogin): Promise<void> {
  const res = await fetch('/api/stalker/register', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ login: hostLogin(login), bridgeKey: login.bridgeKey, streamNeedsCookie: login.streamNeedsCookie === true }),
  })
  if (!res.ok) throw new Error(`register ${res.status}`)
}

function cleanInput(input: StalkerLoginInput): Omit<StalkerLoginInput, 'id'> {
  const mac = normalizeMac(input.mac)
  if (!mac) throw new Error('invalid_mac')
  const portal = input.portal.trim()
  if (!portal) throw new Error('invalid_portal')
  return {
    portal,
    mac,
    login: optionalText(input.login),
    password: optionalText(input.password),
    serial: optionalText(input.serial),
    deviceId: optionalText(input.deviceId),
    ...(input.streamNeedsCookie === true ? { streamNeedsCookie: true } : {}),
  }
}

/** Portaladressen för jämförelse: utan skiftläge, avslutande `/` och `/c`. */
function portalKey(portal: string): string {
  let text = portal.trim().toLowerCase()
  if (!/^[a-z][a-z0-9+.-]*:\/\//.test(text)) text = `http://${text}`
  return text.replace(/\/+$/, '').replace(/\/c$/, '').replace(/\/+$/, '')
}

/** "Testa": handskakning + profil + konto via värden. Sparar ingenting. */
export async function testStalkerLogin(input: StalkerLoginInput): Promise<StalkerTestResult> {
  let clean: Omit<StalkerLoginInput, 'id'>
  try {
    clean = cleanInput(input)
  } catch {
    return { ok: false, error: 'not_a_portal' }
  }
  try {
    const res = await fetch('/api/stalker/test', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ login: hostLogin({ ...clean, id: input.id }) }),
      // En portal som aldrig svarar får inte hänga formuläret i "Testar…".
      signal: AbortSignal.timeout(TEST_TIMEOUT_MS),
    })
    const body = (await res.json()) as StalkerTestResult
    if (body && typeof body === 'object' && 'ok' in body) return body
    return { ok: false, error: 'unreachable' }
  } catch {
    return { ok: false, error: 'unreachable' }
  }
}

/**
 * Sparar (ny eller ändrad) portal: registrerar hos värden FÖRST — misslyckas
 * det sparas ingenting — och skapar sedan Xtream-inloggningen och listan.
 * Kastar vid ogiltig MAC/portal eller när värden inte tar emot den.
 */
export async function saveStalkerLogin(input: StalkerLoginInput): Promise<{ login: StalkerLogin; xtream: XtreamLogin; listId: string }> {
  const clean = cleanInput(input)
  const saved = getStalkerLogins()
  // Utan id (nytt formulär, TV:n, telefonen): samma portal och MAC är samma
  // inloggning — annars blev varje ny anslutning en dubblett med egen lista.
  const existing = input.id
    ? saved.find((entry) => entry.id === input.id)
    : saved.find((entry) => entry.mac === clean.mac && portalKey(entry.portal) === portalKey(clean.portal))
  const id = existing?.id ?? input.id ?? crypto.randomUUID()
  // Xtream-inloggningen mot bryggan SYNKAS (stalker_logins gör det inte). Lagas
  // listan på en andra enhet måste dess bryggnyckel behållas — en ny nyckel
  // skulle skriva över det synkade lösenordet och slå ut den första enheten.
  const previous = getXtreamLogins().find((entry) => entry.username === id && isStalkerXtream(entry))
  const login: StalkerLogin = {
    ...clean,
    id,
    bridgeKey: existing?.bridgeKey ?? previous?.password ?? randomKey(),
  }
  await register(login)
  writeStalkerLogins([...getStalkerLogins().filter((entry) => entry.id !== login.id), login])

  const xtream: XtreamLogin = {
    id: previous?.id ?? login.id,
    base: STALKER_BRIDGE_BASE,
    username: login.id,
    password: login.bridgeKey,
    format: 'ts',
    categoryIds: previous?.categoryIds ?? [],
    via: 'stalker',
  }
  saveXtreamLogin(xtream)
  const list = ensureXtreamList(xtream)
  return { login, xtream, listId: list.id }
}

/** Tar bort portalen, bryggans registrering, Xtream-inloggningen och listan. */
export async function deleteStalkerLogin(id: string): Promise<void> {
  writeStalkerLogins(getStalkerLogins().filter((entry) => entry.id !== id))
  const xtream = getXtreamLogins().find((entry) => entry.username === id && isStalkerXtream(entry))
  // Avregistrerar också (forgetStalkerLogin i live-tv-data.ts); DELETE nedan
  // täcker en portal vars Xtream-inloggning redan saknas.
  if (xtream) deleteXtreamLoginAndData(xtream.id)
  try {
    await fetch(`/api/stalker/register/${encodeURIComponent(id)}`, { method: 'DELETE' })
  } catch {
    /* Värden nere: registreringen följer med nästa start som "okänd" och används inte. */
  }
}

/** Vid pluginets start: värden kan ha startats om och tappat inget, men en ny enhet/profil kan sakna posterna. */
export async function registerAllStalkerLogins(): Promise<void> {
  for (const login of getStalkerLogins()) {
    try {
      await register(login)
    } catch {
      /* Tyst: bryggan svarar "auth 0" tills nästa försök, listan visar felet. */
    }
  }
}

/** Stalker-inloggningen bakom en Xtream-inloggning mot bryggan, om den finns. */
export function stalkerLoginForXtream(login: Pick<XtreamLogin, 'base' | 'username'> & { via?: XtreamLogin['via'] }): StalkerLogin | null {
  if (!isStalkerXtream(login)) return null
  return getStalkerLogins().find((entry) => entry.id === login.username) ?? null
}
