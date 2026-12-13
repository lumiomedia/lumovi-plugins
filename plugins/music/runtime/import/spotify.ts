import { spotifyPlaylistId, type WantedTrack } from './match'

/**
 * Spellistan från Spotify, genom värden. Värden håller Spotify-nycklarna (de
 * användaren själv lagt in under Inställningar, samma som soundtrack-länkarna
 * använder) och läser bara offentliga spellistor. Hit går bara spellistans id.
 */
export interface SpotifyPlaylist {
  name: string
  image?: string
  /** Antal låtar som går att matcha (lokala filer och namnlösa spår räknas inte). */
  total: number
  /** Spellistan var längre än värden läser; resten kom inte med. */
  truncated: boolean
  tracks: WantedTrack[]
}

export type SpotifyResult =
  | { kind: 'ok'; playlist: SpotifyPlaylist }
  | { kind: 'bad_link' | 'not_configured' | 'not_found' | 'unreachable' | 'unsupported' }

let hostFetch: typeof fetch | null = null
/** Tester: byt värdens fetch (null = den riktiga). */
export function _setImportFetchForTest(f: typeof fetch | null): void { hostFetch = f }

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

function toTrack(raw: unknown): WantedTrack | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const title = str(r.title).trim()
  const artists = Array.isArray(r.artists) ? r.artists.filter((a): a is string => typeof a === 'string' && a.trim() !== '') : []
  if (!title || artists.length === 0) return null
  return { title, artists, album: str(r.album), ...(typeof r.durationSec === 'number' && Number.isFinite(r.durationSec) ? { durationSec: r.durationSec } : {}) }
}

export async function fetchSpotifyPlaylist(link: string): Promise<SpotifyResult> {
  const id = spotifyPlaylistId(link)
  if (!id) return { kind: 'bad_link' }
  let res: Response
  try {
    res = await (hostFetch ?? ((u: string) => fetch(u)))(`/api/music/spotify/playlist?id=${encodeURIComponent(id)}`)
  } catch {
    return { kind: 'unreachable' }
  }
  const body = (await res.json().catch(() => null)) as Record<string, unknown> | null
  if (res.status === 404) return { kind: body?.error === 'not_found' ? 'not_found' : 'unsupported' }
  if (!res.ok || !body) return { kind: 'unreachable' }
  if (body.configured === false) return { kind: 'not_configured' }
  const tracks = (Array.isArray(body.tracks) ? body.tracks : []).map(toTrack).filter((t): t is WantedTrack => t !== null)
  const image = str(body.image)
  return {
    kind: 'ok',
    playlist: { name: str(body.name).trim() || 'Playlist', ...(image ? { image } : {}), total: tracks.length, truncated: body.truncated === true, tracks },
  }
}
