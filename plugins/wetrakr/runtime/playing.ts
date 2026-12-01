import type { WetrakrApi } from './api'
import { parseActivities, toPlaybackRows } from './parse'
import { normalizePlaybackRow, type PlaybackRow } from '../../_shared/tracker-kit/playback'

/// Fortsätt titta från WeTrakrs lista med pausade titlar
/// (`/sync/tracking/playing/{movies,episodes}`). Listan har inga journalrader,
/// så den läses bara om när `last_playback_at` rört sig — eller vid Synka nu.
/// Stämpeln sparas BARA när hämtningen lyckades; annars försöker nästa synk igen.
export async function pullPlayingList(deps: {
  api: WetrakrApi
  enabled: boolean
  importer: ((items: unknown[]) => Promise<{ applied: number }> | null) | null
  getStamp(): string | null
  setStamp(stamp: string): void
  log(message: string): void
  force: boolean
  /** Stämpeln ur synkens egen `last_activities` — då behövs inget eget anrop. */
  knownStamp?: string | null
}): Promise<void> {
  if (!deps.enabled || !deps.importer) return
  let stamp: string | null
  if (deps.knownStamp !== undefined) stamp = deps.knownStamp
  else {
    const acts = await deps.api.call<unknown>('GET', '/sync/last_activities')
    stamp = acts.ok ? parseActivities(acts.data).playing : null
  }
  if (!deps.force && stamp && stamp === deps.getStamp()) return
  const movies = await deps.api.call<unknown>('GET', '/sync/tracking/playing/movies', { query: { limit: 100 } })
  if (!movies.ok) { deps.log(`fortsätt titta: hämtningen misslyckades (${movies.status})`); return }
  const episodes = await deps.api.call<unknown>('GET', '/sync/tracking/playing/episodes', { query: { limit: 100 } })
  if (!episodes.ok) { deps.log(`fortsätt titta: hämtningen misslyckades (${episodes.status})`); return }
  const rows = toPlaybackRows(movies.data, episodes.data).map((r) => normalizePlaybackRow(r)).filter((r): r is PlaybackRow => r !== null)
  const pending = deps.importer(rows)
  if (pending) {
    const { applied } = await pending
    deps.log(`fortsätt titta: ${rows.length} pausade hos WeTrakr, ${applied} inlagda`)
  }
  if (stamp) deps.setStamp(stamp)
}
