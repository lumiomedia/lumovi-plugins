/**
 * Spelarens alternativmeny (⋯) går att anpassa: varje post kan döljas i
 * inställningarna. Posterna som bara finns ibland (ljud & text, statistik,
 * inspelning) döljs på samma sätt när de finns.
 */
export const PLAYER_MENU_KEYS = ['guide', 'av', 'multi', 'pause', 'fav', 'info', 'stats', 'screen-off', 'record'] as const
export type PlayerMenuKey = typeof PLAYER_MENU_KEYS[number]

export function sanitizePlayerMenuHidden(raw: unknown): PlayerMenuKey[] {
  if (!Array.isArray(raw)) return []
  const known = new Set<string>(PLAYER_MENU_KEYS)
  return [...new Set(raw.filter((k): k is PlayerMenuKey => typeof k === 'string' && known.has(k)))]
}

/** Menyn utan de dolda posterna — men aldrig tom (allt dolt = allt visas). */
export function filterPlayerMenu<T extends { key: string }>(actions: T[], hidden: readonly string[]): T[] {
  if (hidden.length === 0) return actions
  const kept = actions.filter((a) => !hidden.includes(a.key))
  return kept.length > 0 ? kept : actions
}

export function togglePlayerMenuKey(hidden: readonly PlayerMenuKey[], key: PlayerMenuKey): PlayerMenuKey[] {
  return hidden.includes(key) ? hidden.filter((k) => k !== key) : [...hidden, key]
}
