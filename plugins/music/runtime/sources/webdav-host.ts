import { SourceError } from '../model'
import { hostPost } from './host-credentials'

/**
 * WebDAV-musikkällor i värdens register (webdav_library.rs), med
 * `purpose: 'music'` så att filmbiblioteket inte listar dem. Lösenordet går
 * till värden en gång och sparas bara där.
 */

interface Login { id?: string; url: string; user: string; password: string }

const body = (l: Login) => ({ ...(l.id ? { id: l.id } : {}), baseUrl: l.url, username: l.user, ...(l.password ? { password: l.password } : {}) })

async function post(url: string, payload: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
  let res: Response
  try {
    res = await hostPost(url, payload)
  } catch {
    throw new SourceError('unreachable', 'Could not reach the app’s music service')
  }
  return { status: res.status, json: (await res.json().catch(() => null)) as Record<string, unknown> | null }
}

/** Provar adressen och inloggningen. Tomt lösenord med id = det sparade. */
export async function testWebdav(login: Login): Promise<void> {
  const { status, json } = await post('/api/webdav-library/test', body(login))
  if (status === 403) throw new SourceError('auth', 'The app refused the request')
  if (json?.ok === true) return
  const code = json?.error
  if (code === 'auth') throw new SourceError('auth', 'The WebDAV server rejected the login')
  if (code === 'network' || code === 'invalid_url') throw new SourceError('unreachable', 'Could not reach the WebDAV server')
  throw new SourceError('server', code === 'not_webdav' ? 'The address does not look like a WebDAV folder' : 'The WebDAV server answered with an error')
}

/** Sparar källan hos värden; svarar med värdens id. */
export async function saveWebdavSource(input: Login & { name: string }): Promise<string> {
  const { status, json } = await post('/api/webdav-library/sources', { ...(input.id ? { id: input.id } : {}), name: input.name, baseUrl: input.url, username: input.user, ...(input.password ? { password: input.password } : {}), purpose: 'music' })
  const id = (json?.source as Record<string, unknown> | undefined)?.id
  if (status >= 300 || typeof id !== 'string') throw new SourceError('server', 'The app could not store the WebDAV source')
  return id
}

export async function removeWebdavSource(id: string): Promise<void> {
  await post('/api/webdav-library/sources/remove', { id }).catch(() => undefined)
}
