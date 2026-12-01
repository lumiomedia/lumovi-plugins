import type { Prefs } from '../../_shared/tracker-kit/prefs'
import type { WetrakrApi } from './api'
import { buildRemoveBody, buildTrackingBody, type TrackingItem } from './payloads'
import { episodeKey, movieKeys } from './sync-engine'

type Source = 'local' | 'trakt' | 'tracker'
type Entry = { tmdbId: string; imdbId: string | null; title: string; posterUrl: string | null }

export interface WtBridgeDeps {
  subscribe: {
    onShow(listener: (m: { action: 'add' | 'remove'; entry: Entry; source: Source }) => void): () => void
    onMovie(listener: (m: { action: 'add' | 'remove'; entry: Entry; source: Source }) => void): () => void
    onEpisodeWatched(listener: (m: { tmdbId: string; season: number; episode: number; watched: boolean; source: Source; watchedAt?: string }) => void): () => void
    onMovieWatched(listener: (m: { action: 'add' | 'remove'; entry: { tmdbId?: string | null; imdbId?: string | null; watchedAt: string }; source: Source; entries: unknown[] }) => void): () => void
  }
  api: WetrakrApi
  prefs: Prefs
  isUserMutation(source: Source): boolean
  /** Utan inloggning köas ingenting (frånkopplad, avvisad förnyelse). */
  hasAuth(): boolean
  /** Avmarkeringsminnet (sync-engine UNMARKED_KEY): skrivs DIREKT vid händelsen. */
  markUnmarked(key: string, at: string): void
  /** En ny markering som sett gör en tidigare avmarkering ogiltig. */
  clearUnmarked(key: string): void
  log(message: string): void
  now(): number
  schedule(fn: () => void, ms: number): unknown
  cancel(handle: unknown): void
}

const FLUSH_MS = 3_000
const RETRY_MS = 60_000
const MAX_ATTEMPTS = 5
const retryable = (status: number) => status === 0 || status === 408 || status === 429 || status >= 500

type Pending = { add: boolean; item: TrackingItem; attempts?: number; idempotencyKey: string }

let keySeq = 0
const newKey = (now: number) => `wt-${now.toString(36)}-${(keySeq += 1).toString(36)}-${Math.random().toString(36).slice(2, 10)}`

/// Användarens egna ändringar till WeTrakr direkt (3 s-batch). Bara `source: 'local'`.
///
/// Det som kan förstöra något är borttagningar, så de skyddas:
/// - en markering och en avmarkering av samma titel inom fönstret tar ut varandra;
/// - avmarkering av en play som bryggan själv lade till i den här sessionen
///   tar bort just den (`tracked_at`), aldrig en äldre;
/// - varje anrop bär en Idempotency-Key som behålls vid omförsök, så ett svar
///   som tog för lång tid men gick igenom inte leder till en andra borttagning;
/// - avmarkeringen minns direkt (synken markerar då inte titeln sedd igen),
///   oavsett om borttagningen sedan lyckas.
/// En stoppad brygga (profilbyte, avstängt plugin) skickar ingenting mer.
export function startBridge(deps: WtBridgeDeps): () => void {
  const queue = new Map<string, Pending>()
  /** Plays bryggan lagt till i den här sessionen: nyckel → tracked_at. */
  const addedHere = new Map<string, string | null>()
  let timer: unknown = null
  let flushing = false
  let stopped = false

  function arm(ms: number) {
    if (stopped) return
    if (timer != null) deps.cancel(timer)
    timer = deps.schedule(() => { void flush() }, ms)
  }
  function enqueue(key: string, add: boolean, item: TrackingItem) {
    const waiting = queue.get(key)
    if (waiting && waiting.add !== add && !waiting.attempts) {
      // Ångrad inom fönstret: inget har skickats, inget ska skickas.
      queue.delete(key)
      return
    }
    queue.set(key, { add, item, idempotencyKey: newKey(deps.now()) })
    arm(FLUSH_MS)
  }

  async function flush() {
    timer = null
    if (stopped) return
    if (flushing) { arm(FLUSH_MS); return }
    flushing = true
    const batch = [...queue]
    queue.clear()
    const retry: Array<[string, Pending]> = []
    try {
      // Tillägg i ETT anrop (en säsong = ett anrop). De är ofarliga att upprepa:
      // allow_rewatch:false gör att en dubblett inte blir en ny play.
      const adds = batch.filter(([, p]) => p.add)
      if (adds.length) {
        const result = await deps.api.call('POST', '/sync/tracking', { body: buildTrackingBody(adds.map(([, p]) => p.item)), idempotencyKey: newKey(deps.now()) })
        if (stopped) return
        if (result.ok) {
          for (const [key, p] of adds) if (p.item.status === 'watched') addedHere.set(key, 'trackedAt' in p.item ? p.item.trackedAt ?? null : null)
        } else {
          const attempts = Math.max(...adds.map(([, p]) => p.attempts ?? 0)) + 1
          if (retryable(result.status) && attempts < MAX_ATTEMPTS) {
            deps.log(`brygga: /sync/tracking misslyckades (${result.status}) — försök ${attempts + 1} senare`)
            retry.push(...adds.map(([key, p]): [string, Pending] => [key, { ...p, attempts }]))
          } else {
            deps.log(`brygga: /sync/tracking misslyckades (${result.status} ${result.error}) — släpps`)
          }
        }
      }
      // Borttagningar en och en, var och en med sin egen beständiga nyckel.
      for (const [key, p] of batch.filter(([, q]) => !q.add)) {
        if (stopped) return
        // En borttagning av en play vi själva lagt till tar bort just den.
        const item: TrackingItem = !p.add && p.item.kind !== 'show' && addedHere.has(key) && p.item.status === 'watched'
          ? { ...p.item, trackedAt: addedHere.get(key) ?? null }
          : p.item
        const path = '/sync/tracking/remove'
        const result = await deps.api.call('POST', path, { body: buildRemoveBody([item], { exactPlay: item !== p.item }), idempotencyKey: p.idempotencyKey })
        if (stopped) return
        if (result.ok) {
          addedHere.delete(key)
          continue
        }
        const attempts = (p.attempts ?? 0) + 1
        if (retryable(result.status) && attempts < MAX_ATTEMPTS) {
          deps.log(`brygga: ${path} misslyckades (${result.status}) — försök ${attempts + 1} senare`)
          retry.push([key, { ...p, attempts }])
        } else {
          deps.log(`brygga: ${path} misslyckades (${result.status} ${result.error}) — släpps`)
        }
      }
    } finally {
      flushing = false
    }
    if (stopped) return
    for (const [key, pending] of retry) if (!queue.has(key)) queue.set(key, pending)
    if (queue.size > 0) {
      const attempts = Math.max(0, ...retry.map(([, p]) => p.attempts ?? 0))
      const delay = retry.length ? Math.min(RETRY_MS * 2 ** Math.max(0, attempts - 1), 30 * 60_000) : FLUSH_MS
      arm(Math.max(delay, deps.api.pausedUntil() - deps.now()))
    }
  }

  const watchedChange = (key: string, add: boolean, item: TrackingItem) => {
    if (add) deps.clearUnmarked(key)
    else deps.markUnmarked(key, new Date(deps.now()).toISOString())
    enqueue(key, add, item)
  }

  const offs = [
    deps.subscribe.onShow((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watchlist') || !deps.hasAuth()) return
      enqueue(`s:${m.entry.tmdbId}`, m.action === 'add', { kind: 'show', tmdbId: m.entry.tmdbId, imdbId: m.entry.imdbId, status: 'planning' })
    }),
    deps.subscribe.onMovie((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watchlist') || !deps.hasAuth()) return
      enqueue(`f:${m.entry.tmdbId}`, m.action === 'add', { kind: 'movie', tmdbId: m.entry.tmdbId, imdbId: m.entry.imdbId, status: 'planning' })
    }),
    deps.subscribe.onEpisodeWatched((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watched') || !deps.hasAuth()) return
      watchedChange(episodeKey(m.tmdbId, m.season, m.episode), m.watched,
        { kind: 'episode', tmdbId: m.tmdbId, season: m.season, episode: m.episode, status: 'watched', trackedAt: m.watchedAt ?? new Date(deps.now()).toISOString() })
    }),
    deps.subscribe.onMovieWatched((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watched') || !deps.hasAuth()) return
      const key = movieKeys(m.entry)[0]
      if (!key || !m.entry.tmdbId) { deps.log('brygga: film utan TMDb-id hoppas över'); return }
      watchedChange(key, m.action === 'add', { kind: 'movie', tmdbId: m.entry.tmdbId, imdbId: m.entry.imdbId ?? null, status: 'watched', trackedAt: m.entry.watchedAt || null })
    }),
  ]

  return () => {
    stopped = true
    if (timer != null) deps.cancel(timer)
    queue.clear()
    for (const off of offs) off()
  }
}
