import { md5 } from './md5'
import { SourceError } from '../model'

/**
 * Inloggningen hos värden (src-tauri/src/music_proxy.rs), per enhet och under
 * källans eget id (eller ett utkast-id medan den testas). Pluginet räknar ut
 * Subsonic-token `md5(lösenord + salt)` här och skickar BARA token och salt;
 * lösenordet lämnar aldrig den här funktionen. Värden kopierar en inloggning
 * bara till samma server — en ny server kräver lösenordet igen.
 */
const BASE = '/api/music/credentials'

let hostFetch: typeof fetch | null = null

/** Tester: byt värdens fetch (null = den riktiga). */
export function _setHostFetchForTest(f: typeof fetch | null): void { hostFetch = f }

function doFetch(url: string, init: RequestInit): Promise<Response> {
  return (hostFetch ?? ((u: string, i: RequestInit) => fetch(u, i)))(url, init)
}

/** POST med JSON till värden (samma utbytbara fetch som inloggningarna). */
export function hostPost(url: string, payload: unknown): Promise<Response> {
  return doFetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) })
}

function randomSalt(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function post(body: Record<string, string>): Promise<void> {
  let res: Response
  try {
    res = await doFetch(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new SourceError('server', 'The app could not store the music login')
  }
  if (res.status === 404) throw new SourceError('auth', 'The saved music login is gone')
  if (res.status === 403) throw new SourceError('auth', 'A new server needs the password again')
  if (!res.ok) throw new SourceError('server', 'The app could not store the music login')
}

/** Utkast-id för en inloggning som testas innan den ersätter källans. */
export function draftCredentialId(): string {
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
}

export function registerCredentials(id: string, input: { url: string; user: string; password: string }, salt: () => string = randomSalt): Promise<void> {
  const s = salt()
  return post({ id, url: input.url, user: input.user, token: md5(input.password + s), salt: s })
}

/** Samma server, samma lösenord: värden kopierar token + salt till ett annat id. */
export function copyCredentials(fromId: string, toId: string, input: { url: string; user: string }): Promise<void> {
  return post({ id: toId, from: fromId, url: input.url, user: input.user })
}

/** Glöm en inloggning hos värden. Fel sväljs: en kvarglömd post är ofarlig. */
export async function forgetCredentials(id: string): Promise<void> {
  try {
    await doFetch(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' })
  } catch {
    /* värden nås inte just nu — posten blir kvar, men inget pekar på den */
  }
}
