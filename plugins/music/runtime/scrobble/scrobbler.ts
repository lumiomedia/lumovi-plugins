import type { Track } from '../model'
import { isIncognito } from '../incognito'
import { getPlayerSnapshot, onPlayerChanged } from '../player/engine'

/**
 * SCROBBLING (M2, spec §3.4). En uppspelning anmäls två gånger: "spelas nu"
 * när låten startar och "spelad" när den räknas — Last.fm:s regel, som också
 * ListenBrainz och Subsonic-servrar följer: låten är längre än 30 s och
 * hälften av den, eller 4 minuter, har HÖRTS. Att spola fram är inte att lyssna.
 *
 * Inkognito: ingenting anmäls, varken "spelas nu" eller "spelad".
 */
export interface ScrobbleTarget {
  id: string
  nowPlaying(track: Track, startedAtMs: number): Promise<void>
  played(track: Track, startedAtMs: number): Promise<void>
}

const MIN_LENGTH_SEC = 30
const FOUR_MINUTES_SEC = 240
/** Större hopp än så mellan två positioner är en spolning, inte lyssning. */
const MAX_STEP_SEC = 2.5
/** Positionen tillbaka nära noll efter att låten hörts en bit = omstart. */
const RESTART_BELOW_SEC = 1.5
const RESTART_AFTER_SEC = 5

export function scrobbleDue(durationSec: number | undefined, listenedSec: number): boolean {
  if (!durationSec || durationSec <= MIN_LENGTH_SEC) return false
  return listenedSec >= Math.min(durationSec / 2, FOUR_MINUTES_SEC)
}

const keyOf = (t: Track) => `${t.sourceId}:${t.id}`

interface Play { key: string; track: Track; startedAtMs: number; listenedSec: number; lastPos: number; reported: boolean }

/** Följ spelaren och anmäl till målen. Returnerar avstängaren. */
export function mountScrobbler(targets: () => ScrobbleTarget[] | Promise<ScrobbleTarget[]>, now: () => number = Date.now): () => void {
  // Ett mål som inte svarar, eller en mållista som inte går att hämta, stoppar inget.
  const each = (run: (t: ScrobbleTarget) => Promise<void>) => {
    void Promise.resolve().then(targets).then((list) => { for (const t of list) void run(t).catch(() => {}) }).catch(() => {})
  }
  let play: Play | null = null

  const begin = (track: Track, pos: number) => {
    play = { key: keyOf(track), track, startedAtMs: now(), listenedSec: 0, lastPos: pos, reported: false }
    if (isIncognito()) return
    const started = play.startedAtMs
    each((t) => t.nowPlaying(track, started))
  }

  const check = () => {
    const s = getPlayerSnapshot()
    const current = s.queue.current
    if (!current) { play = null; return }
    const pos = s.positionSec
    if (!play || play.key !== keyOf(current)) { begin(current, pos); return }
    // Samma låt från början igen (Upprepa en, eller Föregående): en ny uppspelning.
    // Mätt i LYSSNAD tid, inte i positionen: direkt efter ett låtbyte kan
    // positionen vara den förra låtens, och den ska inte se ut som en omstart.
    if (pos < RESTART_BELOW_SEC && play.lastPos > RESTART_AFTER_SEC && play.listenedSec > RESTART_AFTER_SEC) { begin(current, pos); return }
    const step = pos - play.lastPos
    if (step > 0 && step <= MAX_STEP_SEC) play.listenedSec += step
    play.lastPos = pos
    if (play.reported || !scrobbleDue(s.durationSec || current.durationSec, play.listenedSec)) return
    play.reported = true
    if (isIncognito()) return
    const { track, startedAtMs } = play
    each((t) => t.played(track, startedAtMs))
  }

  const off = onPlayerChanged(check)
  check()
  return off
}
