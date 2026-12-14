import { offlineUrlFor } from '../offline/music-offline'
import { useSyncExternalStore } from 'react'
import { onProfileChanged } from '@/lib/plugin-sdk'
import { listSources, clientFor, onSourcesChanged } from '../sources/source-store'
import type { Track } from '../model'
import { EMPTY_QUEUE, queueReducer, type QueueAction, type QueueState } from './queue'
import { installMediaControls } from './media-controls'

/**
 * Musikens enda ljudelement, på modulnivå: det överlever att sidan avmonteras,
 * så musiken spelar vidare när man går till Live TV eller hem. Sidan och
 * mini-spelaren läser tillståndet via `useMusicPlayer`.
 */
export interface PlayerSnapshot {
  queue: QueueState
  playing: boolean
  positionSec: number
  durationSec: number
  /** Felets sort; UI:t visar den översatt. Aldrig adresser eller hemligheter. */
  error?: 'playback'
}

const MAX_ERRORS_IN_A_ROW = 3
const RESTART_THRESHOLD_SEC = 3

let snapshot: PlayerSnapshot = { queue: EMPTY_QUEUE, playing: false, positionSec: 0, durationSec: 0 }
const listeners = new Set<() => void>()
let audio: HTMLAudioElement | null = null
let audioFactory: () => HTMLAudioElement = () => new Audio()
let loadedId: string | null = null
let errorsInARow = 0
let teardown: Array<() => void> = []
/** En video (kärnans spelare, Live TV, mpv) är öppen — fjärrens knappar är dess. */
let videoOpen = false

function set(patch: Partial<PlayerSnapshot>): void {
  snapshot = { ...snapshot, ...patch }
  for (const l of listeners) l()
}

function streamFor(track: Track): string | null {
  // Nedladdad: från enheten, också utan nät eller när källan är borta.
  const local = offlineUrlFor(track)
  if (local) return local
  const src = listSources().find((s) => s.id === track.sourceId)
  return src ? clientFor(src).streamUrl(track.id, track.stream) : null
}

export function coverFor(track: Track | null, size: number): string | null {
  if (!track?.coverId) return null
  const src = listSources().find((s) => s.id === track.sourceId)
  return src ? clientFor(src).coverUrl(track.coverId, size) : null
}

function el(): HTMLAudioElement {
  if (audio) return audio
  const a = audioFactory()
  a.preload = 'auto'
  a.addEventListener('playing', () => { errorsInARow = 0; set({ playing: true, error: undefined }) })
  a.addEventListener('pause', () => set({ playing: false }))
  a.addEventListener('timeupdate', () => set({ positionSec: a.currentTime || 0 }))
  a.addEventListener('durationchange', () => set({ durationSec: Number.isFinite(a.duration) ? a.duration : 0 }))
  a.addEventListener('ended', () => {
    if (snapshot.queue.repeat === 'one' && snapshot.queue.current) {
      a.currentTime = 0
      void safePlay()
      return
    }
    apply({ type: 'ended' })
  })
  a.addEventListener('error', () => { if (a.src) failCurrent() })
  audio = a
  installGuards()
  return a
}

async function safePlay(): Promise<void> {
  try { await el().play() } catch { /* autoplay-spärr eller avbrutet byte — 'error' tar riktiga fel */ }
}

function failCurrent(): void {
  errorsInARow += 1
  if (errorsInARow >= MAX_ERRORS_IN_A_ROW) {
    errorsInARow = 0
    stopAudio()
    set({ playing: false, error: 'playback' })
    return
  }
  apply({ type: 'next' })
  // Kön tog slut på ett fel: säg det, i stället för att spelaren bara försvinner.
  if (!snapshot.queue.current) set({ error: 'playback' })
}

function stopAudio(): void {
  const a = el()
  a.pause()
  a.removeAttribute('src')
  a.load()
  loadedId = null
}

/** Källa + id: två Subsonic-servrar kan ha samma numeriska id. */
function trackKey(t: Track): string { return `${t.sourceId}:${t.id}` }

/** Åtgärder som flyttar markören i kön: samma låt igen ska spelas från början. */
const MOVES = new Set<QueueAction['type']>(['ended', 'next', 'prev'])

/** Ladda om bara när den aktuella låten bytts. */
function syncAudio(): void {
  const current = snapshot.queue.current
  if (!current) {
    if (loadedId) stopAudio()
    set({ playing: false, positionSec: 0, durationSec: 0 })
    return
  }
  if (trackKey(current) === loadedId) return
  const url = streamFor(current)
  if (!url) { failCurrent(); return }
  const a = el()
  loadedId = trackKey(current)
  a.src = url
  a.currentTime = 0
  set({ positionSec: 0, durationSec: current.durationSec ?? 0 })
  void safePlay()
}

/** Stoppa ljudet och töm kön (profilbyte, pluginet avstängt). */
function stopAndClear(): void {
  if (audio) stopAudio()
  errorsInARow = 0
  set({ queue: queueReducer(snapshot.queue, { type: 'clear' }), playing: false, positionSec: 0, durationSec: 0, error: undefined })
}

function apply(action: QueueAction): void {
  set({ queue: queueReducer(snapshot.queue, action) })
  const current = snapshot.queue.current
  // Upprepa alla med en låt, samma låt två gånger i rad: källan är redan
  // laddad (och slut), så den spelas om i stället för att tystna.
  if (MOVES.has(action.type) && current && audio && trackKey(current) === loadedId) {
    audio.currentTime = 0
    set({ positionSec: 0 })
    void safePlay()
    return
  }
  syncAudio()
}

function installGuards(): void {
  if (typeof window === 'undefined') return
  // En video (kärnans spelare, Live TV, mpv) tar över ljudet: musiken pausas.
  const onPlayerOpen = (e: Event) => {
    videoOpen = Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open)
    if (videoOpen) musicPlayer.pause()
  }
  window.addEventListener('lumio-player-open', onPlayerOpen)
  teardown.push(() => window.removeEventListener('lumio-player-open', onPlayerOpen))
  if (typeof MutationObserver !== 'undefined') {
    const root = document.documentElement
    const obs = new MutationObserver(() => { if (root.hasAttribute('data-has-player-open')) musicPlayer.pause() })
    obs.observe(root, { attributes: true, attributeFilter: ['data-has-player-open'] })
    teardown.push(() => obs.disconnect())
  }
  // Vilken <video> som helst som spelar MED LJUD tar över (trailers i
  // toppbilden är ljudlösa tills användaren slår på ljudet). Media-händelser
  // bubblar inte, så de fångas på vägen ner.
  if (typeof document !== 'undefined') {
    const onMedia = (e: Event) => {
      const v = e.target
      if (!(v instanceof HTMLVideoElement)) return
      if (v.muted || v.volume === 0) return
      if (e.type === 'volumechange' && v.paused) return
      musicPlayer.pause()
    }
    document.addEventListener('play', onMedia, true)
    document.addEventListener('volumechange', onMedia, true)
    teardown.push(() => {
      document.removeEventListener('play', onMedia, true)
      document.removeEventListener('volumechange', onMedia, true)
    })
  }
  // Byts profil spelar inte den förra profilens kö vidare: källorna och
  // inloggningarna är profilens.
  teardown.push(onProfileChanged(() => stopAndClear()))
  teardown.push(installMediaControls({
    toggle: () => musicPlayer.toggle(),
    pause: () => musicPlayer.pause(),
    next: () => musicPlayer.next(),
    prev: () => musicPlayer.prev(),
    seek: (sec) => musicPlayer.seek(sec),
    getSnapshot: getPlayerSnapshot,
    onChanged: onPlayerChanged,
    coverFor,
    videoOpen: () => videoOpen || document.documentElement.hasAttribute('data-has-player-open'),
  }))
}

/*
  EN BORTTAGEN KÄLLA TAR SINA LÅTAR MED SIG (Jerry 2026-12-13: mini-spelaren
  stod kvar fast källan var borta). Kön höll låtar som inte längre går att
  spela; nu rensas de när källistan ändras — också vid profilbyte, då den
  andra profilens källor gäller.
*/
onSourcesChanged(() => {
  const q = snapshot.queue
  if (!q.current && q.upNext.length === 0 && q.history.length === 0) return
  const next = queueReducer(q, { type: 'dropSources', keep: listSources().map((s) => s.id) })
  if (next === q) return
  if (!next.current) { stopAndClear(); return }
  apply({ type: 'dropSources', keep: listSources().map((s) => s.id) })
})

export const musicPlayer = {
  play(tracks: Track[], index: number, contextLabel?: string): void {
    if (tracks.length === 0) return
    errorsInARow = 0
    loadedId = null
    set({ error: undefined })
    el()
    apply({ type: 'playList', tracks, index, contextLabel })
  },
  toggle(): void {
    const current = snapshot.queue.current
    if (!current) return
    // Stoppad efter fel (källan borttagen ur ljudelementet): försök igen.
    if (trackKey(current) !== loadedId) {
      errorsInARow = 0
      set({ error: undefined })
      syncAudio()
      return
    }
    const a = el()
    if (a.paused) void safePlay()
    else a.pause()
  },
  pause(): void {
    if (audio && !audio.paused) audio.pause()
  },
  next(): void { apply({ type: 'next' }) },
  prev(): void {
    const a = el()
    if ((a.currentTime || 0) > RESTART_THRESHOLD_SEC || snapshot.queue.history.length === 0) {
      a.currentTime = 0
      set({ positionSec: 0 })
      return
    }
    apply({ type: 'prev' })
  },
  seek(sec: number): void {
    const a = el()
    a.currentTime = Math.max(0, sec)
    set({ positionSec: a.currentTime })
  },
  /** Starta en radio: som `play`, men kön märks så att den fylls på. */
  playRadio(tracks: Track[], contextLabel?: string): void {
    if (tracks.length === 0) return
    errorsInARow = 0
    loadedId = null
    set({ error: undefined })
    el()
    apply({ type: 'playList', tracks, index: 0, contextLabel, radio: true })
  },
  dispatch(action: QueueAction): void { apply(action) },
  clearError(): void { if (snapshot.error) set({ error: undefined }) },
  /** Stoppa och töm kön (pluginet stängdes av). */
  stop(): void { stopAndClear() },
}

export type MusicPlayer = typeof musicPlayer

export function getPlayerSnapshot(): PlayerSnapshot { return snapshot }

export function onPlayerChanged(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

/**
 * Ett fält ur tillståndet. Väljaren MÅSTE ge ett primitivt värde eller en
 * referens som är stabil mellan uppdateringar (t.ex. `s.queue`) — så ritar
 * spårlistan inte om vid varje tidsuppdatering.
 */
export function usePlayerField<T>(pick: (s: PlayerSnapshot) => T): T {
  return useSyncExternalStore(onPlayerChanged, () => pick(snapshot), () => pick(snapshot))
}

export function useMusicPlayer(): PlayerSnapshot {
  return useSyncExternalStore(onPlayerChanged, getPlayerSnapshot, getPlayerSnapshot)
}

export function _setAudioFactoryForTest(f: () => HTMLAudioElement): void { audioFactory = f }

export function _resetPlayerForTest(): void {
  for (const off of teardown) off()
  teardown = []
  audio = null
  loadedId = null
  errorsInARow = 0
  videoOpen = false
  snapshot = { queue: EMPTY_QUEUE, playing: false, positionSec: 0, durationSec: 0 }
}
