import type { Comment, Kind, TitleResult, TitleState, WriteResult, CollectionState } from './title-api'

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
  phase: 'idle' | 'loading' | 'ready' | 'missing' | 'error'
  title: TitleState | null
  comments: { enabled: boolean; comments: Comment[] } | null
  /** Sparad anteckning (text/spoiler) och utkastet i fältet. */
  note: { loaded: boolean; text: string; spoiler: boolean; draftText: string; draftSpoiler: boolean }
  listsDirty: boolean
  busy: boolean
  /** Fält med en skrivning på väg — tryck på dem väntar tills den är klar. */
  writing: { rating: boolean; favorite: boolean }
  error: string | null
  revealed: Set<string>
}

export interface PanelApi {
  loadTitleResult(tmdbId: string, kind: Kind): Promise<TitleResult>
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

const sameLists = (a: TitleState['lists'], b: TitleState['lists']) =>
  a.length === b.length && a.every((l, i) => l.id === b[i]?.id && l.included === b[i]?.included)

export function createPanelController(deps: { api: PanelApi; ref: TitleRef; forgetLists(prefixes: string[]): void }) {
  const { api, ref } = deps
  let state: PanelState = {
    phase: 'idle', title: null, comments: null,
    note: { loaded: false, text: '', spoiler: false, draftText: '', draftSpoiler: false },
    listsDirty: false, busy: false, writing: { rating: false, favorite: false }, error: null, revealed: new Set(),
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
  const setWriting = (patch: Partial<PanelState['writing']>) => set({ writing: { ...state.writing, ...patch } })
  const setNote = (patch: Partial<PanelState['note']>) => set({ note: { ...state.note, ...patch } })
  /** 420: vilken gräns det var beror på vad man sparade. */
  const errorFor = (error: string, what: 'list' | 'note') => (error === 'limit' ? `limit-${what}` : error)

  return {
    get: () => state,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },

    async open(): Promise<void> {
      set({ phase: 'loading', error: null })
      const result = await api.loadTitleResult(ref.tmdbId, ref.kind).catch((): TitleResult => ({ ok: false, reason: 'error' }))
      if (!result.ok) {
        if (result.reason === 'missing') set({ phase: 'missing' })
        else set({ phase: 'error', error: result.reason === 'paused' ? 'paused' : 'load' })
        return
      }
      savedLists = result.state.lists.map((l) => ({ ...l }))
      set({ phase: 'ready', title: result.state, listsDirty: false })
      const comments = await api.loadComments(result.state.wtId, ref.kind).catch(() => ({ enabled: false, comments: [] }))
      set({ comments })
    },

    /** Ett tryck sätter betyget; samma betyg igen tar bort det. Ett tryck medan förra skrivningen pågår ignoreras. */
    async rate(value: number): Promise<void> {
      if (!state.title || state.writing.rating) return
      const before = state.title.mine.rating
      const removing = before === value
      const optimistic = removing ? null : value
      setMine({ rating: optimistic })
      setWriting({ rating: true })
      set({ error: null })
      const r = removing ? await api.removeRating(ref.tmdbId, ref.kind) : await api.setRating(ref.tmdbId, ref.kind, value)
      setWriting({ rating: false })
      if (!r.ok) {
        if (state.title?.mine.rating === optimistic) setMine({ rating: before })
        set({ error: r.error })
        return
      }
      deps.forgetLists(['ratings:'])
    },

    async toggleFavorite(): Promise<void> {
      if (!state.title || state.writing.favorite) return
      const before = state.title.mine.favorite
      setMine({ favorite: !before })
      setWriting({ favorite: true })
      set({ error: null })
      const r = await api.setFavorite(ref.tmdbId, ref.kind, !before)
      setWriting({ favorite: false })
      if (!r.ok) {
        if (state.title?.mine.favorite === !before) setMine({ favorite: before })
        set({ error: r.error })
        return
      }
      deps.forgetLists(['favorites:'])
    },

    /** Bockar går inte att ändra medan en sparning pågår. */
    toggleList(id: number): void {
      if (!state.title || state.busy) return
      const lists = state.title.lists.map((l) => (l.id === id ? { ...l, included: !l.included } : l))
      setTitle({ lists })
      set({ listsDirty: !sameLists(lists, savedLists) })
    },

    async saveLists(): Promise<void> {
      if (!state.title || state.busy) return
      const sent = state.title.lists.map((l) => ({ ...l }))
      set({ busy: true, error: null })
      const r = await api.saveLists(state.title.wtId, ref.kind, sent.map(({ id, included }) => ({ id, included })))
      if (!r.ok) {
        setTitle({ lists: savedLists.map((l) => ({ ...l })) })
        set({ busy: false, listsDirty: false, error: errorFor(r.error, 'list') })
        return
      }
      savedLists = sent
      set({ busy: false, listsDirty: !sameLists(state.title?.lists ?? [], savedLists) })
      deps.forgetLists(['mine:'])
    },

    async openNote(): Promise<void> {
      if (state.note.loaded) return
      const note = await api.findNote(ref.tmdbId, ref.kind).catch(() => null)
      const text = note?.text ?? ''
      const spoiler = note?.spoiler ?? false
      set({ note: { loaded: true, text, spoiler, draftText: text, draftSpoiler: spoiler } })
    },

    editNote(text: string): void {
      setNote({ draftText: text })
    },

    setNoteSpoiler(spoiler: boolean): void {
      setNote({ draftSpoiler: spoiler })
    },

    /** Sparar utkastet. Ett tomt utkast tar bort en befintlig anteckning. Faller sparningen står utkastet kvar. */
    async saveNote(): Promise<void> {
      if (state.busy) return
      const text = state.note.draftText.trim()
      const spoiler = state.note.draftSpoiler
      if (!text) {
        if (state.note.text) { await this.removeNote(); return }
        set({ error: 'note-empty' })
        return
      }
      set({ busy: true, error: null })
      const r = await api.saveNote(ref.tmdbId, ref.kind, text, spoiler)
      if (!r.ok) { set({ busy: false, error: errorFor(r.error, 'note') }); return }
      set({ busy: false, note: { loaded: true, text, spoiler, draftText: text, draftSpoiler: spoiler } })
    },

    async removeNote(): Promise<void> {
      if (state.busy) return
      set({ busy: true, error: null })
      const r = await api.removeNote(ref.tmdbId, ref.kind)
      if (!r.ok) { set({ busy: false, error: r.error }); return }
      set({ busy: false, note: { loaded: true, text: '', spoiler: false, draftText: '', draftSpoiler: false } })
    },

    async planCollection(): Promise<void> {
      const id = state.title?.collectionId
      if (id == null || state.busy) return
      set({ busy: true, error: null })
      const r = await api.planCollection(id)
      if (!r.ok) { set({ busy: false, error: r.error }); return }
      if (r.collection) setTitle({ collection: r.collection })
      set({ busy: false })
      deps.forgetLists(['status:planning:'])
    },

    /** Visar en spoiler: hela kommentaren (`id`) eller en del (`id:index`). */
    reveal(key: string | number): void {
      set({ revealed: new Set([...state.revealed, String(key)]) })
    },
  }
}

const SOURCE_NAMES: Record<string, string> = { tvtime: 'TV Time', trakt: 'Trakt', letterboxd: 'Letterboxd', simkl: 'SIMKL', imdb: 'IMDb', tmdb: 'TMDB' }
const CREDIT: Record<string, { own: string; other: (name: string) => string }> = {
  en: { own: 'Review from WeTrakr', other: (n) => `${n} review from WeTrakr` },
  sv: { own: 'Recension från WeTrakr', other: (n) => `${n}-recension från WeTrakr` },
  de: { own: 'Rezension von WeTrakr', other: (n) => `${n}-Rezension von WeTrakr` },
  fr: { own: 'Critique de WeTrakr', other: (n) => `Critique ${n} via WeTrakr` },
  es: { own: 'Reseña de WeTrakr', other: (n) => `Reseña de ${n} vía WeTrakr` },
}

/** "TV Time review from WeTrakr" — WeTrakrs villkor: varje kommentar krediterar sin källa. */
export function commentCredit(source: string, lang: string): string {
  const words = CREDIT[lang.slice(0, 2)] ?? CREDIT.en!
  if (!source || source === 'wetrakr') return words.own
  const name = SOURCE_NAMES[source] ?? source.charAt(0).toUpperCase() + source.slice(1)
  return words.other(name)
}
