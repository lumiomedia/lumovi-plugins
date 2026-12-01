import type { WetrakrApi } from './api'
import type { ApiResult } from './types'
import { idsOf } from './parse'
import { pick, S, type Text } from './strings'

/// WeTrakrs listor som Lumovi-hemrader (`plugin_list:wetrakr`).
///
/// Allt kräver anslutning (spec steg 2): utan token har väljaren bara
/// "Anslut WeTrakr" och raderna är tomma — annars hade varje Lumovi-användare
/// läst katalogen mot appens gemensamma nyckel. Svaren cachas per profil
/// (pluginets lagring är profilscopad) under `wetrakr_list_`, som
/// frånkopplingen raderar.

export const LIST_CACHE_PREFIX = 'wetrakr_list_'
const itemsKey = (id: string) => `${LIST_CACHE_PREFIX}items_${id}`
const META_KEY = `${LIST_CACHE_PREFIX}meta`
const CATALOG_KEY = `${LIST_CACHE_PREFIX}catalog`

const MINUTE = 60_000
const OWN_TTL = 15 * MINUTE
const CATALOG_TTL = 6 * 60 * MINUTE
const LIMIT = 100
const META_MAX = 200
/** Väljaren väntar högst så här länge på kontots listor; sedan visas resten ändå. */
const CATALOG_WAIT_MS = 5_000
const UPCOMING_DAYS = 30
const UPCOMING_PER_DAY = 4
const BADGE_MAX = 14
const POSTER_BASE = 'https://image.tmdb.org/t/p/w342'
/** Svar som inte blir bättre av ett nytt försök snart: cachas som tom rad. */
const PERMANENT = new Set([403, 404, 420, 426])

export interface ListItem {
  mediaType: 'movie' | 'tv'
  tmdbId: string
  imdbId: string | null
  title: string
  posterUrl: string | null
  badge?: string | null
  episode?: { season: number; number: number } | null
}

export interface ListInfo {
  id: string
  name: string
  description: string | null
  itemCount: number | null
  owner: string | null
  dynamic: boolean
  group?: { id: string; label: Text }
}

type Status = 'planning' | 'watching' | 'waiting' | 'hold' | 'watched'
type Target = 'movies' | 'shows'
type DiscoverKind = 'trending' | 'popular' | 'toprated' | 'watched' | 'planning' | 'last' | 'recommended'
type DiscoverType = 'movie' | 'show'

const STATUS_LISTS: Array<[Status, Target, Text]> = [
  ['planning', 'movies', S.listStatusPlanningMovies],
  ['planning', 'shows', S.listStatusPlanningShows],
  ['watching', 'shows', S.listStatusWatchingShows],
  ['waiting', 'shows', S.listStatusWaitingShows],
  ['hold', 'shows', S.listStatusHoldShows],
  ['watched', 'movies', S.listStatusWatchedMovies],
  ['watched', 'shows', S.listStatusWatchedShows],
]
/** Lägesraderna med id och namn (profilmodulens "Efter läge"-chips). */
export const STATUS_LIST_IDS = STATUS_LISTS.map(([status, target, name]) => ({ listId: `status:${status}:${target}`, status, target, name }))
const DISCOVER: Record<DiscoverKind, Record<DiscoverType, Text>> = {
  trending: { movie: S.listTrendingMovies, show: S.listTrendingShows },
  popular: { movie: S.listPopularMovies, show: S.listPopularShows },
  toprated: { movie: S.listTopratedMovies, show: S.listTopratedShows },
  watched: { movie: S.listWatchedMovies, show: S.listWatchedShows },
  planning: { movie: S.listPlanningMovies, show: S.listPlanningShows },
  last: { movie: S.listLastMovies, show: S.listLastShows },
  recommended: { movie: S.listRecommendedMovies, show: S.listRecommendedShows },
}
const GROUPS = {
  mine: { id: 'mine', label: S.listGroupMine },
  status: { id: 'status', label: S.listGroupStatus },
  next: { id: 'next', label: S.listGroupNext },
  discover: { id: 'discover', label: S.listGroupDiscover },
  upcoming: { id: 'upcoming', label: S.listGroupUpcoming },
  popular: { id: 'popular-lists', label: S.listGroupPopularLists },
  connect: { id: 'connect', label: S.pluginName },
  friends: { id: 'friends', label: S.listGroupFriends },
  library: { id: 'library', label: S.listGroupLibrary },
} as const
const PERSONAL: Record<'favorites' | 'ratings' | 'library', Record<Target, Text>> = {
  favorites: { movies: S.listFavoritesMovies, shows: S.listFavoritesShows },
  ratings: { movies: S.listRatingsMovies, shows: S.listRatingsShows },
  library: { movies: S.listLibraryMovies, shows: S.listLibraryShows },
}
type Personal = keyof typeof PERSONAL

const LOCALE: Record<string, string> = { sv: 'sv-SE', en: 'en-GB', de: 'de-DE', fr: 'fr-FR', es: 'es-ES' }
const localeOf = (lang: string) => LOCALE[lang.slice(0, 2)] ?? 'en-GB'

type Parsed =
  | { kind: 'status'; status: Status; target: Target; name: Text }
  | { kind: 'next' }
  | { kind: 'upcoming' }
  | { kind: 'discover'; which: DiscoverKind; type: DiscoverType }
  | { kind: 'mine'; listId: string }
  | { kind: 'list'; listId: string }
  | { kind: 'connect' }
  | { kind: 'friends' }
  | { kind: 'personal'; which: Personal; target: Target }

export function parseListId(id: string): Parsed | null {
  if (id === 'next') return { kind: 'next' }
  if (id === 'upcoming') return { kind: 'upcoming' }
  if (id === 'connect') return { kind: 'connect' }
  if (id === 'friends-feed') return { kind: 'friends' }
  const [kind, a, b] = id.split(':')
  if (kind === 'status') {
    const hit = STATUS_LISTS.find(([s, t]) => s === a && t === b)
    return hit ? { kind: 'status', status: hit[0], target: hit[1], name: hit[2] } : null
  }
  if ((kind === 'favorites' || kind === 'ratings' || kind === 'library') && (a === 'movies' || a === 'shows') && b === undefined) return { kind: 'personal', which: kind, target: a }
  if (kind === 'discover' && a && a in DISCOVER && (b === 'movie' || b === 'show')) return { kind: 'discover', which: a as DiscoverKind, type: b }
  if ((kind === 'mine' || kind === 'list') && a && /^\d+$/.test(a) && b === undefined) return { kind, listId: a }
  return null
}

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null)

const clip = (text: string) => text.slice(0, BADGE_MAX)

/** Ett medieobjekt (direkt eller inslaget i `media`/`movie`/`show`) → kort, eller null. */
function toItem(raw: unknown): { item: ListItem; source: Obj } | null {
  const r = obj(raw)
  if (!r) return null
  const m = obj(r.media) ?? obj(r.movie) ?? obj(r.show) ?? r
  const type = str(m.type) ?? str(r.type)
  if (type !== 'movie' && type !== 'show') return null
  const { tmdbId, imdbId } = idsOf(m.ids)
  const title = str(m.title) ?? str(m.name)
  if (!tmdbId || !title) return null
  const poster = str(m.poster_path)
  return {
    item: { mediaType: type === 'movie' ? 'movie' : 'tv', tmdbId, imdbId, title, posterUrl: poster ? `${POSTER_BASE}${poster}` : null, badge: null },
    source: { ...m, ...r },
  }
}

function ratingBadge(rating: unknown, lang: string): string | null {
  if (typeof rating !== 'number' || !Number.isFinite(rating)) return null
  return clip(`★ ${rating.toLocaleString(localeOf(lang), { minimumFractionDigits: 1, maximumFractionDigits: 1 })}`)
}

/** Ett eget betyg: heltal som de sattes ("★ 9"), annars en decimal. */
function scoreText(rating: number, lang: string): string {
  return Number.isInteger(rating) ? String(rating) : rating.toLocaleString(localeOf(lang), { maximumFractionDigits: 1 })
}

/** Vänners flöde: nyaste händelsen per titel, märkt med vännen ("★ 9 @anna"). */
function mapFriendsFeed(data: unknown, lang: string): ListItem[] {
  const out: ListItem[] = []
  const seen = new Set<string>()
  for (const raw of arr(obj(data)?.items)) {
    const e = obj(raw)
    const target = str(e?.target)
    if (!e || (target !== 'movie' && target !== 'show')) continue
    const { tmdbId, imdbId } = idsOf(e.ids)
    const title = str(e.title)
    if (!tmdbId || !title) continue
    const key = `${target}:${tmdbId}`
    if (seen.has(key)) continue
    seen.add(key)
    const info = obj(obj(e.user)?.info)
    const who = str(info?.username) ?? str(info?.display_name)
    const rating = typeof e.rating === 'number' && e.type === 'rating' ? `★ ${scoreText(e.rating, lang)} ` : ''
    const poster = str(e.poster_path)
    out.push({
      mediaType: target === 'movie' ? 'movie' : 'tv', tmdbId, imdbId, title,
      posterUrl: poster ? `${POSTER_BASE}${poster}` : null,
      badge: who ? clip(`${rating}@${who}`) : (rating ? clip(rating.trim()) : null),
    })
    if (out.length >= LIMIT) break
  }
  return out
}

function mapMyRatings(data: unknown, lang: string): ListItem[] {
  const out: ListItem[] = []
  for (const raw of arr(data)) {
    const hit = toItem(raw)
    if (!hit) continue
    const r = obj(obj(obj(hit.source.interactions)?.user)?.rating)?.rating ?? hit.source.rating
    if (typeof r === 'number' && Number.isFinite(r)) hit.item.badge = clip(`★ ${scoreText(r, lang)}`)
    out.push(hit.item)
    if (out.length >= LIMIT) break
  }
  return out
}

/** "lör 12 dec" — lokala datum, utan punkter och kommatecken. */
export function dateBadge(ymd: string, lang: string): string {
  const [y, mo, d] = ymd.split('-').map(Number)
  const text = new Intl.DateTimeFormat(localeOf(lang), { weekday: 'short', day: 'numeric', month: 'short' }).format(new Date(y!, mo! - 1, d!))
  return clip(text.replace(/[.,]/g, '').replace(/\s+/g, ' ').trim())
}

const ymdLocal = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`

function mapMedia(data: unknown, lang: string, opts: { rating?: boolean } = {}): ListItem[] {
  const out: ListItem[] = []
  for (const raw of arr(data)) {
    const hit = toItem(raw)
    if (!hit) continue
    if (opts.rating) hit.item.badge = ratingBadge(hit.source.rating, lang)
    out.push(hit.item)
    if (out.length >= LIMIT) break
  }
  return out
}

function mapNext(data: unknown): ListItem[] {
  const out: ListItem[] = []
  for (const raw of arr(data)) {
    const hit = toItem(raw)
    const next = obj(hit?.source.next_watching_episode)
    const season = int(next?.season_number)
    const number = int(next?.number)
    if (!hit || hit.item.mediaType !== 'tv' || season == null || number == null) continue
    out.push({ ...hit.item, badge: clip(`S${season} E${number}`), episode: { season, number } })
  }
  return out
}

function mapUpcoming(data: unknown, lang: string): ListItem[] {
  const days = obj(obj(data)?.days)
  if (!days) return []
  const out: ListItem[] = []
  for (const day of Object.keys(days).filter((k) => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort()) {
    let taken = 0
    for (const raw of arr(days[day])) {
      if (taken >= UPCOMING_PER_DAY || out.length >= LIMIT) break
      const hit = toItem({ type: 'movie', ...obj(raw) })
      if (!hit || !hit.item.posterUrl) continue
      out.push({ ...hit.item, badge: dateBadge(day, lang) })
      taken += 1
    }
  }
  return out
}

type Meta = { name: string; owner: string | null; itemCount: number | null; group: 'mine' | 'popular' }
type Catalog = { fetchedAt: number; own: ListRow[]; liked: ListRow[]; followed: ListRow[]; trending: ListRow[] }
type ListRow = { id: string; name: string; owner: string | null; itemCount: number | null; locked: boolean }

export interface CatalogEntry { listId: string; name: string; itemCount: number | null; owner: string | null }
export interface CatalogGroups { own: CatalogEntry[]; liked: CatalogEntry[]; followed: CatalogEntry[] }

function parseLists(data: unknown): ListRow[] {
  const out: ListRow[] = []
  for (const raw of arr(data)) {
    const r = obj(raw)
    const id = int(r?.id)
    const name = str(r?.name)
    if (!r || id == null || !name) continue
    const owner = str(r.owner_username) ?? str(obj(obj(r.owner)?.info)?.username)
    out.push({ id: String(id), name, owner, itemCount: int(r.items_count) ?? int(r.total_items), locked: r.locked === true })
  }
  return out
}

const isVip = (plan: string | null) => plan != null && plan !== 'free'

export function createListSource(deps: {
  api: Pick<WetrakrApi, 'call' | 'pausedUntil'>
  hasAuth(): boolean
  /** Kontots plan ur `/account/settings` (`free`, `vip`, `patron`), null innan den lästs. */
  plan(): string | null
  /** Lumovis region för innehåll (`getContentRegion`). */
  region(): Promise<string>
  /** Aktiv profil — ett svar som kommer efter ett profilbyte skrivs inte. */
  scope(): string | null
  /** Listcachens generation — ökar vid frånkoppling; ett svar från före den skrivs inte. */
  generation?(): number
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
  now(): number
  lang(): string
  log(message: string): void
}) {
  const inflight = new Map<string, Promise<ListItem[] | null>>()
  const gen = () => deps.generation?.() ?? 0
  /** Rader vars senaste läsning föll tillfälligt — underrubriken säger det. */
  const failedIds = new Set<string>()
  /** Rader lästa i den här sessionen — de som forgetLists kan behöva glömma. */
  const loadedIds = new Set<string>()
  /** Ökar per rad vid forgetLists: ett svar som startade före skrivs inte tillbaka. */
  const forgotten = new Map<string, number>()
  let catalogJob: Promise<Catalog | null> | null = null

  const attribution = (owner: string | null) => (owner ? `${pick(S.pluginName, deps.lang())} · ${owner}` : pick(S.pluginName, deps.lang()))

  function readMeta(): Record<string, Meta> {
    return deps.readJson<Record<string, Meta>>(META_KEY) ?? {}
  }
  function saveMeta(entries: Array<[string, Meta]>) {
    if (entries.length === 0) return
    const merged = Object.entries({ ...readMeta(), ...Object.fromEntries(entries) })
    // Taket: de senast sedda listorna står sist i objektet och behålls.
    deps.writeJson(META_KEY, Object.fromEntries(merged.slice(-META_MAX)))
  }

  function describe(id: string): ListInfo | null {
    const parsed = parseListId(id)
    if (!parsed) return null
    const l = deps.lang()
    const base = { id, description: attribution(null), itemCount: null, owner: null, dynamic: true }
    switch (parsed.kind) {
      case 'connect':
        return { ...base, name: pick(S.connect, l), description: pick(S.listConnectHint, l), group: GROUPS.connect }
      case 'status':
        return { ...base, name: pick(parsed.name, l), group: GROUPS.status }
      case 'next':
        return { ...base, name: pick(S.listNext, l), group: GROUPS.next }
      case 'upcoming':
        return { ...base, name: pick(S.listUpcoming, l), group: GROUPS.upcoming }
      case 'discover':
        return { ...base, name: pick(DISCOVER[parsed.which][parsed.type], l), group: GROUPS.discover }
      case 'friends':
        return { ...base, name: pick(S.listFriendsFeed, l), group: GROUPS.friends }
      case 'personal':
        return { ...base, name: pick(PERSONAL[parsed.which][parsed.target], l), group: parsed.which === 'library' ? GROUPS.library : GROUPS.mine }
      case 'mine':
      case 'list': {
        const meta = readMeta()[id]
        // Namnet finns inte här (annan enhet, efter frånkoppling): raden får
        // ett allmänt namn tills väljaren läst listorna igen.
        if (!meta) return { ...base, name: pick(S.listUnknown, l), dynamic: false, group: parsed.kind === 'mine' ? GROUPS.mine : GROUPS.popular }
        return { ...base, name: meta.name, description: attribution(meta.owner), owner: meta.owner, itemCount: meta.itemCount, dynamic: false, group: meta.group === 'mine' ? GROUPS.mine : GROUPS.popular }
      }
    }
  }

  async function loadCatalog(): Promise<Catalog | null> {
    const cached = deps.readJson<Catalog>(CATALOG_KEY)
    if (cached && deps.now() - cached.fetchedAt < OWN_TTL) return cached
    catalogJob ??= (async () => {
      const scope = deps.scope()
      const startGen = gen()
      const vip = isVip(deps.plan())
      const get = (path: string, query?: Record<string, string | number>) => deps.api.call<unknown>('GET', path, query ? { query } : {})
      const [own, liked, followed, trending] = await Promise.all([
        get('/sync/lists'),
        get('/sync/lists/liked'),
        vip ? get('/sync/lists/followed') : Promise.resolve(null),
        get('/lists/trending', { limit: 20 }),
      ])
      if (deps.scope() !== scope || gen() !== startGen) return null
      const part = (result: ApiResult<unknown> | null, previous: ListRow[] | undefined) => {
        if (!result) return []
        if (result.ok) return parseLists(result.data)
        deps.log(`listor: ${result.error}`)
        return previous ?? []
      }
      const next: Catalog = {
        fetchedAt: deps.now(),
        own: part(own, cached?.own),
        liked: part(liked, cached?.liked),
        followed: part(followed, cached?.followed),
        trending: part(trending, cached?.trending),
      }
      deps.writeJson(CATALOG_KEY, next)
      return next
    })().finally(() => { catalogJob = null })
    return catalogJob
  }

  async function fetchItems(parsed: Parsed): Promise<ApiResult<unknown> & { map?: (data: unknown) => ListItem[]; region?: string }> {
    const l = deps.lang()
    const get = (path: string, query: Record<string, string | number | boolean>) => deps.api.call<unknown>('GET', path, { query })
    switch (parsed.kind) {
      case 'status':
        return { ...(await get(`/sync/tracking/${parsed.status}/${parsed.target}`, { limit: LIMIT, sort_by: parsed.status === 'watched' ? 'my_last_watched' : 'added' })), map: (d) => mapMedia(d, l) }
      case 'next':
        return { ...(await get('/sync/tracking/watching/shows', { extended: 'episode_level_1', limit: LIMIT, sort_by: 'my_last_watched' })), map: mapNext }
      case 'discover':
        return { ...(await get(`/discover/${parsed.which}`, { filter_type: parsed.type, limit: LIMIT })), map: (d) => mapMedia(d, l, { rating: parsed.which === 'toprated' }) }
      case 'upcoming': {
        const today = new Date(deps.now())
        const end = new Date(today.getFullYear(), today.getMonth(), today.getDate() + UPCOMING_DAYS)
        const region = await deps.region()
        return { ...(await get('/calendar/movies', { start: ymdLocal(today), end: ymdLocal(end), mode: 'discover', release_type: '4', region })), map: (d) => mapUpcoming(d, l), region }
      }
      case 'mine':
        return { ...(await get(`/sync/lists/${parsed.listId}/items`, { limit: LIMIT })), map: (d) => mapMedia(d, l) }
      case 'list':
        return { ...(await get(`/lists/${parsed.listId}/items/all`, { limit: LIMIT })), map: (d) => mapMedia(d, l) }
      case 'friends':
        return { ...(await get('/account/friends/feed', { types_in: 'watched,watching,rating,favorite', limit: 60 })), map: (d) => mapFriendsFeed(d, l) }
      case 'personal': {
        const path = parsed.which === 'library' ? `/sync/library/${parsed.target}` : `/sync/${parsed.which}/${parsed.target}`
        return { ...(await get(path, { limit: LIMIT })), map: (d) => (parsed.which === 'ratings' ? mapMyRatings(d, l) : mapMedia(d, l)) }
      }
      case 'connect':
        return { ok: true, status: 200, data: [], pagination: null, map: () => [] }
    }
  }

  const ttlOf = (parsed: Parsed) => (parsed.kind === 'discover' || parsed.kind === 'upcoming' ? CATALOG_TTL : OWN_TTL)

  function refresh(id: string, parsed: Parsed): Promise<ListItem[] | null> {
    const scope = deps.scope()
    const key = `${scope ?? ''}|${id}`
    const running = inflight.get(key)
    if (running) return running
    const startGen = gen()
    const startForgotten = forgotten.get(id) ?? 0
    const job = (async () => {
      const result = await fetchItems(parsed)
      // Profilbyte, frånkoppling eller en skrivning i panelen under anropet: svaret är inaktuellt.
      if (deps.scope() !== scope || gen() !== startGen || (forgotten.get(id) ?? 0) !== startForgotten) return null
      const region = result.region ? { region: result.region } : {}
      if (result.ok) {
        const items = result.map ? result.map(result.data) : []
        deps.writeJson(itemsKey(id), { fetchedAt: deps.now(), items, ...region })
        failedIds.delete(id)
        return items
      }
      deps.log(`lista ${id}: ${result.error}`)
      if (PERMANENT.has(result.status)) {
        deps.writeJson(itemsKey(id), { fetchedAt: deps.now(), items: [], ...region })
        failedIds.delete(id)
        return []
      }
      failedIds.add(id)
      return null
    })().catch((error: unknown) => {
      deps.log(`lista ${id}: ${error instanceof Error ? error.message : String(error)}`)
      return null
    }).finally(() => { inflight.delete(key) })
    inflight.set(key, job)
    return job
  }

  return {
    async listLists(): Promise<ListInfo[]> {
      if (!deps.hasAuth()) return [describe('connect')!]
      const fixed = [
        ...STATUS_LISTS.map(([s, t]) => `status:${s}:${t}`),
        'next',
        ...(Object.keys(DISCOVER) as DiscoverKind[]).flatMap((k) => [`discover:${k}:movie`, `discover:${k}:show`]),
        'upcoming',
      ]
      let waitTimer: ReturnType<typeof setTimeout> | undefined
      const catalog = await Promise.race([
        loadCatalog().catch(() => null),
        new Promise<Catalog | null>((resolve) => { waitTimer = setTimeout(() => resolve(deps.readJson<Catalog>(CATALOG_KEY)), CATALOG_WAIT_MS) }),
      ])
      clearTimeout(waitTimer)
      const vip = isVip(deps.plan())
      const meta: Array<[string, Meta]> = []
      const add = (prefix: 'mine' | 'list', rows: ListRow[] | undefined, group: Meta['group']) => {
        for (const row of rows ?? []) {
          if (row.locked) continue
          meta.push([`${prefix}:${row.id}`, { name: row.name, owner: row.owner, itemCount: row.itemCount, group }])
        }
      }
      add('mine', catalog?.own, 'mine')
      add('list', catalog?.liked, 'mine')
      if (vip) add('list', catalog?.followed, 'mine')
      add('list', catalog?.trending, 'popular')
      // En lista som både gillats och trendar hamnar under Mina listor.
      const seen = new Set<string>()
      const unique = meta.filter(([id]) => (seen.has(id) ? false : (seen.add(id), true)))
      saveMeta(unique)
      const mine = unique.filter(([, m]) => m.group === 'mine').map(([id]) => id)
      const popular = unique.filter(([, m]) => m.group === 'popular').map(([id]) => id)
      const personal = ['favorites:movies', 'favorites:shows', 'ratings:movies', 'ratings:shows']
      const social = ['friends-feed', 'library:movies', 'library:shows']
      return [...fixed.slice(0, STATUS_LISTS.length + 1), ...mine, ...personal, ...social, ...fixed.slice(STATUS_LISTS.length + 1), ...popular]
        .map((id) => describe(id))
        .filter((info): info is ListInfo => info != null)
    },

    /** Ur cache; för gammal cache visas och hämtas om i bakgrunden. Okänt id eller ingen anslutning: tom rad. */
    async loadList(id: string): Promise<ListItem[]> {
      if (!deps.hasAuth()) return []
      const parsed = parseListId(id)
      if (!parsed || parsed.kind === 'connect') return []
      loadedIds.add(id)
      let cached = deps.readJson<{ fetchedAt: number; items: ListItem[]; region?: string }>(itemsKey(id))
      // Kommande följer appens region: en cache från ett annat land gäller inte.
      if (cached && parsed.kind === 'upcoming' && cached.region !== (await deps.region())) cached = null
      if (cached) {
        if (deps.now() - cached.fetchedAt >= ttlOf(parsed)) void refresh(id, parsed)
        return cached.items
      }
      return (await refresh(id, parsed)) ?? []
    },

    async resolveListRef(input: string): Promise<ListInfo | null> {
      if (!deps.hasAuth()) return null
      const match = /(?:^|\/\/|\b)(?:www\.)?wetrakr\.com\/(?:[^/?#]+\/)?lists\/(\d+)/i.exec(input.trim())
      if (!match) return null
      const listId = match[1]!
      const result = await deps.api.call<unknown>('GET', `/lists/${listId}`)
      if (!result.ok) { deps.log(`länk ${listId}: ${result.error}`); return null }
      const [row] = parseLists([result.data])
      if (!row || row.locked) return null
      const id = `list:${listId}`
      const known = readMeta()[id]
      saveMeta([[id, { name: row.name, owner: row.owner, itemCount: row.itemCount, group: known?.group ?? 'popular' }]])
      return describe(id)
    },

    /** Panelen skrev något (betyg, favorit, lista): raderna med de här prefixen läses om nästa gång. */
    forgetLists(prefixes: string[]): void {
      const ids = new Set<string>([...loadedIds, ...Object.keys(readMeta()), 'favorites:movies', 'favorites:shows', 'ratings:movies', 'ratings:shows'])
      for (const id of ids) {
        if (!prefixes.some((prefix) => id.startsWith(prefix))) continue
        forgotten.set(id, (forgotten.get(id) ?? 0) + 1)
        deps.writeJson(itemsKey(id), null)
        for (const key of [...inflight.keys()]) if (key.endsWith(`|${id}`)) inflight.delete(key)
      }
    },

    /**
     * Profilmodulens listor: egna, gillade och följda var för sig, med radernas
     * id (`mine:` / `list:`). Namnen sparas, så en lista som läggs som hemrad
     * härifrån har sitt namn direkt. Ej ansluten eller ingen katalog: null.
     */
    async catalogGroups(): Promise<CatalogGroups | null> {
      if (!deps.hasAuth()) return null
      const catalog = await loadCatalog().catch(() => null) ?? deps.readJson<Catalog>(CATALOG_KEY)
      if (!catalog) return null
      const vip = isVip(deps.plan())
      const meta: Array<[string, Meta]> = []
      const rows = (prefix: 'mine' | 'list', list: ListRow[] | undefined): CatalogEntry[] =>
        (list ?? []).filter((row) => !row.locked).map((row) => {
          const listId = `${prefix}:${row.id}`
          meta.push([listId, { name: row.name, owner: row.owner, itemCount: row.itemCount, group: 'mine' }])
          return { listId, name: row.name, itemCount: row.itemCount, owner: row.owner }
        })
      const groups = { own: rows('mine', catalog.own), liked: rows('list', catalog.liked), followed: vip ? rows('list', catalog.followed) : [] }
      saveMeta(meta)
      return groups
    },

    /** Radens senaste läsning föll (profilmodulen visar då inte en tom sektion som tom). */
    isFailed(id: string): boolean {
      return failedIds.has(id)
    },

    describeList(id: string): ListInfo | null {
      const info = describe(id)
      if (!info) return null
      if (!deps.hasAuth()) return { ...info, description: pick(S.listConnectHint, deps.lang()) }
      if (failedIds.has(id)) return { ...info, description: `${info.description ?? pick(S.pluginName, deps.lang())} · ${pick(S.listReadFailed, deps.lang())}` }
      return info
    },
  }
}
