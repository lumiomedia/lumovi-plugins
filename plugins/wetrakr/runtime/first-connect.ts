import { prefKeys, type PrefKind } from '../../_shared/tracker-kit/prefs'

const KINDS: PrefKind[] = ['scrobble', 'watched', 'watchlist']

/// Vid första anslutningen slås allt på, så att den som kopplar WeTrakr också
/// får något synkat — men bara om inget reglage någonsin rörts (av eller på).
export function kindsToEnableOnFirstConnect(get: (key: string) => string | null): PrefKind[] {
  const keys = prefKeys('wetrakr')
  return KINDS.every((k) => get(keys[k]) == null) ? [...KINDS] : []
}
