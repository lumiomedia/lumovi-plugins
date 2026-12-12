'use client'

import { useCallback, useEffect, useReducer, useRef, useState } from 'react'
import { channelKey, type M3uChannel } from './live-tv-data'
import { useSportRows } from './sport/home-rows/rows-feed'
import { currentResults } from './sport/results-controller'
import { rankedSources } from './sport/sport-day-model'
import { sourceChannel, type SportMatch } from './sport/sport-model'
import { getOverrides } from './sport/sport-store'
import { getTvSettings, useTvSettings } from './tv/tv-settings-store'
import { fallbackCandidates, initialStall, stallStep, type StallEvent, type StallState } from './stream-fallback'
import { searchChannels } from './index-client'
import { sourceName } from './channel-overrides'

/** Samma kanal i användarens andra spellistor, ur indexets sök över alla källor. */
async function sameChannelElsewhere(channel: M3uChannel): Promise<M3uChannel[]> {
  try {
    return await searchChannels(sourceName(channel), 40)
  } catch {
    return []
  }
}

const TICK_MS = 1_000

function sportSourcesFor(key: string, matches: SportMatch[], now: number): M3uChannel[] {
  const m = matches.find((x) => x.start <= now && now < x.stop && x.sources.some((s) => s.channelKey === key))
  return m ? rankedSources(m, getOverrides()).map(sourceChannel) : []
}

/**
 * Hackar kanalen om och om igen föreslås nästa källa (matchens andra kanaler,
 * sedan samma kanal i en annan variant). `target` visas av StreamFallbackPrompt;
 * bytet sker via `onSwitch`. Provade källor kommer ihåg så länge bytena kom
 * härifrån, så att två dåliga källor aldrig turas om.
 *
 * Inställningarna (`streamFallback`, `streamFallbackAfterS`) läses i stunden:
 * av = ingen fråga alls, och en ändring gäller nästa hack utan att spelaren
 * öppnas om. `autoSwitchS` går till StreamFallbackPrompt (0 = Aldrig).
 */
export function useStreamFallback(args: { channel: M3uChannel; pausedForCache: boolean; userPaused: boolean; channels: M3uChannel[]; onSwitch?: (c: M3uChannel) => void }) {
  const { channel, pausedForCache, userPaused, channels, onSwitch } = args
  const key = channelKey(channel)
  const rows = useSportRows()
  const settings = useTvSettings()
  const [state, dispatch] = useReducer((s: { st: StallState; hit: number }, e: StallEvent) => {
    const r = stallStep(s.st, e)
    return { st: r.state, hit: r.trigger ? s.hit + 1 : s.hit }
  }, { st: initialStall, hit: 0 })
  const [target, setTarget] = useState<M3uChannel | null>(null)
  const tried = useRef(new Set<string>())
  const viaFallback = useRef(false)

  // Ny kanal = ny start. Byttes den av användaren glöms de provade källorna.
  useEffect(() => {
    if (!viaFallback.current) tried.current = new Set()
    viaFallback.current = false
    setTarget(null)
    dispatch({ type: 'start', at: Date.now() })
  }, [key])

  useEffect(() => { if (!userPaused) dispatch({ type: 'cache', paused: pausedForCache, at: Date.now() }) }, [pausedForCache, userPaused])

  const stalled = pausedForCache && !userPaused
  useEffect(() => {
    if (!stalled) return
    const t = setInterval(() => dispatch({ type: 'tick', at: Date.now() }), TICK_MS)
    return () => clearInterval(t)
  }, [stalled])

  /**
   * Nästa källa att prova: den egna listan först (synkront), annars samma
   * kanal i en annan spellista (ett sökanrop). Null = inget att byta till.
   */
  const latest = useRef({ channel, channels, key, matches: rows.matches })
  latest.current = { channel, channels, key, matches: rows.matches }
  const localContext = useCallback(() => {
    const { channel: ch, channels: list, key: k, matches: rowMatches } = latest.current
    const matches = [...(currentResults()?.merged() ?? []), ...rowMatches]
    return { ch, k, ctx: { sportSources: sportSourcesFor(k, matches, Date.now()), channels: list, tried: tried.current } }
  }, [])
  const findNext = useCallback(async (): Promise<M3uChannel | null> => {
    const { ch, k, ctx } = localContext()
    const local = fallbackCandidates(ch, ctx)[0]
    if (local) return local
    const elsewhere = await sameChannelElsewhere(ch)
    if (latest.current.key !== k) return null
    return fallbackCandidates(ch, { ...ctx, elsewhere })[0] ?? null
  }, [localContext])

  useEffect(() => {
    if (state.hit === 0 || !onSwitch || !getTvSettings().streamFallback) return
    // Den egna listan svarar direkt; bara utan träff där frågas indexet.
    const { ch, ctx } = localContext()
    const local = fallbackCandidates(ch, ctx)[0]
    if (local) { setTarget(local); return }
    let live = true
    void findNext().then((next) => { if (live && next) setTarget(next) })
    return () => { live = false }
    // Bara när en ny utlösning kommer; övriga beroenden läses i stunden.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.hit])

  const switchTo = useCallback((next: M3uChannel) => {
    if (!onSwitch) return
    tried.current.add(key)
    viaFallback.current = true
    setTarget(null)
    onSwitch(next)
  }, [onSwitch, key])
  const switchNow = useCallback(() => { if (target) switchTo(target) }, [target, switchTo])
  const stay = useCallback(() => setTarget(null), [])
  // Stängs förslaget av medan det visas försvinner det.
  return { target: settings.streamFallback ? target : null, autoSwitchS: settings.streamFallbackAfterS, switchNow, stay, hits: state.hit, findNext, switchTo }
}
