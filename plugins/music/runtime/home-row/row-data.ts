import * as sdk from '@/lib/plugin-sdk'
import type { Album, MusicSource, Playlist, Track } from '../model'
import { loadAlbums, type PageCursor } from '../library/catalog'
import { cacheGet, cachePut } from '../library/disk-cache'
import { seededShuffle } from '../library/mixes'
import { musicText } from '../music-strings'
import { settleSources } from '../sources/deadline'
import { clientFor, listSources } from '../sources/source-store'

/**
 * MUSIKRADEN PÅ APPENS STARTSIDA (Jerry 2026-12-16): en rad med album som
 * användaren själv väljer innehåll för — slumpade album, senast tillagda, en
 * genre, ett årtionde, en artist eller en spellista. Valet är radens `option`
 * i värdens Anpassa startsidan; samma källa kan läggas till flera gånger med
 * olika val.
 */
export type RowOption =
  | { kind: 'random' }
  | { kind: 'recent' }
  | { kind: 'genre'; name: string }
  | { kind: 'decade'; decade: number }
  | { kind: 'artist'; name: string }
  | { kind: 'playlist'; sourceId: string; id: string }

export function encodeRowOption(o: RowOption): string {
  switch (o.kind) {
    case 'random': return ''
    case 'recent': return 'recent'
    case 'genre': return `g:${o.name}`
    case 'decade': return `d:${o.decade}`
    case 'artist': return `a:${o.name}`
    case 'playlist': return `p:${encodeURIComponent(o.sourceId)}|${encodeURIComponent(o.id)}`
  }
}

/** Det sparade valet; allt okänt (en äldre version, ett trasigt värde) är standardraden. */
export function parseRowOption(raw: string | null | undefined): RowOption {
  const v = (raw ?? '').trim()
  if (v === 'recent') return { kind: 'recent' }
  if (v.startsWith('g:') && v.length > 2) return { kind: 'genre', name: v.slice(2) }
  if (v.startsWith('a:') && v.length > 2) return { kind: 'artist', name: v.slice(2) }
  if (v.startsWith('d:')) { const n = Number(v.slice(2)); if (Number.isFinite(n) && n > 0) return { kind: 'decade', decade: n } }
  if (v.startsWith('p:')) {
    const [s, id] = v.slice(2).split('|')
    try { if (s && id) return { kind: 'playlist', sourceId: decodeURIComponent(s), id: decodeURIComponent(id) } } catch { /* trasig kodning: standardraden */ }
  }
  return { kind: 'random' }
}

const low = (s: string | undefined) => (s ?? '').trim().toLowerCase()
const byText = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

/** Albumen för ett val ur biblioteket. Slumpen är densamma hela dagen och ny i morgon. */
export function pickRowAlbums(option: RowOption, library: Album[], count: number, now = Date.now()): Album[] {
  const day = new Date(now).toDateString()
  const shuffled = (list: Album[], seed: string) => seededShuffle(list, `app-row:${seed}:${day}`).slice(0, count)
  switch (option.kind) {
    case 'genre': return shuffled(library.filter((a) => low(a.genre) === low(option.name)), `g:${low(option.name)}`)
    case 'decade': return shuffled(library.filter((a) => a.year && Math.floor(a.year / 10) * 10 === option.decade), `d:${option.decade}`)
    case 'artist': return library.filter((a) => low(a.artist) === low(option.name)).sort((a, b) => (a.year ?? 0) - (b.year ?? 0) || byText(a.title, b.title)).slice(0, count)
    default: return shuffled(library.filter((a) => a.coverId), 'all')
  }
}

/** Så många album läses som mest för raden och dess val. */
const LIBRARY_MAX = 900
const sourcesKey = (sources: MusicSource[]) => sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
let libraryMemo: { key: string; albums: Promise<Album[]> } | null = null

/** Biblioteket (titlar, artister, år, genrer): ur listcachen direkt, annars sida för sida från källorna. */
export function loadRowLibrary(sources: MusicSource[] = listSources()): Promise<Album[]> {
  const key = sourcesKey(sources)
  if (libraryMemo && libraryMemo.key === key) return libraryMemo.albums
  const albums = (async () => {
    const day = new Date().toDateString()
    const saved = await cacheGet<{ day: string; albums: Album[] }>(`rowlib|${key}`)
    if (saved && saved.day === day && saved.albums.length > 0) return saved.albums
    let cursor: PageCursor = {}
    let all: Album[] = []
    for (;;) {
      const page = await loadAlbums(sources, cursor)
      all = [...all, ...page.items]
      // En källa som inte svarade står kvar på sin plats: fråga inte om den i en slinga.
      const stuck = page.items.length === 0
      if (!page.more || stuck || all.length >= LIBRARY_MAX) break
      cursor = page.next
    }
    if (all.length > 0) cachePut(`rowlib|${key}`, { day, albums: all })
    else if (saved && saved.albums.length > 0) return saved.albums
    return all
  })()
  libraryMemo = { key, albums }
  // Ett tomt svar (ingen källa nådd) får inte fastna för resten av sessionen.
  void albums.then((list) => { if (list.length === 0 && libraryMemo?.albums === albums) libraryMemo = null }, () => { if (libraryMemo?.albums === albums) libraryMemo = null })
  return albums
}

function albumsOfTracks(tracks: Track[]): Album[] {
  const seen = new Set<string>()
  const out: Album[] = []
  for (const t of tracks) {
    if (!t.albumId) continue
    const k = `${t.sourceId}:${t.albumId}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ id: t.albumId, sourceId: t.sourceId, title: t.album, artist: t.artist, ...(t.year ? { year: t.year } : {}), ...(t.genre ? { genre: t.genre } : {}), ...(t.coverId ? { coverId: t.coverId } : {}) })
  }
  return out
}

export interface RowContent { albums: Album[]; /** Spellistans namn, när raden är en spellista. */ name?: string }

export async function loadRowContent(option: RowOption, count: number, sources: MusicSource[] = listSources()): Promise<RowContent> {
  if (sources.length === 0) return { albums: [] }
  if (option.kind === 'recent') {
    const per = await settleSources(sources, (s) => clientFor(s).newestAlbums(count))
    const lists = per.map((p) => (p.ok ? p.value : []))
    const out: Album[] = []
    for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i]!)
    return { albums: out.slice(0, count) }
  }
  if (option.kind === 'playlist') {
    const src = sources.find((s) => s.id === option.sourceId)
    if (!src) return { albums: [] }
    const r = await clientFor(src).playlist(option.id)
    return { albums: albumsOfTracks(r.tracks).slice(0, count), name: r.playlist.title }
  }
  return { albums: pickRowAlbums(option, await loadRowLibrary(sources), count) }
}

/* ---------- Valen i värdens radredigerare ---------- */

let known: { albums: Album[]; playlists: Playlist[] } = { albums: [], playlists: [] }
let choicesLoading: Promise<void> | null = null
const GENRES_MAX = 24
const ARTISTS_MAX = 80
const PLAYLISTS_MAX = 40

/** Läs in det valen byggs av, och säg till värden när det finns. */
export function loadRowChoices(): Promise<void> {
  if (choicesLoading) return choicesLoading
  const sources = listSources()
  if (sources.length === 0) return Promise.resolve()
  const work = (async () => {
    const [albums, lists] = await Promise.all([
      loadRowLibrary(sources).catch(() => [] as Album[]),
      settleSources(sources, (s) => clientFor(s).playlists()).then((per) => per.flatMap((p) => (p.ok ? p.value : []))).catch(() => [] as Playlist[]),
    ])
    known = { albums, playlists: lists }
    // Valen ritas om i värdens redigerare (samma mönster som sportens ligarad).
    ;(sdk as unknown as { notifyPluginRegistryChanged?: () => void }).notifyPluginRegistryChanged?.()
  })()
  choicesLoading = work
  void work.finally(() => { if (known.albums.length === 0) choicesLoading = null })
  return work
}

export function rowChoices(lang: string): Array<{ value: string; label: string }> {
  const out = [
    { value: '', label: musicText(lang, 'homeRowRandom') },
    { value: 'recent', label: musicText(lang, 'recentlyAdded') },
  ]
  const genres = new Map<string, { name: string; n: number }>()
  const artists = new Map<string, { name: string; n: number }>()
  const decades = new Set<number>()
  for (const a of known.albums) {
    const g = low(a.genre)
    if (g) { const e = genres.get(g); if (e) e.n += 1; else genres.set(g, { name: (a.genre ?? '').trim(), n: 1 }) }
    const ar = low(a.artist)
    if (ar) { const e = artists.get(ar); if (e) e.n += 1; else artists.set(ar, { name: a.artist.trim(), n: 1 }) }
    if (a.year && a.year > 0) decades.add(Math.floor(a.year / 10) * 10)
  }
  for (const g of [...genres.values()].sort((a, b) => b.n - a.n || byText(a.name, b.name)).slice(0, GENRES_MAX)) out.push({ value: encodeRowOption({ kind: 'genre', name: g.name }), label: musicText(lang, 'appRowGenre', { name: g.name }) })
  for (const d of [...decades].sort((a, b) => b - a)) out.push({ value: encodeRowOption({ kind: 'decade', decade: d }), label: musicText(lang, 'decadeLabel', { decade: d }) })
  // Artisterna med flest album först i urvalet, sedan A–Ö i listan.
  for (const a of [...artists.values()].sort((x, y) => y.n - x.n || byText(x.name, y.name)).slice(0, ARTISTS_MAX).sort((x, y) => byText(x.name, y.name))) out.push({ value: encodeRowOption({ kind: 'artist', name: a.name }), label: musicText(lang, 'appRowArtist', { name: a.name }) })
  for (const p of known.playlists.slice(0, PLAYLISTS_MAX)) out.push({ value: encodeRowOption({ kind: 'playlist', sourceId: p.sourceId, id: p.id }), label: musicText(lang, 'appRowPlaylist', { name: p.title }) })
  return out
}

/** Radens rubrik för ett val. */
export function rowTitle(lang: string, option: RowOption, name?: string): string {
  switch (option.kind) {
    case 'recent': return musicText(lang, 'recentlyAdded')
    case 'genre': return option.name
    case 'decade': return musicText(lang, 'decadeLabel', { decade: option.decade })
    case 'artist': return option.name
    case 'playlist': return name ?? known.playlists.find((p) => p.id === option.id && p.sourceId === option.sourceId)?.title ?? musicText(lang, 'music')
    default: return musicText(lang, 'homeRowRandom')
  }
}

export function _resetRowDataForTest(): void { known = { albums: [], playlists: [] }; choicesLoading = null; libraryMemo = null }
