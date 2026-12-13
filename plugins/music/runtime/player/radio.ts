import type { Track } from '../model'
import { clientFor, listSources } from '../sources/source-store'
import { getPlayerSnapshot, musicPlayer, onPlayerChanged } from './engine'

/** Kön fylls på när så här få låtar återstår (spec §3.2). */
export const RADIO_REFILL_AT = 3
const RADIO_BATCH = 30

const keyOf = (t: Track) => `${t.sourceId}:${t.id}`

/**
 * Låtar som liknar `seed`, från låtens egen källa: serverns "liknande låtar",
 * annars artistens topplåtar, annars slumpade ur biblioteket. Aldrig fröet självt.
 */
async function songsLike(seed: Track, allowRandom: boolean): Promise<Track[]> {
  const src = listSources().find((s) => s.id === seed.sourceId)
  if (!src) return []
  const client = clientFor(src)
  let found = await client.similar(seed.id, RADIO_BATCH)
  if (found.length === 0 && seed.artist) found = await client.topSongs(seed.artist, RADIO_BATCH)
  if (found.length === 0 && allowRandom) found = await client.randomSongs(RADIO_BATCH)
  return found.filter((t) => keyOf(t) !== keyOf(seed))
}

/**
 * Starta en radio på en låt. `false` när servern inte har något att fylla på
 * med — då startas ingenting (en "radio" med en enda låt är ingen radio).
 */
export async function startRadio(seed: Track, contextLabel: string): Promise<boolean> {
  const rest = await songsLike(seed, true)
  if (rest.length === 0) return false
  const seen = new Set([keyOf(seed)])
  const unique = rest.filter((t) => (seen.has(keyOf(t)) ? false : (seen.add(keyOf(t)), true)))
  musicPlayer.playRadio([seed, ...unique], contextLabel)
  return true
}

/**
 * Håll en radio igång: när ≤ 3 låtar återstår hämtas fler, med kön sista låt
 * som frö. Ett frö som inte gav något nytt frågas inte om igen — annars hade
 * en server med få liknande låtar fått samma fråga vid varje tillståndsbyte.
 * Returnerar avstängaren (pluginet stängs av).
 */
export function mountRadioRefill(): () => void {
  let busy = false
  const dry = new Set<string>()
  const check = () => {
    const q = getPlayerSnapshot().queue
    if (!q.radio) { dry.clear(); return }
    if (busy || !q.current || q.upNext.length > RADIO_REFILL_AT) return
    const seed = q.upNext[q.upNext.length - 1] ?? q.current
    if (dry.has(keyOf(seed))) return
    busy = true
    const before = q.upNext.length
    void songsLike(seed, false).then((tracks) => {
      musicPlayer.dispatch({ type: 'appendRadio', tracks })
      if (getPlayerSnapshot().queue.upNext.length <= before) dry.add(keyOf(seed))
    }).catch(() => { dry.add(keyOf(seed)) }).finally(() => { busy = false; check() })
  }
  const off = onPlayerChanged(check)
  check()
  return off
}
