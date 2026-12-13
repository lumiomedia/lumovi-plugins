import type { Track } from '../model'

/**
 * SPOTIFY-IMPORT (M2, spec §3.1): matcha en spellistas låtar mot användarens
 * egna källor. Ingenting spelas från Spotify — bara titel, artist och längd
 * läses, och resultatet är en vanlig Lumovi-spellista med användarens egna filer.
 */
export interface WantedTrack {
  title: string
  artists: string[]
  album: string
  durationSec?: number
}

/** Samma inspelning: längden får skilja högst så här mycket (spec: ±3 s). */
const MAX_LENGTH_GAP_SEC = 3
const SEARCH_SIZE = 12

const PLAYLIST_ID = /^[A-Za-z0-9]{10,40}$/

/** Spellistans id ur en klistrad länk (`open.spotify.com/…/playlist/<id>`, `spotify:playlist:<id>`). */
export function spotifyPlaylistId(input: string): string | null {
  const text = input.trim()
  const uri = /^spotify:playlist:([A-Za-z0-9]+)$/.exec(text)
  if (uri) return PLAYLIST_ID.test(uri[1]!) ? uri[1]! : null
  let url: URL
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`) } catch { return null }
  if (url.hostname.toLowerCase() !== 'open.spotify.com') return null
  const parts = url.pathname.split('/').filter(Boolean)
  const at = parts.indexOf('playlist')
  const id = at >= 0 ? parts[at + 1] : undefined
  return id && PLAYLIST_ID.test(id) ? id : null
}

// Tillägg som skivbolag lägger efter titeln utan att det är en annan inspelning.
const NOISE = /\b(?:\d{4}\s+)?(?:digital(?:ly)?\s+)?remaster(?:ed)?(?:\s+(?:version|\d{4}))?\b|\b(?:single|album|original|mono|stereo|explicit|clean|deluxe|bonus\s+track)\s*(?:version|edit(?:ion)?|mix)?\b|\bfrom\b.*$|\b(?:feat|ft|featuring|with)\b.*$/i

function clean(text: string): string {
  return text
    .normalize('NFKD').replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[’'`´]/g, '')
    .replace(/&/g, ' and ')
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

/**
 * Titeln som jämförs: utan versaler, accenter, skiljetecken och utan
 * "Remastered 2011", "(feat. …)", "[From …]". Det som gör en ANNAN inspelning
 * — live, akustisk, radio edit, remix — står kvar.
 */
export function normalizeTitle(title: string): string {
  let main = title
  const extras: string[] = []
  // Parenteser, hakparenteser och "- tillägg" prövas var för sig.
  main = main.replace(/[([]([^)\]]*)[)\]]/g, (_, inner: string) => { extras.push(inner); return ' ' })
  const dash = main.split(/\s+[-–—]\s+/)
  if (dash.length > 1) { extras.push(...dash.slice(1)); main = dash[0]! }
  const kept = extras.map((e) => e.replace(NOISE, ' ')).map(clean).filter((e) => e !== '' && !/^\d{4}$/.test(e))
  return [clean(main), ...kept].filter(Boolean).join(' ')
}

function artistAgrees(wanted: string[], candidate: string): boolean {
  const have = clean(candidate)
  if (!have) return false
  return wanted.some((a) => {
    const w = clean(a)
    return w !== '' && (have === w || have.includes(w) || w.includes(have))
  })
}

/** Den kandidat som är samma inspelning, eller `null`. Närmast längd vinner; känd längd slår okänd. */
export function pickMatch(wanted: WantedTrack, candidates: Track[]): Track | null {
  const title = normalizeTitle(wanted.title)
  let best: Track | null = null
  let bestGap = Number.POSITIVE_INFINITY
  for (const c of candidates) {
    if (normalizeTitle(c.title) !== title || !artistAgrees(wanted.artists, c.artist)) continue
    let gap: number
    if (wanted.durationSec === undefined || c.durationSec === undefined) gap = MAX_LENGTH_GAP_SEC + 0.5
    else {
      gap = Math.abs(wanted.durationSec - c.durationSec)
      if (gap > MAX_LENGTH_GAP_SEC) continue
    }
    if (gap < bestGap) { best = c; bestGap = gap }
  }
  return best
}

export type SourceSearch = (query: string, size: number) => Promise<Track[]>

export interface MatchResult {
  found: Track[]
  missing: WantedTrack[]
  cancelled: boolean
}

/**
 * Gå igenom spellistan i ordning. Varje låt söks i källorna i tur och ordning;
 * den första som har den vinner. Ett fel i en källa för en låt är "inte
 * hittad där", aldrig ett avbrott. `signal` avbryter mellan låtar.
 */
export async function matchPlaylist(
  wanted: WantedTrack[],
  sources: SourceSearch[],
  options: { onProgress?: (done: number, total: number, found: number) => void; signal?: AbortSignal } = {},
): Promise<MatchResult> {
  const found: Track[] = []
  const missing: WantedTrack[] = []
  const taken = new Set<string>()
  let done = 0
  for (const w of wanted) {
    if (options.signal?.aborted) return { found, missing, cancelled: true }
    const query = `${w.artists[0] ?? ''} ${w.title}`.trim()
    let hit: Track | null = null
    for (const search of sources) {
      try { hit = pickMatch(w, await search(query, SEARCH_SIZE)) } catch { hit = null }
      if (hit) break
      if (options.signal?.aborted) return { found, missing, cancelled: true }
    }
    if (hit) {
      const key = `${hit.sourceId}:${hit.id}`
      if (!taken.has(key)) { taken.add(key); found.push(hit) }
    } else {
      missing.push(w)
    }
    done += 1
    options.onProgress?.(done, wanted.length, found.length)
  }
  return { found, missing, cancelled: false }
}
