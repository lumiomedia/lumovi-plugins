import type { Comment, Kind, TitleState, WriteResult, CollectionState } from './title-api'

/// Detaljsidans WeTrakr-panel som ren logik: läget, de optimistiska
/// skrivningarna och backningen vid fel. Komponenten (details-panel.tsx)
/// ritar bara det här.

export interface TitleRef { tmdbId: string; kind: Kind }

/** Film/serie och TMDb-id ur appens objekt; null = ingen WeTrakr-knapp. */
export function titleRef(item: { id: string | number; type?: string; tmdbId?: string | number | null }): TitleRef | null {
  const kind: Kind | null = item.type === 'movie' ? 'movie' : item.type === 'tv' ? 'show' : null
  if (!kind) return null
  const explicit = item.tmdbId != null ? String(item.tmdbId) : null
  const fromId = /^(?:movie-|tv-)?(\d+)$/.exec(String(item.id))?.[1] ?? null
  const tmdbId = explicit && /^\d+$/.test(explicit) ? explicit : fromId
  return tmdbId ? { tmdbId, kind } : null
}

export interface PanelState {
  phase: 'idle' | 'loading' | 'ready' | 'missing'
  title: TitleState | null
  comments: { enabled: boolean; comments: Comment[] } | null
  note: { loaded: boolean; text: string; spoiler: boolean }
  listsDirty: boolean
  busy: boolean
  error: string | null
  revealed: Set<number>
}

export interface PanelApi {
  loadTitleState(tmdbId: string, kind: Kind): Promise<TitleState | null>
  loadComments(wtId: number, kind: Kind): Promise<{ enabled: boolean; comments: Comment[] }>
  findNote(tmdbId: string, kind: Kind): Promise<{ text: string; spoiler: boolean } | null>
  setRating(tmdbId: string, kind: Kind, rating: number): Promise<WriteResult>
  removeRating(tmdbId: string, kind: Kind): Promise<WriteResult>
  setFavorite(tmdbId: string, kind: Kind, on: boolean): Promise<WriteResult>
  saveLists(wtId: number, kind: Kind, lists: Array<{ id: number; included: boolean }>): Promise<WriteResult>
  saveNote(tmdbId: string, kind: Kind, text: string, spoiler: boolean): Promise<WriteResult>
  removeNote(tmdbId: string, kind: Kind): Promise<WriteResult>
  planCollection(collectionId: number): Promise<{ ok: true; collection: CollectionState | null } | { ok: false; error: string }>
}

export function createPanelController(deps: { api: PanelApi; ref: TitleRef; forgetLists(prefixes: string[]): void }) {
  const { api, ref } = deps
  let state: PanelState = {
    phase: 'idle', title: null, comments: null, note: { loaded: false, text: '', spoiler: false },
    listsDirty: false, busy: false, error: null, revealed: new Set(),
  }
  /** Listornas läge som WeTrakr har det — dit backar en misslyckad sparning. */
  let savedLists: TitleState['lists'] = []
  const listeners = new Set<() => void>()
  const set = (patch: Partial<PanelState>) => {
    state = { ...state, ...patch }
    for (const listener of [...listeners]) listener()
  }
  const setTitle = (patch: Partial<TitleState>) => { if (state.title) set({ title: { ...state.title, ...patch } }) }
  const setMine = (patch: Partial<TitleState['mine']>) => { if (state.title) setTitle({ mine: { ...state.title.mine, ...patch } }) }

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },

    async open(): Promise<void> {
      set({ phase: 'loading', error: null })
      const title = await api.loadTitleState(ref.tmdbId, ref.kind).catch(() => null)
      if (!title) { set({ phase: 'missing' }); return }
      savedLists = title.lists.map((l) => ({ ...l }))
      set({ phase: 'ready', title })
      const comments = await api.loadComments(title.wtId, ref.kind).catch(() => ({ enabled: false, comments: [] }))
      set({ comments })
    },

    /** Ett tryck sätter betyget; samma betyg igen tar bort det. */
    async rate(value: number): Promise<void> {
      if (!state.title) return
      const before = state.title.mine.rating
      const removing = before === value
      setMine({ rating: removing ? null : value })
      set({ error: null })
      const r = removing ? await api.removeRating(ref.tmdbId, ref.kind) : await api.setRating(ref.tmdbId, ref.kind, value)
      if (!r.ok) { setMine({ rating: before }); set({ error: r.error }); return }
      deps.forgetLists(['ratings:'])
    },

    async toggleFavorite(): Promise<void> {
      if (!state.title) return
      const before = state.title.mine.favorite
      setMine({ favorite: !before })
      set({ error: null })
      const r = await api.setFavorite(ref.tmdbId, ref.kind, !before)
      if (!r.ok) { setMine({ favorite: before }); set({ error: r.error }); return }
      deps.forgetLists(['favorites:'])
    },

    toggleList(id: number): void {
      if (!state.title) return
      setTitle({ lists: state.title.lists.map((l) => (l.id === id ? { ...l, included: !l.included } : l)) })
      set({ listsDirty: true })
    },

    async saveLists(): Promise<void> {
      if (!state.title || state.busy) return
      set({ busy: true, error: null })
      const lists = state.title.lists.map(({ id, included }) => ({ id, included }))
      const r = await api.saveLists(state.title.wtId, ref.kind, lists)
      if (!r.ok) {
        setTitle({ lists: savedLists.map((l) => ({ ...l })) })
        set({ busy: false, listsDirty: false, error: r.error })
        return
      }
      savedLists = state.title.lists.map((l) => ({ ...l }))
      set({ busy: false, listsDirty: false })
      deps.forgetLists(['mine:'])
    },

    async openNote(): Promise<void> {
      if (state.note.loaded) return
      const note = await api.findNote(ref.tmdbId, ref.kind).catch(() => null)
      set({ note: { loaded: true, text: note?.text ?? '', spoiler: note?.spoiler ?? false } })
    },

    async saveNote(text: string, spoiler: boolean): Promise<void> {
      if (state.busy) return
      set({ busy: true, error: null })
      const r = await api.saveNote(ref.tmdbId, ref.kind, text, spoiler)
      if (!r.ok) { set({ busy: false, error: r.error }); return }
      set({ busy: false, note: { loaded: true, text: text.trim(), spoiler } })
    },

    async removeNote(): Promise<void> {
      if (state.busy) return
      set({ busy: true, error: null })
      const r = await api.removeNote(ref.tmdbId, ref.kind)
      if (!r.ok) { set({ busy: false, error: r.error }); return }
      set({ busy: false, note: { loaded: true, text: '', spoiler: false } })
    },

    async planCollection(): Promise<void> {
      const id = state.title?.collectionId
      if (id == null || state.busy) return
      set({ busy: true, error: null })
      const r = await api.planCollection(id)
      if (!r.ok) { set({ busy: false, error: r.error }); return }
      if (r.collection) setTitle({ collection: r.collection })
      set({ busy: false })
    },

    reveal(commentId: number): void {
      set({ revealed: new Set([...state.revealed, commentId]) })
    },
  }
}
