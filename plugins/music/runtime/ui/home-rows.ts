import type { Album } from '../model'
import { seededShuffle } from '../library/mixes'
import { jsonStore } from '../library/store-util'
import { topAlbums } from '../library/stats'
import type { MusicStringKey } from '../music-strings'
import { isCardFx, type CardFx } from './card-fx'

/**
 * STARTSIDANS RADER (Jerry 2026-12-15: "massa olika homerows … och styra vad
 * man vill se i settings"). Varje rad har ett id; ordningen och vilka som är
 * dolda sparas per profil. En rad utan innehåll (inga spelningar, för få
 * album i en genre) ritas inte, även om den är påslagen.
 */
export const HOME_ROWS = ['featured', 'quick', 'continue', 'mixes', 'recent', 'playlists', 'random', 'mostPlayed', 'genres', 'decades', 'moods'] as const
export type HomeRowId = (typeof HOME_ROWS)[number]

export const HOME_ROW_LABEL: Record<HomeRowId, MusicStringKey> = {
  featured: 'homeRowFeatured', quick: 'homeRowQuick', continue: 'continueListening', mixes: 'mixesForYou', recent: 'recentlyAdded', playlists: 'yourPlaylists',
  random: 'homeRowRandom', mostPlayed: 'statsTopAlbums', genres: 'homeRowGenres', decades: 'homeRowDecades', moods: 'findMood',
}

/** Raderna som består av omslagskort och därför kan ha en egen kortanimering. */
export const CARD_ROWS: readonly HomeRowId[] = ['continue', 'recent', 'playlists', 'random', 'mostPlayed', 'genres', 'decades']

export interface HomeLayout { order: HomeRowId[]; hidden: HomeRowId[]; /** Radens egen kortanimering; saknas raden gäller standardvalet. */ fx: Partial<Record<HomeRowId, CardFx>> }
const DEFAULT: HomeLayout = { order: [...HOME_ROWS], hidden: [], fx: {} }
const isRow = (v: unknown): v is HomeRowId => typeof v === 'string' && (HOME_ROWS as readonly string[]).includes(v)

/** Sparad layout, lagad: okända id:n bort, nya rader (en senare version) läggs sist. */
export function normalizeLayout(raw: unknown): HomeLayout {
  const r = (raw ?? {}) as { order?: unknown; hidden?: unknown; fx?: unknown }
  const seen = new Set<HomeRowId>()
  const order = (Array.isArray(r.order) ? r.order : []).filter(isRow).filter((id) => (seen.has(id) ? false : (seen.add(id), true)))
  for (const id of HOME_ROWS) if (!seen.has(id)) order.push(id)
  const fx: Partial<Record<HomeRowId, CardFx>> = {}
  if (r.fx && typeof r.fx === 'object') for (const [k, v] of Object.entries(r.fx as Record<string, unknown>)) if (isRow(k) && CARD_ROWS.includes(k) && isCardFx(v)) fx[k] = v
  return { order, hidden: [...new Set((Array.isArray(r.hidden) ? r.hidden : []).filter(isRow))], fx }
}

const store = jsonStore<HomeLayout>('music_home_rows_v1', DEFAULT, (v): v is HomeLayout => !!v && typeof v === 'object' && Array.isArray((v as HomeLayout).order) && Array.isArray((v as HomeLayout).hidden))
export const getHomeLayout = (): HomeLayout => normalizeLayout(store.read())
export function useHomeLayout(): HomeLayout { return normalizeLayout(store.use()) }

export function toggleHomeRow(id: HomeRowId): void {
  const l = getHomeLayout()
  store.write({ ...l, hidden: l.hidden.includes(id) ? l.hidden.filter((h) => h !== id) : [...l.hidden, id] })
}

/** Flytta en rad ett steg upp (-1) eller ner (+1); i kanten händer inget. */
export function moveHomeRow(id: HomeRowId, delta: -1 | 1): void {
  const l = getHomeLayout()
  const from = l.order.indexOf(id)
  const to = from + delta
  if (from < 0 || to < 0 || to >= l.order.length) return
  const order = [...l.order]
  ;[order[from], order[to]] = [order[to]!, order[from]!]
  store.write({ ...l, order })
}

export function resetHomeLayout(): void { store.write(DEFAULT) }

/** Radens egen kortanimering; null = tillbaka till standardvalet. */
export function setHomeRowFx(id: HomeRowId, fx: CardFx | null): void {
  const l = getHomeLayout()
  const next = { ...l.fx }
  if (fx) next[id] = fx
  else delete next[id]
  store.write({ ...l, fx: next })
}

/** De synliga raderna i sin ordning. */
export function visibleRows(l: HomeLayout): HomeRowId[] { return l.order.filter((id) => !l.hidden.includes(id)) }

/* ---------- Radernas innehåll ---------- */

/** En rad behöver minst så här många album för att vara värd platsen. */
export const ROW_MIN = 3
const ROW_MAX = 14
const GROUPS_MAX = 3

/** Dagens slumpade album: samma hela dagen, nya i morgon. */
export function randomAlbums(albums: Album[], now = Date.now()): Album[] {
  return seededShuffle(albums.filter((a) => a.coverId), `home-random:${new Date(now).toDateString()}`).slice(0, ROW_MAX)
}

/** Mest spelade album ur appens egen spelräknare (bara de som går att öppna). */
const norm = (s: string | undefined) => (s ?? '').trim().toLowerCase().replace(/\s+/g, ' ')

/**
 * OMSLAG UR BIBLIOTEKET (Jerry 2026-12-19: "en del skivor får inget omslag,
 * fast de syns på andra ställen"). Spelräknarens låtar saknar ibland omslag;
 * samma album i biblioteket har ett. Samma id i samma källa: omslaget kopieras.
 * Samma titel och artist i en annan källa: bibliotekets album tar platsen,
 * eftersom omslaget bara går att hämta från sin egen källa.
 */
export function withLibraryCovers(albums: Album[], library: Album[]): Album[] {
  const byId = new Map(library.filter((a) => a.coverId).map((a) => [`${a.sourceId}:${a.id}`, a]))
  const byName = new Map<string, Album>()
  for (const a of library) { if (!a.coverId) continue; const k = `${norm(a.title)}\u0000${norm(a.artist)}`; if (!byName.has(k)) byName.set(k, a) }
  return albums.map((a) => {
    if (a.coverId) return a
    const same = byId.get(`${a.sourceId}:${a.id}`)
    if (same) return { ...a, coverId: same.coverId }
    return byName.get(`${norm(a.title)}\u0000${norm(a.artist)}`) ?? a
  })
}

/** Går källan inte att använda? Nere, eller borttagen ur appen (spelräknaren minns den ändå). */
export function sourceUnusable(sources: Array<{ id: string }>, isDown: (sourceId: string) => boolean): (sourceId: string) => boolean {
  const known = new Set(sources.map((s) => s.id))
  return (sourceId) => !known.has(sourceId) || isDown(sourceId)
}

/**
 * SAMMA ALBUM PÅ EN SERVER SOM SVARAR (Jerry 2026-12-19: två servrar med samma
 * skivor, jobbet onåbart hemifrån — omslagen stod tomma och albumet sa "Can't
 * reach the server"). Spelräknaren, cachen och "senast spelat" minns vilken
 * server en skiva spelades från. Är den servern nere tar bibliotekets kopia
 * med samma titel och artist platsen, så både omslag och klick går dit.
 */
export function preferReachable(albums: Album[], library: Album[], isDown: (sourceId: string) => boolean): Album[] {
  if (!albums.some((a) => isDown(a.sourceId))) return albums
  const up = new Map<string, Album>()
  for (const a of library) { if (isDown(a.sourceId)) continue; const k = `${norm(a.title)}\u0000${norm(a.artist)}`; if (!up.has(k)) up.set(k, a) }
  const seen = new Set<string>()
  const out: Album[] = []
  for (const a of albums) {
    const pick = isDown(a.sourceId) ? (up.get(`${norm(a.title)}\u0000${norm(a.artist)}`) ?? a) : a
    const k = `${pick.sourceId}:${pick.id}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push(pick)
  }
  return out
}

export function mostPlayedAlbums(): Album[] {
  return topAlbums(ROW_MAX).filter((a) => a.seed.albumId).map((a) => ({ id: a.seed.albumId!, sourceId: a.seed.sourceId, title: a.album, artist: a.artist, ...(a.seed.year ? { year: a.seed.year } : {}), ...(a.seed.coverId ? { coverId: a.seed.coverId } : {}) }))
}

function grouped<K extends string | number>(albums: Album[], keyOf: (a: Album) => { key: K; label: string } | null): Array<{ key: K; label: string; albums: Album[] }> {
  const groups = new Map<K, { key: K; label: string; albums: Album[] }>()
  for (const a of albums) {
    const k = keyOf(a)
    if (!k) continue
    const g = groups.get(k.key)
    if (g) g.albums.push(a)
    else groups.set(k.key, { key: k.key, label: k.label, albums: [a] })
  }
  return [...groups.values()].filter((g) => g.albums.length >= ROW_MIN)
}

/** En rad per genre, de tre största genrerna. */
export function genreRows(albums: Album[]): Array<{ key: string; label: string; albums: Album[] }> {
  return grouped(albums, (a) => { const g = (a.genre ?? '').trim(); return g ? { key: g.toLowerCase(), label: g } : null })
    .sort((a, b) => b.albums.length - a.albums.length || a.label.localeCompare(b.label)).slice(0, GROUPS_MAX).map((g) => ({ ...g, albums: g.albums.slice(0, ROW_MAX) }))
}

/** En rad per årtionde, de tre med flest album, nyast först. */
export function decadeRows(albums: Album[]): Array<{ key: number; albums: Album[] }> {
  return grouped(albums, (a) => (a.year && a.year > 0 ? { key: Math.floor(a.year / 10) * 10, label: '' } : null))
    .sort((a, b) => b.albums.length - a.albums.length).slice(0, GROUPS_MAX).sort((a, b) => b.key - a.key)
    .map((g) => ({ key: g.key, albums: [...g.albums].sort((a, b) => (b.year ?? 0) - (a.year ?? 0)).slice(0, ROW_MAX) }))
}
