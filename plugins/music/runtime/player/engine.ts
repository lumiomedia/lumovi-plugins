import { offlineUrlFor } from '../offline/music-offline'
import { useSyncExternalStore } from 'react'
import { getScopedStorageItem, onProfileChanged, setScopedStorageItem } from '@/lib/plugin-sdk'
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
  transition: Transition
  sleep: SleepState
  /** Musikens egen volym, 0–1 (sparas per profil). Toningen mellan låtar räknas inom den. */
  volume: number
}

/** Övergången mellan låtar (skärm 10). Sparas per profil. */
export type Transition = 'none' | 'crossfade' | 'smart' | 'gapless'
export type SleepMode = 'off' | '15' | '30' | '60' | 'track'
export interface SleepState { mode: SleepMode; /** ms-tid då musiken pausas (minutlägena). */ endsAt?: number }

const TRANSITION_KEY = 'music_transition_v1'
const VOLUME_KEY = 'music_volume_v1'

function storedVolume(): number {
  try {
    const raw = getScopedStorageItem(VOLUME_KEY)
    const v = raw === null ? 1 : Number(raw)
    return Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 1
  } catch { return 1 }
}
const TRANSITIONS: Transition[] = ['none', 'crossfade', 'smart', 'gapless']
const CROSSFADE_SEC = 4
const SMART_FADE_SEC = 6
/** Så långt före slutet laddas nästa låt (gapless och smart mix). */
const PRELOAD_SEC = 20
const FADE_STEP_MS = 100

function storedTransition(): Transition {
  try {
    const v = getScopedStorageItem(TRANSITION_KEY) as Transition | null
    return v && TRANSITIONS.includes(v) ? v : 'none'
  } catch { return 'none' }
}

/**
 * Hur många sekunder två låtar ska tona i varandra. Smart mix: låtar i följd
 * från samma skiva (liveskivor, ihopmixade album) spelas utan glapp och utan
 * toning; mellan olika skivor tonas det.
 */
export function fadeSecondsFor(mode: Transition, current: Track, next: Track): number {
  if (mode === 'crossfade') return CROSSFADE_SEC
  if (mode !== 'smart') return 0
  const sameAlbum = !!current.albumId && current.albumId === next.albumId && current.sourceId === next.sourceId
  const inOrder = current.track !== undefined && next.track === current.track + 1
  return sameAlbum && inOrder ? 0 : SMART_FADE_SEC
}

const MAX_ERRORS_IN_A_ROW = 3
const RESTART_THRESHOLD_SEC = 3

const initialSnapshot = (): PlayerSnapshot => ({ queue: EMPTY_QUEUE, playing: false, positionSec: 0, durationSec: 0, transition: storedTransition(), sleep: { mode: 'off' }, volume: storedVolume() })
let snapshot: PlayerSnapshot = initialSnapshot()
const listeners = new Set<() => void>()
let audio: HTMLAudioElement | null = null
/** Det andra elementet: nästa låt laddas här i förväg, eller den gamla tonas ut. */
let spare: HTMLAudioElement | null = null
/** Låten som ligger laddad i `spare` (nyckel), när den är förberedd. */
let spareId: string | null = null
let fade: { from: HTMLAudioElement; timer: ReturnType<typeof setInterval> } | null = null
let sleepTimer: ReturnType<typeof setTimeout> | null = null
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

/**
 * Spelaren behöver inte nätet mer: inget ljud är laddat, eller allt som är
 * laddat (låten som spelas och nästa, förberedd) är buffrat till slutet.
 */
export function isStreamSettled(): boolean {
  for (const a of [audio, spare]) {
    if (!a || !a.src) continue
    const d = a.duration
    const b = a.buffered
    if (!Number.isFinite(d) || d <= 0 || !b || b.length === 0 || b.end(b.length - 1) < d - 1) return false
  }
  return true
}

export function streamFor(track: Track): string | null {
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

function wire(a: HTMLAudioElement): HTMLAudioElement {
  a.preload = 'auto'
  // Bara det spelande elementet styr tillståndet; det som tonas ut eller
  // ligger förberett är tyst för resten av appen.
  a.addEventListener('playing', () => { if (a !== audio) return; errorsInARow = 0; set({ playing: true, error: undefined }) })
  a.addEventListener('pause', () => { if (a === audio) set({ playing: false }) })
  a.addEventListener('timeupdate', () => { if (a !== audio) return; set({ positionSec: a.currentTime || 0 }); maybeTransition(a) })
  a.addEventListener('durationchange', () => { if (a === audio) set({ durationSec: Number.isFinite(a.duration) ? a.duration : 0 }) })
  a.addEventListener('ended', () => {
    if (a !== audio) return
    if (snapshot.sleep.mode === 'track') {
      clearSleep()
      set({ playing: false, sleep: { mode: 'off' } })
      return
    }
    if (snapshot.queue.repeat === 'one' && snapshot.queue.current) {
      a.currentTime = 0
      void safePlay()
      return
    }
    apply({ type: 'ended' })
  })
  a.addEventListener('error', () => {
    if (a === spare) { spareId = null; return }
    if (a === audio && a.src) failCurrent()
  })
  return a
}

function el(): HTMLAudioElement {
  if (audio) return audio
  audio = wire(audioFactory())
  try { audio.volume = snapshot.volume } catch { /* iOS: volymen är skrivskyddad */ }
  installGuards()
  return audio
}

function spareEl(): HTMLAudioElement {
  if (!spare) spare = wire(audioFactory())
  return spare
}

/** Låten som kommer efter den aktuella när den tar slut (null = ingen). */
function upcoming(): Track | null {
  const q = snapshot.queue
  if (!q.current || q.repeat === 'one') return null
  if (q.upNext.length > 0) return q.upNext[0]!
  if (q.repeat === 'all' && q.history.length > 0) return q.history[0]!
  return null
}

/** Förbered nästa låt i reservelementet (inget spelas). */
function prepare(next: Track): HTMLAudioElement | null {
  const key = trackKey(next)
  if (spareId === key && spare) return spare
  const url = streamFor(next)
  if (!url) return null
  const b = spareEl()
  b.src = url
  b.currentTime = 0
  spareId = key
  return b
}

function maybeTransition(a: HTMLAudioElement): void {
  const mode = snapshot.transition
  if (mode === 'none' || fade || snapshot.sleep.mode === 'track') return
  const current = snapshot.queue.current
  const next = upcoming()
  if (!current || !next || trackKey(next) === trackKey(current)) return
  const total = Number.isFinite(a.duration) && a.duration > 0 ? a.duration : current.durationSec ?? 0
  if (total <= 0) return
  const remaining = total - (a.currentTime || 0)
  const fadeSec = fadeSecondsFor(mode, current, next)
  if (fadeSec > 0 && remaining <= fadeSec && total > fadeSec * 3) { startCrossfade(next, fadeSec); return }
  if (remaining <= PRELOAD_SEC) prepare(next)
}

function startCrossfade(next: Track, fadeSec: number): void {
  const incoming = prepare(next)
  if (!incoming || !audio) return
  const outgoing = audio
  try { incoming.volume = 0 } catch { /* skrivskyddad */ }
  // Byt först, spela sedan: 'playing' från det nya elementet ska räknas.
  audio = incoming
  spare = outgoing
  spareId = null
  loadedId = trackKey(next)
  set({ queue: queueReducer(snapshot.queue, { type: 'ended' }), positionSec: 0, durationSec: next.durationSec ?? 0 })
  void safePlay()
  const started = Date.now()
  const timer = setInterval(() => {
    const p = Math.min(1, (Date.now() - started) / (fadeSec * 1000))
    try { incoming.volume = p * snapshot.volume; outgoing.volume = (1 - p) * snapshot.volume } catch { /* iOS: volymen är skrivskyddad, bytet blir direkt */ }
    if (p >= 1) finishFade()
  }, FADE_STEP_MS)
  fade = { from: outgoing, timer }
}

/** Avsluta en pågående toning direkt: den gamla låten tystnar. */
function finishFade(): void {
  if (!fade) return
  clearInterval(fade.timer)
  const old = fade.from
  fade = null
  old.pause()
  old.removeAttribute('src')
  old.load()
  try { old.volume = snapshot.volume } catch { /* skrivskyddad */ }
  if (audio) try { audio.volume = snapshot.volume } catch { /* skrivskyddad */ }
}

function clearSleep(): void {
  if (sleepTimer) clearTimeout(sleepTimer)
  sleepTimer = null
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
  if (spare && spareId) { spare.removeAttribute('src'); spare.load(); spareId = null }
}

/** Källa + id: två Subsonic-servrar kan ha samma numeriska id. */
function trackKey(t: Track): string { return `${t.sourceId}:${t.id}` }

/** Åtgärder som flyttar markören i kön: samma låt igen ska spelas från början. */
const MOVES = new Set<QueueAction['type']>(['ended', 'next', 'prev', 'jumpTo'])

/** Ladda om bara när den aktuella låten bytts. */
function syncAudio(): void {
  const current = snapshot.queue.current
  if (!current) {
    if (loadedId) stopAudio()
    set({ playing: false, positionSec: 0, durationSec: 0 })
    return
  }
  if (trackKey(current) === loadedId) return
  // Förberedd i reservelementet (gapless, eller Nästa strax före slutet): byt element.
  if (spare && spareId === trackKey(current) && audio) {
    const old = audio
    audio = spare
    spare = old
    spareId = null
    old.pause()
    old.removeAttribute('src')
    old.load()
    loadedId = trackKey(current)
    try { audio.volume = snapshot.volume } catch { /* skrivskyddad */ }
    set({ positionSec: 0, durationSec: current.durationSec ?? 0 })
    void safePlay()
    return
  }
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
  finishFade()
  clearSleep()
  if (snapshot.sleep.mode !== 'off') set({ sleep: { mode: 'off' } })
  if (audio) stopAudio()
  errorsInARow = 0
  set({ queue: queueReducer(snapshot.queue, { type: 'clear' }), playing: false, positionSec: 0, durationSec: 0, error: undefined })
}

function apply(action: QueueAction): void {
  finishFade()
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
    finishFade()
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
  setTransition(mode: Transition): void {
    if (!TRANSITIONS.includes(mode)) return
    try { setScopedStorageItem(TRANSITION_KEY, mode) } catch { /* fullt: gäller sessionen ut */ }
    set({ transition: mode })
  },
  /** Sömntimern: minuter, när låten är slut, eller av. */
  setSleep(mode: SleepMode): void {
    clearSleep()
    if (mode === 'off' || mode === 'track') { set({ sleep: { mode } }); return }
    const ms = Number(mode) * 60_000
    set({ sleep: { mode, endsAt: Date.now() + ms } })
    sleepTimer = setTimeout(() => {
      sleepTimer = null
      musicPlayer.pause()
      set({ sleep: { mode: 'off' } })
    }, ms)
  },
  /** Musikens volym 0–1. Under en toning tar nästa steg i toningen den nya nivån. */
  setVolume(v: number): void {
    const volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : 1))
    if (volume === snapshot.volume) return
    try { setScopedStorageItem(VOLUME_KEY, String(volume)) } catch { /* fullt: gäller sessionen ut */ }
    set({ volume })
    if (!fade && audio) try { audio.volume = volume } catch { /* skrivskyddad */ }
  },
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
  if (fade) clearInterval(fade.timer)
  fade = null
  clearSleep()
  audio = null
  spare = null
  spareId = null
  loadedId = null
  errorsInARow = 0
  videoOpen = false
  snapshot = initialSnapshot()
}
