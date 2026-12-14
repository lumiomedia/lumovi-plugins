import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, onProfileChanged, setScopedStorageItem } from '@/lib/plugin-sdk'

/**
 * En liten JSON-post i profilens lagring, med lyssnare och en React-krok.
 * Läsningen cachas på den råa strängen: samma värde (samma referens) tills
 * posten ändras eller profilen byts.
 */
export function jsonStore<T>(key: string, empty: T, valid: (v: unknown) => v is T) {
  const listeners = new Set<() => void>()
  let cache: { raw: string | null; value: T } | null = null
  let profileHooked = false
  const notify = () => { for (const l of listeners) l() }
  function read(): T {
    const raw = getScopedStorageItem(key)
    if (cache && cache.raw === raw) return cache.value
    let value = empty
    try {
      const parsed: unknown = raw ? JSON.parse(raw) : empty
      value = valid(parsed) ? parsed : empty
    } catch { value = empty }
    cache = { raw, value }
    return value
  }
  function write(value: T): void {
    try { setScopedStorageItem(key, JSON.stringify(value)) } catch { /* fullt: det som syns nu gäller sessionen ut */ }
    cache = { raw: getScopedStorageItem(key), value }
    notify()
  }
  function subscribe(cb: () => void): () => void {
    listeners.add(cb)
    if (!profileHooked) { profileHooked = true; onProfileChanged(() => { cache = null; notify() }) }
    return () => { listeners.delete(cb) }
  }
  const use = (): T => useSyncExternalStore(subscribe, read, read)
  return { read, write, subscribe, use }
}
