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
export interface Comment { id: number; author: string; text: string; spoiler: boolean; at: string | null }
export type WriteResult = { ok: true } | { ok: false; error: string }

type Obj = Record<string, unknown>
const obj = (v: unknown): Obj | null => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : null)
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : [])
const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)
const num = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null)
const int = (v: unknown): number | null => (typeof v === 'number' && Number.isInteger(v) ? v : null)

const plural = (kind: Kind) => (kind === 'movie' ? 'movies' : 'shows')
const NOTE_PAGES = 10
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
    if (ids.has(key)) return ids.get(key)!
    const result = await deps.api.call<unknown>('GET', `/media/external/tmdb/${tmdbId}`, { query: { type: kind } })
    if (!result.ok) {
      // 404 = finns inte hos WeTrakr (minns); annat fel = försök igen nästa gång.
      if (result.status === 404) ids.set(key, null)
      return null
    }
    const id = int(obj(result.data)?.id)
    ids.set(key, id)
    return id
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

    async loadTitleState(tmdbId: string, kind: Kind): Promise<TitleState | null> {
      if (!deps.hasAuth()) return null
      const scope = deps.scope()
      const wtId = await resolveWtId(tmdbId, kind)
      if (wtId == null) return null
      const base = `/${plural(kind)}/${wtId}`
      const [details, rating, lists] = await Promise.all([
        deps.api.call<unknown>('GET', base, { query: { extended: 'interactions' } }),
        deps.api.call<unknown>('GET', `${base}/rating`),
        deps.api.call<unknown>('GET', `/sync/lists/item/${kind}/${wtId}`),
      ])
      if (deps.scope() !== scope || !details.ok) return null
      const d = obj(details.data)
      const user = obj(obj(d?.interactions)?.user)
      const collectionId = kind === 'movie' ? int(obj(d?.belongs_to_collection)?.id) : null
      let collection: CollectionState | null = null
      if (collectionId != null) {
        const c = await deps.api.call<unknown>('GET', `/sync/tracking/collections/${collectionId}`)
        if (deps.scope() !== scope) return null
        if (c.ok) collection = collectionOf(c.data)
      }
      const r = rating.ok ? obj(rating.data) : null
      const communityRating = num(r?.rating)
      return {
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
      }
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
        return id != null && text && author ? [{ id, author, text, spoiler: c?.spoiler === true, at: str(c?.comment_added_at) }] : []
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
      const r = await write(`/sync/tracking/collections/${collectionId}`, { status: 'planning' })
      return r.ok ? { ok: true, collection: collectionOf(r.data) } : { ok: false, error: r.error }
    },
  }
}
