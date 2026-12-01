import type { WetrakrApi } from './api'
import type { ApiResult } from './types'

/// En titels WeTrakr-läge för detaljsidans panel, och panelens skrivningar.
/// Läser ingenting förrän panelen öppnas. Skrivningar tar TMDb-id direkt;
/// läsningar kräver WeTrakrs eget id (uppslaget cachas).

export type Kind = 'movie' | 'show'
export interface ListPick { id: number; name: string; included: boolean }
export interface CollectionState { status: string | null; watched: number; released: number }
export interface TitleState {
  wtId: number
  community: { rating: number; votes: number } | null
  mine: { rating: number | null; favorite: boolean }
  collectionId: number | null
  collection: CollectionState | null
  lists: ListPick[]
}
export interface CommentPart { text: string; spoiler: boolean }
export interface Comment {
  id: number
  author: string
  text: string
  /** Texten i delar: inbäddade `[spoiler]…[/spoiler]` döljs var för sig tills man trycker. */
  parts: CommentPart[]
  /** Hela kommentaren är markerad som spoiler. */
  spoiler: boolean
  /** Varifrån kommentaren kommer (wetrakr, tvtime, trakt, letterboxd …) — krediteras på varje kommentar. */
  source: string
  /** Kommentaren på wetrakr.com (WeTrakrs villkor). */
  url: string
  at: string | null
}
export type TitleResult = { ok: true; state: TitleState } | { ok: false; reason: 'missing' | 'paused' | 'error' | 'auth' | 'stale' }
export type WriteResult = { ok: true } | { ok: false; error: string }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null)

const plural = (kind: Kind) => (kind === 'movie' ? 'movies' : 'shows')
/** VIP-taket är 1 000 anteckningar = 50 sidor; sökningen slutar vid första träff. */
const NOTE_PAGES = 50
const ID_CACHE_MAX = 500
const NOTE_CACHE_MAX = 200

/** WeTrakrs tillåtna HTML i kommentarer → text (radbrytningar behålls, resten tas bort). */
function plainText(html: string): string {
  return html
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/p>\s*<p[^>]*>/gi, '\n\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&')
}

/** `Loved it. [spoiler]Bruce dies[/spoiler]` → vanlig text och spoilerdelar. */
export function commentParts(raw: string): CommentPart[] {
  const parts: CommentPart[] = []
  const re = /\[spoiler\]([\s\S]*?)\[\/spoiler\]/gi
  let last = 0
  let m: RegExpExecArray | null
  while ((m = re.exec(raw))) {
    if (m.index > last) parts.push({ text: plainText(raw.slice(last, m.index)), spoiler: false })
    parts.push({ text: plainText(m[1] ?? ''), spoiler: true })
    last = m.index + m[0].length
  }
  if (last < raw.length) parts.push({ text: plainText(raw.slice(last)), spoiler: false })
  return parts.filter((part) => part.text !== '')
}

/** Ett tak för minnescacharna: äldsta posten först ut. */
function capped<K, V>(map: Map<K, V>, max: number): void {
  while (map.size > max) map.delete(map.keys().next().value as K)
}
const NOTE_PAGE_SIZE = 20

/** Fanns titeln i `errored`/`notFound`? Då sparades den inte, fast svaret var 200. */
function rejected(data: unknown): boolean {
  const d = obj(data)
  for (const key of ['errored', 'notFound']) {
    const block = obj(d?.[key])
    if (block && Object.values(block).some((v) => Array.isArray(v) && v.length > 0)) return true
  }
  return false
}

function collectionOf(data: unknown): CollectionState | null {
  const d = obj(data)
  if (!d) return null
  return { status: str(d.status), watched: int(d.watched_movies) ?? 0, released: int(d.released_movies) ?? 0 }
}

export function createTitleApi(deps: {
  api: Pick<WetrakrApi, 'call' | 'pausedUntil'>
  hasAuth(): boolean
  scope(): string | null
  /** En ny Idempotency-Key — en per användarhandling. */
  newKey(): string
}) {
  const ids = new Map<string, number | null>()
  const notes = new Map<string, { text: string; spoiler: boolean } | null>()
  let commentsDisabled = false
  /** Anteckningar är profilens egna: nyckeln bär profilen. */
  const noteKey = (kind: Kind, tmdbId: string) => `${deps.scope() ?? ''}|${kind}:${tmdbId}`

  async function resolveWtId(tmdbId: string, kind: Kind): Promise<number | null> {
    const key = `${kind}:${tmdbId}`
    return (await lookup(tmdbId, kind)).id
  }

  /** Id-uppslaget, med skälet när det inte gick: finns inte (404), pausat eller annat fel. */
  async function lookup(tmdbId: string, kind: Kind): Promise<{ id: number | null; reason?: 'missing' | 'paused' | 'error' }> {
    const key = `${kind}:${tmdbId}`
    if (ids.has(key)) { const id = ids.get(key)!; return id == null ? { id, reason: 'missing' } : { id } }
    const result = await deps.api.call<unknown>('GET', `/media/external/tmdb/${tmdbId}`, { query: { type: kind } })
    if (!result.ok) {
      // 404 = finns inte hos WeTrakr (minns); annat fel = försök igen nästa gång.
      if (result.status === 404) { ids.set(key, null); capped(ids, ID_CACHE_MAX); return { id: null, reason: 'missing' } }
      return { id: null, reason: result.status === 429 ? 'paused' : 'error' }
    }
    const id = int(obj(result.data)?.id)
    ids.set(key, id)
    capped(ids, ID_CACHE_MAX)
    return id == null ? { id, reason: 'missing' } : { id }
  }

  async function write(path: string, body: unknown): Promise<WriteResult & { data?: unknown }> {
    if (!deps.hasAuth()) return { ok: false, error: 'auth' }
    const result: ApiResult<unknown> = await deps.api.call<unknown>('POST', path, { body, idempotencyKey: deps.newKey() })
    if (!result.ok) {
      if (result.status === 429) return { ok: false, error: 'paused' }
      if (result.status === 420) return { ok: false, error: 'limit' }
      return { ok: false, error: result.error }
    }
    if (rejected(result.data)) return { ok: false, error: 'rejected' }
    return { ok: true, data: result.data }
  }
  const plain = (r: WriteResult & { data?: unknown }): WriteResult => (r.ok ? { ok: true } : { ok: false, error: r.error })
  const item = (tmdbId: string, extra: Obj = {}) => ({ ids: { tmdb: Number(tmdbId) }, ...extra })

  return {
    resolveWtId,

    /** Glöm det som hör till kontot (anteckningar) — vid frånkoppling och kontobyte. */
    forget(): void {
      notes.clear()
    },

    async loadTitleState(tmdbId: string, kind: Kind): Promise<TitleState | null> {
      const r = await this.loadTitleResult(tmdbId, kind)
      return r.ok ? r.state : null
    },

    async loadTitleResult(tmdbId: string, kind: Kind): Promise<TitleResult> {
      if (!deps.hasAuth()) return { ok: false, reason: 'auth' }
      const scope = deps.scope()
      const found = await lookup(tmdbId, kind)
      if (found.id == null) return { ok: false, reason: found.reason ?? 'missing' }
      const wtId = found.id
      const base = `/${plural(kind)}/${wtId}`
      const [details, rating, lists] = await Promise.all([
        deps.api.call<unknown>('GET', base, { query: { extended: 'interactions' } }),
        deps.api.call<unknown>('GET', `${base}/rating`),
        deps.api.call<unknown>('GET', `/sync/lists/item/${kind}/${wtId}`),
      ])
      if (deps.scope() !== scope) return { ok: false, reason: 'stale' }
      if (!details.ok) return { ok: false, reason: details.status === 429 ? 'paused' : details.status === 404 ? 'missing' : 'error' }
      const d = obj(details.data)
      const user = obj(obj(d?.interactions)?.user)
      const collectionId = kind === 'movie' ? int(obj(d?.belongs_to_collection)?.id) : null
      let collection: CollectionState | null = null
      if (collectionId != null) {
        const c = await deps.api.call<unknown>('GET', `/sync/tracking/collections/${collectionId}`)
        if (deps.scope() !== scope) return { ok: false, reason: 'stale' }
        if (c.ok) collection = collectionOf(c.data)
      }
      const r = rating.ok ? obj(rating.data) : null
      const communityRating = num(r?.rating)
      return { ok: true, state: {
        wtId,
        community: communityRating != null ? { rating: communityRating, votes: int(r?.votes) ?? 0 } : null,
        mine: { rating: num(obj(user?.rating)?.rating), favorite: obj(user?.favorite)?.value === true },
        collectionId,
        collection,
        lists: lists.ok
          ? arr(lists.data).flatMap((raw) => {
            const l = obj(raw)
            const id = int(l?.id)
            const name = str(l?.name)
            return id != null && name ? [{ id, name, included: l?.included === true }] : []
          })
          : [],
      } }
    },

    async loadComments(wtId: number, kind: Kind): Promise<{ enabled: boolean; comments: Comment[] }> {
      if (commentsDisabled || !deps.hasAuth()) return { enabled: false, comments: [] }
      const result = await deps.api.call<unknown>('GET', `/${plural(kind)}/${wtId}/comments`, { query: { limit: 10 } })
      if (!result.ok) {
        if (result.status === 403 && obj(result.data)?.error === 'COMMENTS_NOT_ENABLED') commentsDisabled = true
        return { enabled: !commentsDisabled, comments: [] }
      }
      const comments = arr(result.data).flatMap((raw) => {
        const c = obj(raw)
        const id = int(c?.id)
        const text = str(c?.text)
        const info = obj(obj(c?.user)?.info)
        const author = str(info?.display_name) ?? str(info?.username)
        // Utan författare visas ingen kommentar (WeTrakrs villkor).
        if (id == null || !text || !author) return []
        const parts = commentParts(text)
        if (parts.length === 0) return []
        return [{
          id, author, text: parts.map((p) => p.text).join(''), parts, spoiler: c?.spoiler === true,
          source: str(c?.source) ?? 'wetrakr', url: `https://wetrakr.com/comments/${id}`, at: str(c?.comment_added_at),
        }]
      })
      return { enabled: true, comments }
    },

    async findNote(tmdbId: string, kind: Kind): Promise<{ text: string; spoiler: boolean } | null> {
      const key = noteKey(kind, tmdbId)
      if (notes.has(key)) return notes.get(key)!
      if (!deps.hasAuth()) return null
      for (let page = 1; page <= NOTE_PAGES; page += 1) {
        const result = await deps.api.call<unknown>('GET', `/sync/notes/${plural(kind)}`, { query: { page, limit: NOTE_PAGE_SIZE } })
        if (!result.ok) return null
        const rows = arr(result.data)
        for (const raw of rows) {
          const n = obj(raw)
          const ids = obj(obj(n?.[kind])?.ids)
          const tmdb = ids?.tmdb
          const value = obj(tmdb) ? obj(tmdb)!.id : tmdb
          if (String(value) === tmdbId && str(n?.text)) {
            const found = { text: str(n?.text)!, spoiler: n?.spoiler === true }
            notes.set(key, found)
            capped(notes, NOTE_CACHE_MAX)
            return found
          }
        }
        if (rows.length < NOTE_PAGE_SIZE) break
      }
      notes.set(key, null)
      return null
    },

    async setRating(tmdbId: string, kind: Kind, rating: number): Promise<WriteResult> {
      return plain(await write('/sync/ratings', { [plural(kind)]: [item(tmdbId, { rating })] }))
    },
    async removeRating(tmdbId: string, kind: Kind): Promise<WriteResult> {
      return plain(await write('/sync/ratings/remove', { [plural(kind)]: [item(tmdbId)] }))
    },
    async setFavorite(tmdbId: string, kind: Kind, on: boolean): Promise<WriteResult> {
      return plain(await write(on ? '/sync/favorites' : '/sync/favorites/remove', { [plural(kind)]: [item(tmdbId)] }))
    },
    async saveLists(wtId: number, kind: Kind, lists: Array<{ id: number; included: boolean }>): Promise<WriteResult> {
      return plain(await write(`/sync/lists/item/${kind}/${wtId}`, { lists: lists.map(({ id, included }) => ({ id, included })) }))
    },
    async saveNote(tmdbId: string, kind: Kind, text: string, spoiler: boolean): Promise<WriteResult> {
      const clean = text.trim().slice(0, 10_000)
      if (!clean) return { ok: false, error: 'empty' }
      const r = plain(await write('/sync/notes', { [plural(kind)]: [item(tmdbId, { text: clean, spoiler })] }))
      if (r.ok) notes.set(noteKey(kind, tmdbId), { text: clean, spoiler })
      return r
    },
    async removeNote(tmdbId: string, kind: Kind): Promise<WriteResult> {
      const r = plain(await write('/sync/notes/remove', { [plural(kind)]: [item(tmdbId)] }))
      if (r.ok) notes.set(noteKey(kind, tmdbId), null)
      return r
    },
    async planCollection(collectionId: number): Promise<{ ok: true; collection: CollectionState | null } | { ok: false; error: string }> {
      if (!deps.hasAuth()) return { ok: false, error: 'auth' }
      const result = await deps.api.call<unknown>('POST', `/sync/tracking/collections/${collectionId}`, { body: { status: 'planning' }, idempotencyKey: deps.newKey() })
      if (!result.ok) return { ok: false, error: result.status === 429 ? 'paused' : result.error }
      // Några filmer kan hamna i `errored` medan samlingen ändå planerades:
      // läget i svaret är sanningen, så visa det (granskning M2).
      const collection = collectionOf(result.data)
      if (collection?.status) return { ok: true, collection }
      return rejected(result.data) ? { ok: false, error: 'rejected' } : { ok: true, collection }
    },
  }
}
