import { md5 } from './md5'
import { SourceError } from '../model'

/**
 * Inloggningen hos värden (src-tauri/src/music_proxy.rs). Pluginet räknar ut
 * Subsonic-token `md5(lösenord + salt)` här och skickar BARA token och salt;
 * lösenordet lämnar aldrig den här funktionen. Tillbaka kommer ett id som är
 * det enda pluginet sparar.
 */
const BASE = '/api/music/credentials'

let hostFetch: typeof fetch | null = null

/** Tester: byt värdens fetch (null = den riktiga). */
export function _setHostFetchForTest(f: typeof fetch | null): void { hostFetch = f }

function doFetch(url: string, init: RequestInit): Promise<Response> {
  return (hostFetch ?? ((u: string, i: RequestInit) => fetch(u, i)))(url, init)
}

function randomSalt(): string {
  const bytes = new Uint8Array(6)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

async function post(body: Record<string, string>): Promise<string> {
  let res: Response
  try {
    res = await doFetch(BASE, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch {
    throw new SourceError('server', 'The app could not store the music login')
  }
  if (res.status === 404) throw new SourceError('auth', 'The saved music login is gone')
  if (!res.ok) throw new SourceError('server', 'The app could not store the music login')
  const data = (await res.json().catch(() => null)) as { id?: unknown } | null
  if (!data || typeof data.id !== 'string' || !data.id) throw new SourceError('server', 'The app could not store the music login')
  return data.id
}

export function registerCredentials(input: { url: string; user: string; password: string }, salt: () => string = randomSalt): Promise<string> {
  const s = salt()
  return post({ url: input.url, user: input.user, token: md5(input.password + s), salt: s })
}

/** Ny adress eller användare, samma lösenord: värden kopierar token + salt. */
export function rebindCredentials(fromId: string, input: { url: string; user: string }): Promise<string> {
  return post({ url: input.url, user: input.user, from: fromId })
}

/** Glöm en inloggning hos värden. Fel sväljs: en kvarglömd post är ofarlig. */
export async function forgetCredentials(id: string): Promise<void> {
  try {
    await doFetch(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' })
  } catch {
    /* värden nås inte just nu — posten blir kvar, men inget pekar på den */
  }
}
