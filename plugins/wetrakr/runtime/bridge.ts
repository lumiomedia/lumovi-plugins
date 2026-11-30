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
  /** Synkens minne av avmarkeringar (snapshotens `unmarked`). */
  markUnmarked(key: string, at: string): void
  log(message: string): void
  now(): number
  schedule(fn: () => void, ms: number): unknown
  cancel(handle: unknown): void
}

const FLUSH_MS = 3_000
const RETRY_MS = 60_000
const MAX_ATTEMPTS = 5
const retryable = (status: number) => status === 0 || status === 408 || status === 429 || status >= 500

type Pending = { add: boolean; item: TrackingItem; unmark?: { key: string; at: string }; attempts?: number }

/// Användarens egna ändringar till WeTrakr direkt (3 s-batch, senaste ändringen
/// per titel vinner). Bara `source: 'local'`. En avmarkering tar bort den
/// SENASTE playen hos WeTrakr (aldrig alla) och minns avmarkeringen åt synken,
/// så att en äldre play inte markerar titeln sedd igen.
export function startBridge(deps: WtBridgeDeps): () => void {
  const queue = new Map<string, Pending>()
  let timer: unknown = null
  let flushing = false

  function arm(ms: number) {
    if (timer != null) deps.cancel(timer)
    timer = deps.schedule(() => { void flush() }, ms)
  }
  function enqueue(key: string, pending: Pending) {
    queue.set(key, pending)
    arm(FLUSH_MS)
  }

  async function flush() {
    timer = null
    if (flushing) { arm(FLUSH_MS); return }
    flushing = true
    const batch = [...queue]
    queue.clear()
    const retry: Array<[string, Pending]> = []
    try {
      const adds = batch.filter(([, p]) => p.add)
      const removes = batch.filter(([, p]) => !p.add)
      for (const [group, path, body] of [
        [adds, '/sync/tracking', buildTrackingBody(adds.map(([, p]) => p.item))],
        [removes, '/sync/tracking/remove', buildRemoveBody(removes.map(([, p]) => p.item))],
      ] as const) {
        if (!group.length) continue
        const result = await deps.api.call('POST', path, { body })
        if (result.ok) {
          for (const [, p] of group) if (p.unmark) deps.markUnmarked(p.unmark.key, p.unmark.at)
          continue
        }
        const attempts = Math.max(...group.map(([, p]) => p.attempts ?? 0)) + 1
        if (retryable(result.status) && attempts < MAX_ATTEMPTS) {
          deps.log(`brygga: ${path} misslyckades (${result.status}) — försök ${attempts + 1} senare`)
          retry.push(...group.map(([key, p]): [string, Pending] => [key, { ...p, attempts }]))
        } else {
          deps.log(`brygga: ${path} misslyckades (${result.status} ${result.error}) — släpps, synken tar det`)
        }
      }
    } finally {
      flushing = false
    }
    for (const [key, pending] of retry) if (!queue.has(key)) queue.set(key, pending)
    if (queue.size > 0) {
      const attempts = Math.max(0, ...retry.map(([, p]) => p.attempts ?? 0))
      const delay = retry.length ? Math.min(RETRY_MS * 2 ** Math.max(0, attempts - 1), 30 * 60_000) : FLUSH_MS
      arm(Math.max(delay, deps.api.pausedUntil() - deps.now()))
    }
  }

  const offs = [
    deps.subscribe.onShow((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watchlist')) return
      enqueue(`s:${m.entry.tmdbId}`, { add: m.action === 'add', item: { kind: 'show', tmdbId: m.entry.tmdbId, imdbId: m.entry.imdbId, status: 'planning' } })
    }),
    deps.subscribe.onMovie((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watchlist')) return
      enqueue(`f:${m.entry.tmdbId}`, { add: m.action === 'add', item: { kind: 'movie', tmdbId: m.entry.tmdbId, imdbId: m.entry.imdbId, status: 'planning' } })
    }),
    deps.subscribe.onEpisodeWatched((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watched')) return
      const key = episodeKey(m.tmdbId, m.season, m.episode)
      enqueue(key, {
        add: m.watched,
        item: { kind: 'episode', tmdbId: m.tmdbId, season: m.season, episode: m.episode, status: 'watched', trackedAt: m.watchedAt ?? new Date(deps.now()).toISOString() },
        ...(m.watched ? {} : { unmark: { key, at: new Date(deps.now()).toISOString() } }),
      })
    }),
    deps.subscribe.onMovieWatched((m) => {
      if (!deps.isUserMutation(m.source) || !deps.prefs.isOn('watched')) return
      const key = movieKeys(m.entry)[0]
      if (!key || !m.entry.tmdbId) { deps.log('brygga: film utan TMDb-id hoppas över'); return }
      const add = m.action === 'add'
      enqueue(key, {
        add,
        item: { kind: 'movie', tmdbId: m.entry.tmdbId, imdbId: m.entry.imdbId ?? null, status: 'watched', trackedAt: m.entry.watchedAt || null },
        ...(add ? {} : { unmark: { key, at: new Date(deps.now()).toISOString() } }),
      })
    }),
  ]

  return () => {
    if (timer != null) deps.cancel(timer)
    queue.clear()
    for (const off of offs) off()
  }
}
