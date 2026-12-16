import { useSyncExternalStore } from 'react'
import { usePlayerField } from '../player/engine'

/**
 * SIDANS BAKGRUND FÖLJER ALBUMET (Jerry 2026-12-15). Menyn och sidan är två
 * skilda React-träd i samma pluginbunt, så de delar den här lilla butiken och
 * ritar samma omslag bakom sig — då ser menyn ut som glas över sidan.
 *
 * Ordning: albumet man bläddrat till i coverflow, annars LÅTEN SOM SPELAS,
 * annars albumsidan som står öppen, annars hemmets utvalda album.
 * Jerry 2026-12-16: "bakgrund ska alltid färgas av albumet som spelas" — förut
 * tog en öppen albumsida över, så färgen bytte när man bläddrade runt medan
 * musiken spelade. Coverflow-bläddringen går fortfarande före (hans önskan
 * dagen innan: bakgrunden följer albumet i mitten medan man bläddrar).
 */
export interface BackdropCover { sourceId: string; coverId: string }

let album: BackdropCover | null = null
let featured: BackdropCover | null = null
let browse: BackdropCover | null = null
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

/** Coverflow: albumet i mitten medan man bläddrar bort från det som spelas; utan argument = tillbaka. */
export function setBrowseBackdrop(sourceId?: string, coverId?: string): void {
  const next = cover(sourceId, coverId)
  if (same(browse, next)) return
  browse = next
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
const getBrowse = () => browse

export function useBackdropCover(): BackdropCover | null {
  const browsing = useSyncExternalStore(subscribe, getBrowse, getBrowse)
  const open = useSyncExternalStore(subscribe, getAlbum, getAlbum)
  const fallback = useSyncExternalStore(subscribe, getFeatured, getFeatured)
  const sourceId = usePlayerField((s) => s.queue.current?.sourceId)
  const coverId = usePlayerField((s) => s.queue.current?.coverId)
  return browsing ?? cover(sourceId, coverId) ?? open ?? fallback
}

export function _resetBackdropForTest(): void { album = null; featured = null; browse = null; notify() }
export function _browseBackdropForTest(): BackdropCover | null { return browse }
