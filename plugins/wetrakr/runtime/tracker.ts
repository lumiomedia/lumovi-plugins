import type { Prefs } from '../../_shared/tracker-kit/prefs'
import type { WetrakrApi } from './api'
import { buildScrobbleBody } from './payloads'
import type { ScrobbleEvent } from './types'

/** Samma tröskel som WeTrakrs standard, skickad uttryckligen på varje anrop. */
const MIN_PROGRESS = 80

/// Spelarens start/paus/stopp till WeTrakr — ett anrop per användarhandling.
/// Pulser skickas aldrig (WeTrakr räknar själv fram förloppet ur klockan),
/// och en paus eller ett stopp skickas bara efter en start för samma titel.
/// Anropen går i tur och ordning, så att ett stopp aldrig hinner före sin start.
export function createScrobbler(deps: { api: WetrakrApi; prefs: Prefs; log: (message: string) => void; appVersion: string; hasAuth(): boolean }): (event: ScrobbleEvent) => Promise<void> {
  const started = new Set<string>()
  let chain: Promise<void> = Promise.resolve()

  const keyOf = (e: ScrobbleEvent) => `${e.mediaType}:${e.tmdbId ?? e.imdbId}:${e.season ?? ''}:${e.episode ?? ''}`

  async function send(e: ScrobbleEvent): Promise<void> {
    const body = buildScrobbleBody(e, deps.appVersion)
    if (!body) {
      deps.log(`scrobble ${e.action}: titel utan id — hoppas över`)
      return
    }
    const key = keyOf(e)
    if (e.action !== 'start' && !started.has(key)) return
    const result = await deps.api.call('POST', `/scrobble/${e.action}`, { body, query: { min_progress: MIN_PROGRESS } })
    if (e.action === 'start') started.add(key)
    else if (e.action === 'stop') started.delete(key)
    if (!result.ok) deps.log(`scrobble ${e.action} ${key}: ${result.status} ${result.error}`)
  }

  return (event) => {
    // Utan inloggning (frånkopplad, avvisad förnyelse) går ingenting till WeTrakr.
    if (event.pulse || !deps.prefs.isOn('scrobble') || !deps.hasAuth()) return Promise.resolve()
    chain = chain.then(() => send(event)).catch((error: unknown) => deps.log(`scrobble: ${error instanceof Error ? error.message : String(error)}`))
    return chain
  }
}
