import { readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

/**
 * SPÄRR EFTER FEL PIN (2026-12-13). Fyrsiffrig PIN går att gissa sig till på
 * en kväll; efter fem fel i rad tar grinden inte emot fler försök på fem
 * minuter. Sparas i pluginlagringen så att en omstart av appen inte nollar
 * spärren. Rätt PIN nollställer räkningen.
 */
const KEY = 'pin_lockout_v1'
export const PIN_MAX_FAILS = 5
export const PIN_LOCKOUT_MS = 5 * 60_000

interface State { fails: number; until: number }

function read(): State {
  const raw = readPluginJson<Partial<State> | null>(LIVE_TV_PLUGIN_ID, KEY, null)
  const fails = typeof raw?.fails === 'number' && raw.fails > 0 ? Math.floor(raw.fails) : 0
  const until = typeof raw?.until === 'number' && raw.until > 0 ? raw.until : 0
  return { fails, until }
}

/** Millisekunder kvar av spärren; 0 = inte spärrad. */
export function pinLockedOutFor(nowMs: number = Date.now()): number {
  return Math.max(0, read().until - nowMs)
}

export function recordPinResult(ok: boolean, nowMs: number = Date.now()): void {
  if (ok) { writePluginJson(LIVE_TV_PLUGIN_ID, KEY, { fails: 0, until: 0 }); return }
  const state = read()
  // En utgången spärr: räkningen börjar om.
  const fails = (state.until && state.until <= nowMs ? 0 : state.fails) + 1
  writePluginJson(LIVE_TV_PLUGIN_ID, KEY, fails >= PIN_MAX_FAILS ? { fails: 0, until: nowMs + PIN_LOCKOUT_MS } : { fails, until: 0 })
}
