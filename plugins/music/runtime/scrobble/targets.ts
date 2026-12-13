import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import type { Track } from '../model'
import { clientFor, listSources } from '../sources/source-store'
import type { ScrobbleTarget } from './scrobbler'

/**
 * VART UPPSPELNINGAR ANMÄLS.
 *
 * 1. Användarens egen server (Subsonic `scrobble`): räknar spelningar där, och
 *    en Navidrome som är kopplad till Last.fm eller ListenBrainz skickar dem
 *    vidare själv. På som standard — det är användarens egen server.
 * 2. ListenBrainz, via värden: pluginet håller aldrig användarens token
 *    (profillagringen synkas). Värden har den per enhet, som musikens
 *    inloggningar, och lägger på den på vägen ut.
 *
 * Last.fm direkt kräver appens egen API-nyckel och hemlighet hos värden; den
 * vägen är inte byggd (se planen 2026-12-14).
 */
const SERVER_KEY = 'music_scrobble_server_v1'
const LB_BASE = '/api/music/listenbrainz'
const CLIENT_NAME = 'Lumovi'

let hostFetch: typeof fetch | null = null
/** Tester: byt värdens fetch (null = den riktiga). */
export function _setScrobbleFetchForTest(f: typeof fetch | null): void { hostFetch = f; lbKnown = null }
const doFetch = (url: string, init?: RequestInit) => (hostFetch ?? ((u: string, i?: RequestInit) => fetch(u, i)))(url, init)

export function isServerScrobblingOn(): boolean {
  return getScopedStorageItem(SERVER_KEY) !== '0'
}
export function setServerScrobbling(on: boolean): void {
  setScopedStorageItem(SERVER_KEY, on ? '1' : '0')
}

const serverTarget: ScrobbleTarget = {
  id: 'server',
  async nowPlaying(track) {
    const src = listSources().find((s) => s.id === track.sourceId)
    if (src) await clientFor(src).scrobble(track.id, { submission: false })
  },
  async played(track, startedAtMs) {
    const src = listSources().find((s) => s.id === track.sourceId)
    if (src) await clientFor(src).scrobble(track.id, { submission: true, startedAtMs })
  },
}

export interface ListenBrainzStatus { connected: boolean; user?: string }
let lbKnown: ListenBrainzStatus | null = null

/** Har värden en ListenBrainz-token på den här enheten? En äldre app utan vägen: nej. */
export async function listenBrainzStatus(options: { fresh?: boolean } = {}): Promise<ListenBrainzStatus> {
  if (lbKnown && !options.fresh) return lbKnown
  try {
    const res = await doFetch(LB_BASE)
    const body = res.ok ? ((await res.json()) as { connected?: unknown; user?: unknown }) : null
    lbKnown = body?.connected === true ? { connected: true, ...(typeof body.user === 'string' && body.user ? { user: body.user } : {}) } : { connected: false }
  } catch {
    lbKnown = { connected: false }
  }
  return lbKnown
}

/** Koppla ListenBrainz: värden provar token mot ListenBrainz och sparar den per enhet. */
export async function connectListenBrainz(token: string): Promise<{ ok: true; user?: string } | { ok: false; reason: 'invalid' | 'unreachable' | 'unsupported' }> {
  let res: Response
  try {
    res = await doFetch(`${LB_BASE}/connect`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ token: token.trim() }) })
  } catch {
    return { ok: false, reason: 'unreachable' }
  }
  if (res.status === 404 || res.status === 405) return { ok: false, reason: 'unsupported' }
  if (res.status === 401 || res.status === 400) return { ok: false, reason: 'invalid' }
  if (!res.ok) return { ok: false, reason: 'unreachable' }
  const body = (await res.json().catch(() => ({}))) as { user?: unknown }
  lbKnown = { connected: true, ...(typeof body.user === 'string' && body.user ? { user: body.user } : {}) }
  return { ok: true, user: lbKnown.user }
}

export async function disconnectListenBrainz(): Promise<void> {
  try { await doFetch(LB_BASE, { method: 'DELETE' }) } catch { /* värden svarar inte: nästa status visar läget */ }
  lbKnown = { connected: false }
}

function listen(track: Track): Record<string, unknown> {
  return {
    artist_name: track.artist,
    track_name: track.title,
    ...(track.album ? { release_name: track.album } : {}),
    additional_info: { ...(track.durationSec ? { duration: Math.round(track.durationSec) } : {}), media_player: CLIENT_NAME, submission_client: CLIENT_NAME },
  }
}

async function submit(body: unknown): Promise<void> {
  const res = await doFetch(`${LB_BASE}/submit`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  if (!res.ok) throw new Error(`ListenBrainz submit failed with status ${res.status}`)
}

const listenBrainzTarget: ScrobbleTarget = {
  id: 'listenbrainz',
  nowPlaying: (track) => submit({ listen_type: 'playing_now', payload: [{ track_metadata: listen(track) }] }),
  played: (track, startedAtMs) => submit({ listen_type: 'single', payload: [{ listened_at: Math.floor(startedAtMs / 1000), track_metadata: listen(track) }] }),
}

/** Målen som gäller just nu. `fresh` frågar värden om ListenBrainz igen. */
export async function activeTargets(options: { fresh?: boolean } = {}): Promise<ScrobbleTarget[]> {
  const out: ScrobbleTarget[] = []
  if (isServerScrobblingOn()) out.push(serverTarget)
  if ((await listenBrainzStatus(options)).connected) out.push(listenBrainzTarget)
  return out
}
