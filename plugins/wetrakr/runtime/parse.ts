/// WeTrakr-svar till pluginets egna former. Allt läses defensivt: id kan vara
/// platta (`ids.tmdb: 155` i kompakta listor och journalen) eller nästlade
/// (`ids.tmdb.id` i fulla medieobjekt), tal eller strängar.

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const int = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v) : v
  return typeof n === 'number' && Number.isInteger(n) ? n : null
}
const latest = (...stamps: Array<string | null>): string | null =>
  stamps.reduce<string | null>((best, s) => (s && (!best || Date.parse(s) > Date.parse(best)) ? s : best), null)

function idValue(v: unknown): string | null {
  const inner = obj(v) ? (v as Obj).id : v
  if (typeof inner === 'number' && Number.isFinite(inner)) return String(inner)
  return str(inner)
}

export function idsOf(raw: unknown): { tmdbId: string | null; imdbId: string | null } {
  const o = obj(raw)
  if (!o) return { tmdbId: null, imdbId: null }
  const tmdb = idValue(o.tmdb)
  const imdb = idValue(o.imdb)
  return { tmdbId: tmdb && /^\d+$/.test(tmdb) ? tmdb : null, imdbId: imdb && /^tt\d+$/.test(imdb) ? imdb : null }
}

export interface Activities {
  all: string | null
  watched: string | null
  planning: string | null
  removed: string | null
  playing: string | null
  journalVisibleUntil: string | null
}

export function parseActivities(data: unknown): Activities {
  const d = obj(data) ?? {}
  const section = (name: string) => obj(d[name]) ?? {}
  const pick = (field: string, ...names: string[]) => latest(...names.map((n) => str(section(n)[field])))
  return {
    all: str(d.all),
    watched: pick('last_tracking_watched_at', 'movies', 'shows', 'episodes'),
    // Bevakningslistan = filmernas Planerad + seriernas följlägen (Planerad,
    // Tittar på, Väntar, Pausad) och Avbruten, som tar bort en följd serie.
    planning: latest(
      pick('last_tracking_planning_at', 'movies', 'shows'),
      ...['last_tracking_watching_at', 'last_tracking_waiting_at', 'last_tracking_hold_at', 'last_tracking_paused_at', 'last_tracking_dropped_at'].map((f) => pick(f, 'shows')),
    ),
    removed: pick('last_tracking_removed_at', 'movies', 'shows', 'episodes'),
    playing: pick('last_playback_at', 'movies', 'episodes'),
    journalVisibleUntil: str(d.journal_visible_until),
  }
}

export interface JournalEntry {
  entryId: string
  category: string
  status: 'added' | 'updated' | 'removed'
  type: 'movie' | 'show' | 'season' | 'episode'
  tmdbId: string | null
  imdbId: string | null
  /** Avsnitt och säsonger: seriens WeTrakr-id (`media_id`). Journalen ger inte seriens TMDb-id. */
  showWtId: number | null
  season: number | null
  episode: number | null
  watchedAt: string | null
  /** Filmer och serier: titeln, så att en ny post i bevakningslistan inte blir namnlös. */
  title: string
  at: string
}

const MEDIA_TYPES = new Set(['movie', 'show', 'season', 'episode'])
const STATUSES = new Set(['added', 'updated', 'removed'])

export function parseJournal(data: unknown): { entries: JournalEntry[]; visibleUntil: string | null; expired: boolean } {
  const d = obj(data) ?? {}
  if (d.error === 'JOURNAL_EXPIRED') return { entries: [], visibleUntil: null, expired: true }
  const entries: JournalEntry[] = []
  for (const raw of arr(d.journal)) {
    const e = obj(raw)
    const entryId = str(e?.entry_id)
    const type = str(e?.type)
    const status = str(e?.status)
    const at = str(e?.action_at)
    if (!e || !entryId || !type || !MEDIA_TYPES.has(type) || !status || !STATUSES.has(status) || !at) continue
    const ids = idsOf(e.ids)
    const isEpisode = type === 'episode'
    entries.push({
      entryId,
      category: str(e.category) ?? '',
      status: status as JournalEntry['status'],
      type: type as JournalEntry['type'],
      tmdbId: ids.tmdbId,
      imdbId: ids.imdbId,
      showWtId: type === 'episode' || type === 'season' ? int(e.media_id) : null,
      season: isEpisode ? int(e.season_number) : type === 'season' ? int(e.number) : null,
      episode: isEpisode ? int(e.number) : null,
      watchedAt: e.watched_at_unknown === true ? null : str(e.watched_at),
      title: str(e.title) ?? '',
      at,
    })
  }
  return { entries, visibleUntil: str(d.visible_until), expired: false }
}

export interface HistoryRow {
  kind: 'movie' | 'episode'
  /** Filmens TMDb-id, eller för avsnitt SERIENS (ur `show_ids`). */
  tmdbId: string | null
  imdbId: string | null
  showWtId: number | null
  season: number | null
  episode: number | null
  watchedAt: string | null
}

/** En sida ur `/sync/tracking/watched/history/{movies|episodes}?compact=true`. */
export function parseHistoryPage(data: unknown): HistoryRow[] {
  const out: HistoryRow[] = []
  for (const raw of arr(data)) {
    const r = obj(raw)
    if (!r) continue
    const watchedAt = r.watched_at_unknown === true ? null : str(r.watched_at)
    if (r.type === 'movie') {
      const ids = idsOf(r.ids)
      out.push({ kind: 'movie', ...ids, showWtId: null, season: null, episode: null, watchedAt })
    } else if (r.type === 'episode') {
      const ids = idsOf(r.show_ids)
      out.push({ kind: 'episode', ...ids, showWtId: int(r.show_id), season: int(r.season_number), episode: int(r.number), watchedAt })
    }
  }
  return out
}

export interface PlanningRow { kind: 'movie' | 'show'; wtId: number | null; tmdbId: string | null; imdbId: string | null; title: string; /** Listan raden lästes ur (planning, watching …). */ status?: string }

/** En sida ur `/sync/tracking/planning/{movies|shows}?compact=true`. */
export function parsePlanningPage(data: unknown): PlanningRow[] {
  const out: PlanningRow[] = []
  for (const raw of arr(data)) {
    const r = obj(raw)
    if (!r || (r.type !== 'movie' && r.type !== 'show')) continue
    out.push({ kind: r.type, wtId: int(r.id), ...idsOf(r.ids), title: str(r.title) ?? '' })
  }
  return out
}

/// `/sync/tracking/playing/{movies|episodes}` i Trakts playback-form, så att
/// tracker-kitets `pullPlayback` (och värdens import) kan ta dem som de är.
export function toPlaybackRows(movies: unknown, episodes: unknown): Obj[] {
  const out: Obj[] = []
  for (const raw of arr(movies)) {
    const r = obj(raw)
    const playback = obj(r?.playback)
    const progress = typeof playback?.progress_percent === 'number' ? playback.progress_percent : null
    const media = obj(r?.media) ?? r
    const { tmdbId } = idsOf(media?.ids)
    if (!r || progress == null || !tmdbId) continue
    out.push({ id: int(r.id), type: 'movie', progress, paused_at: str(playback?.tracked_at), movie: { title: str(media?.title), runtime: int(media?.runtime), ids: { tmdb: Number(tmdbId) } } })
  }
  for (const raw of arr(episodes)) {
    const r = obj(raw)
    const playback = obj(r?.playback)
    const progress = typeof playback?.progress_percent === 'number' ? playback.progress_percent : null
    const episode = obj(r?.episode) ?? r
    const show = obj(r?.show) ?? obj(episode?.show) ?? obj(r?.media)
    const { tmdbId } = idsOf(show?.ids)
    const season = int(episode?.season_number) ?? int(episode?.season)
    const number = int(episode?.number)
    if (!r || progress == null || !tmdbId || season == null || number == null) continue
    out.push({ id: int(r.id), type: 'episode', progress, paused_at: str(playback?.tracked_at), show: { title: str(show?.title), ids: { tmdb: Number(tmdbId) } }, episode: { season, number } })
  }
  return out
}

export function parseAccount(data: unknown): { username: string | null; accountKey: string | null; plan: string | null } {
  const d = obj(data)
  const id = d ? int(d.id) : null
  // Planen (free, vip, patron) styr vilka listgrupper som visas: följda listor är VIP.
  const plan = str(d?.plan) ?? str(d?.tier) ?? null
  return { username: str(obj(d?.info)?.username) ?? null, accountKey: id != null ? String(id) : null, plan }
}
