// runtime/host.ts — den ENDA modulen (utöver UI och index) som rör SDK:n.
// Allt annat i pluginet tar sina beroenden som parametrar och testas utan värd.
import {
  addMovieWatchlistEntries, addWatchedEpisodes, addWatchedMovies, addWatchlistEntries,
  getActiveProfileId, getMovieWatchlist,
  getScopedStorageItem, getTraktAuth, getWatchedEpisodes, getWatchedMovies, getWatchlist,
  isUserMutation, onMovieWatchlistMutation, onProfileChanged,
  onWatchedEpisodeMutation, onWatchedMovieMutation, onWatchlistMutation, planWatchlistSync,
  removeFromMovieWatchlist, removeFromWatchlist, removeScopedStorageItem,
  setScopedStorageItem, waitForStartIdle,
  canImportPlaybackPositions, importPlaybackPositions,
} from '@/lib/plugin-sdk'
import { createWetrakrApi } from './api'
import { startBridge } from './bridge'
import { createDeviceAuth, type OauthToken } from '../../_shared/tracker-kit/device-auth'
import { IMPORT_DISMISSED_KEY, shouldOfferImport } from './import-card'
import { createWetrakrTransport } from './oauth'
import { parseAccount, parseActivities, toPlaybackRows } from './parse'
import { createPrefs, type PrefKind } from '../../_shared/tracker-kit/prefs'
import { pullPlayback } from '../../_shared/tracker-kit/playback'
import { startScheduler } from '../../_shared/tracker-kit/scheduler'
import { createStatus } from '../../_shared/tracker-kit/status'
import { FAILURE_KEY, runWetrakrSync, SNAPSHOT_KEY, UNMARKED_KEY, type SyncHost } from './sync-engine'
import { createScrobbler } from './tracker'

/** Lumovis appnyckel hos WeTrakr. Publikt id — ingen hemlighet följer med (villkoren förbjuder det). */
export const WETRAKR_CLIENT_ID = '594820c83791dbbf0cdb157275570439'
const PLUGIN_VERSION = '0.1.0'
const PREFS_EVENT = 'lumio-wetrakr-prefs-changed'
const AUTH_EVENT = 'lumio-wetrakr-auth-changed'
const IMPORT_EVENT = 'lumio-wetrakr-import-changed'
const TOKEN_KEY = 'wetrakr_oauth'
const LAST_SYNC_KEY = 'wetrakr_last_sync'
const PLAYING_STAMP_KEY = 'wetrakr_playing_stamp'

export function log(message: string): void {
  void fetch(`/api/debug-log?msg=${encodeURIComponent(`[wetrakr] ${message}`)}`).catch(() => {})
}

const readJson = <T,>(key: string): T | null => {
  try {
    const raw = getScopedStorageItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
const writeJson = (key: string, value: unknown) => {
  if (value === null) removeScopedStorageItem(key)
  else setScopedStorageItem(key, JSON.stringify(value))
}
const emit = (name: string) => window.dispatchEvent(new CustomEvent(name))
const listen = (name: string, listener: () => void) => {
  window.addEventListener(name, listener)
  return () => window.removeEventListener(name, listener)
}

export const prefs = createPrefs(
  { get: (k) => getScopedStorageItem(k), set: (k, v) => setScopedStorageItem(k, v) },
  () => emit(PREFS_EVENT),
  'wetrakr',
)
export const onPrefsChanged = (listener: () => void) => listen(PREFS_EVENT, listener)
/** Ny token eller frånkoppling — det som byter vem vi är hos WeTrakr. */
export const onAuthChanged = (listener: () => void) => listen(AUTH_EVENT, listener)

export const prefsSnapshot = (): Record<PrefKind, boolean> => ({
  scrobble: prefs.isOn('scrobble'), watched: prefs.isOn('watched'), watchlist: prefs.isOn('watchlist'),
})

const lastSync = readJson<{ at: number; changes: number }>(LAST_SYNC_KEY)
export const status = createStatus(lastSync ? { lastSyncAt: lastSync.at, lastChanges: lastSync.changes } : {})

const readToken = () => readJson<OauthToken>(TOKEN_KEY)

// eslint-disable-next-line prefer-const -- api och device behöver varandra.
let device: ReturnType<typeof createDeviceAuth>

export const api = createWetrakrApi({
  fetchImpl: (...args) => fetch(...args),
  clientId: WETRAKR_CLIENT_ID,
  getToken: () => device.getAccessToken(),
  now: () => Date.now(),
  log,
  onUnauthorized: () => device.forceRefresh(),
})

device = createDeviceAuth({
  transport: createWetrakrTransport(api, WETRAKR_CLIENT_ID, () => readToken()?.refreshToken ?? null),
  scope: '',
  fallbackVerificationUri: 'https://wetrakr.com/activate',
  readToken,
  writeToken: (token) => {
    writeJson(TOKEN_KEY, token)
    emit(AUTH_EVENT)
  },
  now: () => Date.now(),
  schedule: (fn, ms) => window.setTimeout(fn, ms),
  cancel: (handle) => window.clearTimeout(handle as number),
  clientId: WETRAKR_CLIENT_ID,
  log,
  onConnected: () => checkConnection(),
  scopeId: () => getActiveProfileId(),
})
export { device }

/** Inloggningen på den här enheten (enhetslokal — refresh-token roterar). */
export const hasAuth = () => device.hasToken()

export const scrobbler = createScrobbler({ api, prefs, log, appVersion: PLUGIN_VERSION })

// ---- Importkortet -----------------------------------------------------------

let remoteWatchedCount: number | null = null
export const offerImport = () => shouldOfferImport({
  traktConnected: Boolean(getTraktAuth()),
  remoteWatchedCount,
  dismissed: getScopedStorageItem(IMPORT_DISMISSED_KEY) === '1',
})
export const onImportChanged = (listener: () => void) => listen(IMPORT_EVENT, listener)
export function dismissImport(): void {
  setScopedStorageItem(IMPORT_DISMISSED_KEY, '1')
  emit(IMPORT_EVENT)
  status.set({})
}
async function refreshImportOffer(): Promise<void> {
  if (!getTraktAuth() || getScopedStorageItem(IMPORT_DISMISSED_KEY) === '1') return
  const result = await api.call<{ all?: unknown }>('GET', '/sync/tracking/watched/counters')
  remoteWatchedCount = result.ok && typeof result.data?.all === 'number' ? result.data.all : null
  emit(IMPORT_EVENT)
  status.set({})
}

// ---- Synken ------------------------------------------------------------------

const syncHost: SyncHost = {
  getShows: () => getWatchlist(),
  getMovies: () => getMovieWatchlist(),
  addShows: (entries) => addWatchlistEntries(entries, { source: 'tracker' }),
  removeShow: (id) => removeFromWatchlist(id, { source: 'tracker' }),
  addMovies: (entries) => addMovieWatchlistEntries(entries.map((e) => ({ ...e, monitorForStreams: false })), { source: 'tracker' }),
  removeMovie: (id) => removeFromMovieWatchlist(id, { source: 'tracker' }),
  getWatchedEpisodes: () => getWatchedEpisodes(),
  getWatchedMovies: () => getWatchedMovies(),
  markEpisodesWatched: (episodes) => { addWatchedEpisodes(episodes, { source: 'tracker' }) },
  markMoviesWatched: (movies) => { addWatchedMovies(movies, { source: 'tracker' }) },
  planWatchlistSync: (local, remote, snap, rule, opts) => planWatchlistSync(local, remote, snap, rule, opts),
  readJson,
  writeJson,
  waitForStartIdle: () => waitForStartIdle(),
  log,
  now: () => Date.now(),
  accountKey: () => status.get().accountKey,
  scopeId: () => getActiveProfileId(),
}

/** Bryggans avmarkering, direkt vid händelsen — synken markerar då inte titeln sedd igen. */
function markUnmarked(key: string, at: string): void {
  writeJson(UNMARKED_KEY, { ...(readJson<Record<string, string>>(UNMARKED_KEY) ?? {}), [key]: at })
}
function clearUnmarked(key: string): void {
  const current = readJson<Record<string, string>>(UNMARKED_KEY)
  if (!current || !(key in current)) return
  const { [key]: _gone, ...rest } = current
  writeJson(UNMARKED_KEY, rest)
}

/** Vem är vi hos WeTrakr? `GET /account/settings` — också beviset att token gäller. */
export async function checkConnection(): Promise<void> {
  if (!hasAuth()) { status.set({ connection: 'none', username: null, supporter: false, accountKey: null }); return }
  const scope = getActiveProfileId()
  const previous = status.get().connection
  if (previous === 'none' || previous === 'bad-key') status.set({ connection: 'checking' })
  const result = await api.call('GET', '/account/settings')
  if (getActiveProfileId() !== scope) return
  if (result.ok) {
    const account = parseAccount(result.data)
    status.set({ connection: 'ok', username: account.username, supporter: false, accountKey: account.accountKey })
    void refreshImportOffer()
  } else if (result.status === 401) {
    status.set({ connection: 'bad-key', username: null, supporter: false, accountKey: null })
  } else if (result.status === 429) {
    status.set({ connection: previous === 'checking' ? 'ok' : previous, pausedUntil: api.pausedUntil() })
  } else {
    status.set({ connection: 'offline' })
  }
}

export async function syncNow(opts: { pushWatched: boolean; reason: string; full?: boolean }): Promise<void> {
  if (hasAuth() && !status.get().accountKey) await checkConnection()
  status.set({ syncing: true })
  const out = await runWetrakrSync({ host: syncHost, api, prefs, hasAuth }, opts)
  const patch: Parameters<typeof status.set>[0] = { syncing: false, pausedUntil: api.pausedUntil() }
  if (out.status === 'done' || out.status === 'unchanged') {
    patch.lastSyncAt = Date.now()
    patch.lastChanges = out.status === 'done' ? out.changes : 0
    writeJson(LAST_SYNC_KEY, { at: patch.lastSyncAt, changes: patch.lastChanges })
    if (status.get().connection === 'bad-key') patch.connection = 'ok'
  }
  if (out.status === 'failed' && out.authFailed) patch.connection = 'bad-key'
  status.set(patch)
  if (out.status === 'done' || out.status === 'unchanged') await pullContinueWatching(opts.full === true)
}

/// Fortsätt titta: WeTrakrs lista med pausade titlar (`/sync/tracking/playing`).
/// Den har inga journalrader, så den läses bara om när `last_playback_at`
/// rört sig sedan förra läsningen — eller vid Synka nu.
async function pullContinueWatching(force: boolean): Promise<void> {
  if (!prefs.isOn('watched') || !hasAuth() || api.pausedUntil() > Date.now()) return
  const acts = await api.call<unknown>('GET', '/sync/last_activities')
  const stamp = acts.ok ? parseActivities(acts.data).playing : null
  if (!force && stamp && stamp === getScopedStorageItem(PLAYING_STAMP_KEY)) return
  await pullPlayback({
    enabled: true,
    importer: canImportPlaybackPositions() ? (items) => importPlaybackPositions('wetrakr', items) : null,
    fetch: async () => {
      const movies = await api.call<unknown>('GET', '/sync/tracking/playing/movies', { query: { limit: 100 } })
      if (!movies.ok) return { ok: false, error: movies.error }
      const episodes = await api.call<unknown>('GET', '/sync/tracking/playing/episodes', { query: { limit: 100 } })
      if (!episodes.ok) return { ok: false, error: episodes.error }
      return { ok: true, data: toPlaybackRows(movies.data, episodes.data) }
    },
    log,
  }).then(() => { if (stamp) setScopedStorageItem(PLAYING_STAMP_KEY, stamp) })
    .catch((error: unknown) => log(`fortsätt titta: ${error instanceof Error ? error.message : String(error)}`))
}

/// Koppla från: återkalla token hos WeTrakr och radera pluginets WeTrakr-data
/// på enheten (villkoren: "delete on disconnect"). Sett-markeringar i Lumovis
/// historik ligger kvar — de är användarens egen historik i appen.
export async function disconnect(): Promise<void> {
  await device.disconnect()
  for (const key of [SNAPSHOT_KEY, FAILURE_KEY, UNMARKED_KEY, LAST_SYNC_KEY, PLAYING_STAMP_KEY, IMPORT_DISMISSED_KEY]) removeScopedStorageItem(key)
  remoteWatchedCount = null
  status.set({ lastSyncAt: null, lastChanges: 0 })
  await checkConnection()
}

/** Sekundtick medan en enhetskod väntar — nedräkningen. Bara då. */
const tickListeners = new Set<() => void>()
let ticker: number | null = null
device.subscribe(() => {
  const waiting = device.state().phase === 'waiting'
  if (waiting && ticker == null) {
    ticker = window.setInterval(() => { for (const l of tickListeners) l() }, 1000)
  } else if (!waiting && ticker != null) {
    window.clearInterval(ticker)
    ticker = null
  }
})
export const onTick = (listener: () => void) => {
  tickListeners.add(listener)
  return () => { tickListeners.delete(listener) }
}

/** Allt som ska leva medan appen är igång — monteras av bootstrap-komponenten. */
export function startBackground(): () => void {
  void checkConnection()
  const offAuthCheck = onAuthChanged(() => { void checkConnection() })
  const offProfileCheck = onProfileChanged(() => {
    device.cancel()
    remoteWatchedCount = null
    status.set({ connection: 'none', username: null, supporter: false, accountKey: null })
    restartBridge()
    void checkConnection()
  })
  const stopScheduler = startScheduler({
    run: (opts) => syncNow(opts),
    neverSynced: () => hasAuth() && status.get().lastSyncAt == null,
    intervalMs: 30 * 60_000,
    onKeyChanged: (l) => onAuthChanged(l),
    onPrefsChanged: (l) => onPrefsChanged(l),
    onProfileChanged: (l) => onProfileChanged(l),
  })
  const makeBridge = () => startBridge({
    subscribe: {
      onShow: (l) => onWatchlistMutation(l),
      onMovie: (l) => onMovieWatchlistMutation(l),
      onEpisodeWatched: (l) => onWatchedEpisodeMutation(l),
      onMovieWatched: (l) => onWatchedMovieMutation(l),
    },
    api, prefs, isUserMutation, log, markUnmarked, clearUnmarked,
    now: () => Date.now(),
    schedule: (fn, ms) => window.setTimeout(fn, ms),
    cancel: (h) => window.clearTimeout(h as number),
  })
  let stopBridge = makeBridge()
  function restartBridge() {
    stopBridge()
    stopBridge = makeBridge()
  }
  return () => {
    offAuthCheck()
    offProfileCheck()
    stopScheduler()
    stopBridge()
    device.cancel()
  }
}
