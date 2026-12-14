import { useSyncExternalStore } from 'react'

/**
 * Plus-funktionerna (offlinemusik, festläget) frågas genom värdens
 * `ctx.supporter` — pluginbuntens egen kopia av appens moduler vet inget om
 * kontot. Utan fältet (äldre värd) är funktionerna låsta.
 */
/** Värdens `ctx.supporter` (lib/supporter/plugin-api.ts), den del musiken använder. */
export interface PluginSupporterApi {
  hasFeature(id: string): boolean
  subscribe(listener: () => void): () => void
  status(): Promise<unknown>
}

export type MusicFeature = 'musicOffline' | 'musicParty'

let api: PluginSupporterApi | undefined
const listeners = new Set<() => void>()
let version = 0

export function setMusicSupporter(next: PluginSupporterApi | undefined): void {
  api = next
  version += 1
  for (const l of listeners) l()
}

export function hasMusicFeature(id: MusicFeature): boolean {
  return api?.hasFeature(id) ?? false
}

function subscribe(l: () => void): () => void {
  listeners.add(l)
  const off = api?.subscribe(() => { version += 1; l() })
  return () => { listeners.delete(l); off?.() }
}

export function useMusicFeature(id: MusicFeature): boolean {
  useSyncExternalStore(subscribe, () => version, () => version)
  return hasMusicFeature(id)
}
