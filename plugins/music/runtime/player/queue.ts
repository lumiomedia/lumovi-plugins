import type { Track } from '../model'

export type Repeat = 'off' | 'all' | 'one'

export interface QueueState {
  current: Track | null
  upNext: Track[]
  /** Spelade låtar, äldst först. */
  history: Track[]
  shuffle: boolean
  repeat: Repeat
  /** "från Kvällsljus" i Spelas nu. */
  contextLabel?: string
  /** Kön är en radio: den fylls på med liknande låtar (player/radio.ts). */
  radio?: boolean
}

export type QueueAction =
  | { type: 'playList'; tracks: Track[]; index: number; contextLabel?: string; radio?: boolean }
  | { type: 'appendRadio'; tracks: Track[] }
  /** Källor togs bort: bara låtar från `keep` blir kvar. */
  | { type: 'dropSources'; keep: string[] }
  | { type: 'playNext'; track: Track }
  | { type: 'enqueue'; track: Track }
  | { type: 'next' }
  | { type: 'prev' }
  | { type: 'ended' }
  | { type: 'move'; index: number; delta: -1 | 1 }
  | { type: 'remove'; index: number }
  /** Spela en väntande låt nu: den lämnar kön, resten står kvar i sin ordning. */
  | { type: 'jumpTo'; index: number }
  | { type: 'toggleShuffle' }
  | { type: 'cycleRepeat' }
  | { type: 'clear' }
  /** Kön "Rensa": det som väntar försvinner, låten som spelas fortsätter. */
  | { type: 'clearUpNext' }

const keyOf = (t: Track) => `${t.sourceId}:${t.id}`
/*
  EGEN KÖ (Jerry 2026-12-19: "Kö ska vara nåt man lägger till själv"). Som Spotify:
  låtar man själv lägger till märks `queued` och står först i upNext, före det som
  återstår av albumet/spellistan. Kö-vyn visar bara de märkta.
*/
const mark = (t: Track): Track => ({ ...t, queued: true })
const unmark = (t: Track): Track => (t.queued ? (({ queued: _q, ...rest }) => rest)(t) : t)
const isQueued = (t: Track) => t.queued === true

export const EMPTY_QUEUE: QueueState = { current: null, upNext: [], history: [], shuffle: false, repeat: 'off' }

function shuffled<T>(list: T[], rng: () => number): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

/** Gå vidare ett steg. `wrap` = Upprepa alla får börja om när kön är slut. */
function advance(s: QueueState, wrap: boolean): QueueState {
  // Ingen gräns: Upprepa alla börjar om med HELA historiken, så en spellista
  // på 500 låtar loopar alla 500. Historiken är bara referenser till låtar
  // som redan finns i listan användaren valde.
  const history = s.current ? [...s.history, s.current] : s.history
  if (s.upNext.length > 0) return { ...s, current: unmark(s.upNext[0]!), upNext: s.upNext.slice(1), history }
  if (wrap && history.length > 0) return { ...s, current: history[0], upNext: history.slice(1), history: [] }
  return { ...s, current: null, upNext: [], history }
}

export function queueReducer(s: QueueState, a: QueueAction, rng: () => number = Math.random): QueueState {
  switch (a.type) {
    case 'playList': {
      const index = Math.min(Math.max(0, a.index), Math.max(0, a.tracks.length - 1))
      const current = a.tracks[index] ?? null
      const rest = a.tracks.slice(index + 1)
      return {
        ...s,
        current,
        // Det man själv köat står kvar, före det nya albumet.
        upNext: [...s.upNext.filter(isQueued), ...(s.shuffle ? shuffled(rest, rng) : rest)],
        history: a.tracks.slice(0, index),
        contextLabel: a.contextLabel,
        radio: a.radio === true ? true : undefined,
      }
    }
    case 'appendRadio': {
      if (!s.radio) return s
      // Aldrig en låt som redan spelas, väntar eller har spelats i den här radion.
      const seen = new Set([...(s.current ? [s.current] : []), ...s.upNext, ...s.history].map(keyOf))
      const fresh: Track[] = []
      for (const t of a.tracks) {
        if (seen.has(keyOf(t))) continue
        seen.add(keyOf(t))
        fresh.push(t)
      }
      return fresh.length > 0 ? { ...s, upNext: [...s.upNext, ...fresh] } : s
    }
    case 'dropSources': {
      const keep = new Set(a.keep)
      const ok = (t: Track) => keep.has(t.sourceId)
      const all = [...(s.current ? [s.current] : []), ...s.upNext, ...s.history]
      if (all.every(ok)) return s
      const upNext = s.upNext.filter(ok)
      const history = s.history.filter(ok)
      // Låten som spelas hör till en borttagen källa: nästa som finns kvar tar över.
      if (s.current && !ok(s.current)) {
        if (upNext.length === 0) return { ...s, current: null, upNext: [], history: [], contextLabel: undefined, radio: undefined }
        return { ...s, current: upNext[0], upNext: upNext.slice(1), history }
      }
      return { ...s, upNext, history }
    }
    case 'playNext':
      return s.current ? { ...s, upNext: [mark(a.track), ...s.upNext] } : { ...s, current: unmark(a.track) }
    case 'enqueue': {
      if (!s.current) return { ...s, current: unmark(a.track) }
      // Efter det man redan köat, före resten av albumet.
      let at = 0
      while (at < s.upNext.length && isQueued(s.upNext[at]!)) at++
      return { ...s, upNext: [...s.upNext.slice(0, at), mark(a.track), ...s.upNext.slice(at)] }
    }
    case 'next':
      return advance(s, s.repeat !== 'off')
    case 'ended':
      // Upprepa en: samma låt igen — motorn spolar till början.
      return s.repeat === 'one' && s.current ? s : advance(s, s.repeat === 'all')
    case 'prev': {
      if (s.history.length === 0) return s
      const prev = s.history[s.history.length - 1]
      // Låten som spelades läggs tillbaka efter de köade, som en vanlig albumlåt.
      if (!s.current) return { ...s, current: prev, history: s.history.slice(0, -1) }
      const at = s.upNext.findIndex((x) => !isQueued(x))
      const cut = at < 0 ? s.upNext.length : at
      return { ...s, current: prev, history: s.history.slice(0, -1), upNext: [...s.upNext.slice(0, cut), unmark(s.current), ...s.upNext.slice(cut)] }
    }
    case 'move': {
      let to = a.index + a.delta
      if (a.index < 0 || a.index >= s.upNext.length) return s
      // En köad låt byter plats med närmaste köade granne, aldrig med albumets låtar.
      if (isQueued(s.upNext[a.index]!)) { while (to >= 0 && to < s.upNext.length && !isQueued(s.upNext[to]!)) to += a.delta }
      if (to < 0 || to >= s.upNext.length) return s
      const upNext = [...s.upNext]
      ;[upNext[a.index], upNext[to]] = [upNext[to], upNext[a.index]]
      return { ...s, upNext }
    }
    case 'jumpTo': {
      const pick = s.upNext[a.index]
      if (!pick) return s
      return { ...s, current: unmark(pick), upNext: s.upNext.filter((_, i) => i !== a.index), history: s.current ? [...s.history, s.current] : s.history }
    }
    case 'remove':
      if (a.index < 0 || a.index >= s.upNext.length) return s
      return { ...s, upNext: s.upNext.filter((_, i) => i !== a.index) }
    case 'toggleShuffle':
      // Det köade står kvar först; bara resten blandas.
      return { ...s, shuffle: !s.shuffle, upNext: s.shuffle ? s.upNext : [...s.upNext.filter(isQueued), ...shuffled(s.upNext.filter((x) => !isQueued(x)), rng)] }
    case 'cycleRepeat':
      return { ...s, repeat: s.repeat === 'off' ? 'all' : s.repeat === 'all' ? 'one' : 'off' }
    case 'clearUpNext':
      // Kö-vyns Rensa: bara det man själv köat; albumet spelar vidare.
      return s.upNext.some(isQueued) ? { ...s, upNext: s.upNext.filter((x) => !isQueued(x)) } : s
    case 'clear':
      return { ...s, current: null, upNext: [], history: [], contextLabel: undefined, radio: undefined }
  }
}
