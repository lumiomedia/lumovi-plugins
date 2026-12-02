/**
 * KANALENS GENRE UR IPTV-ORGS ÖPPNA KANALREGISTER (genrechippen, 2026-12-02).
 *
 * Många leverantörers tablåer saknar `<category>` helt (Jerrys panel: 0 av
 * 35 000 program). iptv-org har en kategori per kanal (`news`, `sports`,
 * `kids` …) oberoende av språk, för ~26 000 av ~32 000 kanaler i världen —
 * samma register som appen hämtar logotyperna ur. Här blir kategorin en av
 * våra åtta genrer, per KANAL: temakanaler får rätt genre, blandkanaler
 * (`general`, som SVT1) får ingen hellre än en felaktig.
 *
 * Matchningen följer appens logotypmatchning (`logo_directory.rs`): tvg-id:ts
 * stam först (med landet ur suffixet vid flera träffar), sedan namnets stam.
 * Flera träffar med OLIKA genre och inget land som avgör = ingen genre.
 *
 * Registret är 8 MB (1 MB packat över nätet). Det hämtas högst en gång i
 * veckan; det som sparas lokalt är bara stammarna som spelar roll, packade
 * till rader (`packGenreIndex`), inte hela registret.
 */
import { EPG_GENRES, type EpgGenre } from './types'
import { normalizeChannelName, normalizeTvgId } from './name-match'

export const IPTV_ORG_CHANNELS_URL = 'https://iptv-org.github.io/api/channels.json'
export const GENRE_INDEX_STORAGE_KEY = 'lumio-live-tv-genre-index-v1'
const MAX_AGE_MS = 7 * 86_400_000

/** iptv-orgs kategori → vår genre; det som saknas här (general, religious, shop …) ger ingen. */
const CATEGORY_GENRE: Record<string, EpgGenre> = {
  sports: 'sport',
  news: 'news', weather: 'news', business: 'news', legislative: 'news',
  kids: 'kids', animation: 'kids', family: 'kids',
  movies: 'movie', classic: 'movie',
  series: 'series',
  documentary: 'documentary', education: 'documentary', science: 'documentary', culture: 'documentary', outdoor: 'documentary', travel: 'documentary', auto: 'documentary',
  music: 'music',
  entertainment: 'entertainment', comedy: 'entertainment', lifestyle: 'entertainment', cooking: 'entertainment',
}

export function categoriesToGenre(categories: readonly string[] | null | undefined): EpgGenre | null {
  for (const c of categories ?? []) {
    const genre = CATEGORY_GENRE[c]
    if (genre) return genre
  }
  return null
}

interface Candidate { country: string | null; genre: EpgGenre | null }
export interface GenreIndex { byId: Map<string, Candidate[]>; byName: Map<string, Candidate[]> }

/** En rad ur `channels.json` — tålig: fält kan saknas eller vara `null`. */
export interface RegistryRow { id?: unknown; name?: unknown; alt_names?: unknown; country?: unknown; categories?: unknown }

const str = (v: unknown): string => (typeof v === 'string' ? v : '')
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [])

/** "TV4Fakta.se" → ["tv4fakta", "se"]; utan landsuffix blir landet null. */
function splitId(raw: string): [string, string | null] {
  const dot = raw.lastIndexOf('.')
  const base = dot > 0 ? raw.slice(0, dot) : raw
  const suffix = dot > 0 ? raw.slice(dot + 1).toLowerCase() : ''
  return [normalizeTvgId(base), /^[a-z]{2}$/.test(suffix) ? suffix : null]
}

function push(map: Map<string, Candidate[]>, stem: string, c: Candidate) {
  if (!stem) return
  const list = map.get(stem)
  if (list) list.push(c)
  else map.set(stem, [c])
}

/** Stammar där ingen kandidat har en genre kan aldrig ge något: bort (håller det sparade litet). */
function prune(map: Map<string, Candidate[]>) {
  for (const [stem, list] of map) if (list.every((c) => c.genre === null)) map.delete(stem)
}

export function buildGenreIndex(rows: readonly RegistryRow[]): GenreIndex {
  const byId = new Map<string, Candidate[]>()
  const byName = new Map<string, Candidate[]>()
  for (const row of rows) {
    const id = str(row.id)
    if (!id) continue
    const genre = categoriesToGenre(strings(row.categories))
    const country = str(row.country).toLowerCase() || null
    const [idStem, idCountry] = splitId(id)
    push(byId, idStem, { country: idCountry ?? country, genre })
    const names = new Set([str(row.name), ...strings(row.alt_names)].map(normalizeChannelName).filter(Boolean))
    for (const stem of names) push(byName, stem, { country, genre })
  }
  prune(byId)
  prune(byName)
  return { byId, byName }
}

/** En genre om kandidaterna är eniga; annars null (ingen gissning). */
function agreed(list: readonly Candidate[]): EpgGenre | null {
  const genres = new Set(list.map((c) => c.genre))
  if (genres.size !== 1) return null
  return [...genres][0] ?? null
}

function pick(list: readonly Candidate[] | undefined, country: string | null): EpgGenre | null {
  if (!list || list.length === 0) return null
  const all = agreed(list)
  if (all) return all
  if (!country) return null
  const local = list.filter((c) => c.country === country)
  return local.length > 0 ? agreed(local) : null
}

export function matchChannelGenre(index: GenreIndex, channel: { name: string; tvgId?: string | null }): EpgGenre | null {
  let country: string | null = null
  if (channel.tvgId) {
    const [stem, idCountry] = splitId(channel.tvgId)
    country = idCountry
    const fromId = pick(index.byId.get(stem), idCountry)
    if (fromId) return fromId
  }
  return pick(index.byName.get(normalizeChannelName(channel.name)), country)
}

/* ---------- Den sparade formen ---------- */

const CODE = (g: EpgGenre | null) => (g === null ? '-' : String(EPG_GENRES.indexOf(g)))

/** Rader `i|stam|land|genre` och `n|…` — en bråkdel av registrets 8 MB. */
export function packGenreIndex(index: GenreIndex): string {
  const lines: string[] = []
  for (const [kind, map] of [['i', index.byId], ['n', index.byName]] as const) {
    for (const [stem, list] of map) for (const c of list) lines.push(`${kind}|${stem}|${c.country ?? ''}|${CODE(c.genre)}`)
  }
  return lines.join('\n')
}

export function unpackGenreIndex(text: string): GenreIndex | null {
  const byId = new Map<string, Candidate[]>()
  const byName = new Map<string, Candidate[]>()
  for (const line of text.split('\n')) {
    const [kind, stem, country, code] = line.split('|')
    if ((kind !== 'i' && kind !== 'n') || !stem || code === undefined) return null
    const genre = code === '-' ? null : EPG_GENRES[Number(code)] ?? null
    if (code !== '-' && genre === null) return null
    push(kind === 'i' ? byId : byName, stem, { country: country || null, genre })
  }
  return { byId, byName }
}

/* ---------- Hämtning ---------- */

interface Saved { at: number; packed: string }
type KeyValue = Pick<Storage, 'getItem' | 'setItem'>

function defaultStorage(): KeyValue | null {
  try {
    return typeof localStorage !== 'undefined' && typeof localStorage.getItem === 'function' ? localStorage : null
  } catch {
    return null
  }
}

function readSaved(storage: KeyValue | null): Saved | null {
  try {
    const raw = storage?.getItem(GENRE_INDEX_STORAGE_KEY)
    if (!raw) return null
    const saved = JSON.parse(raw) as Saved
    return typeof saved?.at === 'number' && typeof saved.packed === 'string' ? saved : null
  } catch {
    return null
  }
}

function writeSaved(storage: KeyValue | null, saved: Saved) {
  try {
    storage?.setItem(GENRE_INDEX_STORAGE_KEY, JSON.stringify(saved))
  } catch {
    // Fullt eller avstängt: nästa start hämtar om, inget annat går sönder.
  }
}

/**
 * Registrets genreindex: det sparade om det är yngre än en vecka, annars en
 * ny hämtning. Nätfel ger det sparade (oavsett ålder) eller null — aldrig ett
 * kast, raden döljs bara.
 */
export async function loadGenreIndex(deps: { fetchImpl?: typeof fetch; now?: () => number; storage?: KeyValue | null } = {}): Promise<GenreIndex | null> {
  const now = (deps.now ?? Date.now)()
  const storage = deps.storage === undefined ? defaultStorage() : deps.storage
  const saved = readSaved(storage)
  const fresh = saved && now - saved.at < MAX_AGE_MS ? unpackGenreIndex(saved.packed) : null
  if (fresh) return fresh
  try {
    const res = await (deps.fetchImpl ?? fetch)(IPTV_ORG_CHANNELS_URL)
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const rows = (await res.json()) as unknown
    if (!Array.isArray(rows)) throw new Error('unexpected registry shape')
    const index = buildGenreIndex(rows as RegistryRow[])
    writeSaved(storage, { at: now, packed: packGenreIndex(index) })
    return index
  } catch {
    return saved ? unpackGenreIndex(saved.packed) : null
  }
}

let shared: Promise<GenreIndex | null> | null = null
/** En hämtning per appstart, delad av alla som frågar. */
export function sharedGenreIndex(): Promise<GenreIndex | null> {
  shared ??= loadGenreIndex().then((index) => {
    if (!index) shared = null
    return index
  })
  return shared
}
