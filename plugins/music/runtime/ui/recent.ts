import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, onProfileChanged, setScopedStorageItem } from '@/lib/plugin-sdk'

/** "Fortsätt lyssna": de tre senast spelade albumen/spellistorna, per profil. */
export interface RecentItem {
  kind: 'album' | 'playlist'
  id: string
  sourceId: string
  title: string
  subtitle: string
  coverId?: string
}

export const RECENT_KEY = 'music_recent_v1'
const MAX = 3
const listeners = new Set<() => void>()
let cache: { raw: string | null; list: RecentItem[] } | null = null

export function listRecent(): RecentItem[] {
  const raw = getScopedStorageItem(RECENT_KEY)
  if (cache && cache.raw === raw) return cache.list
  let list: RecentItem[] = []
  try {
    const parsed: unknown = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) {
      list = parsed.filter((r): r is RecentItem => !!r && typeof r === 'object' && typeof (r as RecentItem).id === 'string'
        && ((r as RecentItem).kind === 'album' || (r as RecentItem).kind === 'playlist') && typeof (r as RecentItem).title === 'string').slice(0, MAX)
    }
  } catch { list = [] }
  cache = { raw, list }
  return list
}

export function rememberPlayed(item: RecentItem): void {
  const rest = listRecent().filter((r) => !(r.kind === item.kind && r.id === item.id && r.sourceId === item.sourceId))
  setScopedStorageItem(RECENT_KEY, JSON.stringify([item, ...rest].slice(0, MAX)))
  for (const l of listeners) l()
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  // Historiken är profilens: läs om när profilen byts.
  const offProfile = onProfileChanged(cb)
  return () => { listeners.delete(cb); offProfile() }
}

export function useRecent(): RecentItem[] {
  return useSyncExternalStore(subscribe, listRecent, listRecent)
}
