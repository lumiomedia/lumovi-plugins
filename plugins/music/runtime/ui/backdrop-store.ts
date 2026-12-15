import { useSyncExternalStore } from 'react'
import { usePlayerField } from '../player/engine'

/**
 * SIDANS BAKGRUND FÖLJER ALBUMET (Jerry 2026-12-15). Menyn och sidan är två
 * skilda React-träd i samma pluginbunt, så de delar den här lilla butiken och
 * ritar samma omslag bakom sig — då ser menyn ut som glas över sidan.
 *
 * Ordning: albumsidan som står öppen, annars låten som spelas, annars hemmets
 * utvalda album.
 */
export interface BackdropCover { sourceId: string; coverId: string }

let album: BackdropCover | null = null
let featured: BackdropCover | null = null
const listeners = new Set<() => void>()
const same = (a: BackdropCover | null, b: BackdropCover | null) => a?.sourceId === b?.sourceId && a?.coverId === b?.coverId
const notify = () => { for (const l of listeners) l() }

const cover = (sourceId: string | undefined, coverId: string | undefined): BackdropCover | null => (sourceId && coverId ? { sourceId, coverId } : null)

/** Albumsidan anmäler sitt omslag medan den står öppen; `null` när den stängs. */
export function setAlbumBackdrop(sourceId?: string, coverId?: string): void {
  const next = cover(sourceId, coverId)
  if (same(album, next)) return
  album = next
  notify()
}

/** Hemmets utvalda album: bakgrunden innan något spelas. */
export function setFeaturedBackdrop(sourceId?: string, coverId?: string): void {
  const next = cover(sourceId, coverId)
  if (same(featured, next)) return
  featured = next
  notify()
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}
const getAlbum = () => album
const getFeatured = () => featured

export function useBackdropCover(): BackdropCover | null {
  const open = useSyncExternalStore(subscribe, getAlbum, getAlbum)
  const fallback = useSyncExternalStore(subscribe, getFeatured, getFeatured)
  const sourceId = usePlayerField((s) => s.queue.current?.sourceId)
  const coverId = usePlayerField((s) => s.queue.current?.coverId)
  return open ?? cover(sourceId, coverId) ?? fallback
}

export function _resetBackdropForTest(): void { album = null; featured = null; notify() }
