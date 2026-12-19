import { mountScrobbler } from '../scrobble/scrobbler'
import { statsTarget } from '../library/play-stats'
import { activeTargets } from '../scrobble/targets'
import { mountRadioRefill } from '../player/radio'
import { mountMusicWidget } from '../widget/music-widget'
import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import { requestOpenBrowsePage, useTvMode } from '@/lib/plugin-sdk'
import { TV } from '../../../_shared/tv-kit/tv-ui'
import { MUSIC_PAGE_ID } from '../ids'
import { getPlayerSnapshot, musicPlayer, usePlayerField } from '../player/engine'
import { resumeParty } from '../party/party-controller'
import { CornerSign, useCornerSlot } from './corner-sign'
import { MiniPlayer, PHONE_BOTTOM_INSET } from './mini-player'
import { useMusicPageOpen } from './page-presence'
import { useMiniIdle } from './mini-idle'

/** Värdens telefongräns (TV_SCENE_PHONE_PX): kortaste sidan under 640 css-px. */
const PHONE_PX = 640
/** Ovanför Live TV:s flikrad när den syns, annars ovanför skärmkanten. */
const PHONE_PLACEMENT_CSS = `[data-music-global-mini-phone]{bottom:calc(8px + ${PHONE_BOTTOM_INSET})}`

/**
 * Mini-spelaren utanför musiksidan (skärm 13, "följer med i hela appen").
 * Monteras som bootstrap, så den lever så länge pluginet är på:
 * - skrivbord: pillen nere till höger, med knappar;
 * - telefon: kortet ovanför Live TV:s flikrad när den syns
 *   (`--lumio-phone-tab-bar`), annars ovanför skärmkanten;
 * - TV: skylten på klockans plats (corner-sign.tsx) där sidan har en klocka —
 *   ▴ till toppmenyn, ▸ förbi sista posten. På sidor utan klocka en tyst skylt
 *   utan fokusstopp nere till höger: fjärrens fokus är geometriskt, och ett
 *   fast element i hörnet hade dykt upp som mål från varje sida.
 * Döljs medan musiksidan är öppen (den har sin egen) och medan en video spelar.
 *
 * Avmonteras den har pluginet stängts av: då tystnar musiken och kön töms.
 */
export function GlobalMiniPlayer() {
  useEffect(() => () => musicPlayer.stop(), [])
  // En fest som var öppen före omladdningen: TV:ns ström tas upp igen, annars
  // stänger värden rummet efter 90 s.
  useEffect(() => { void resumeParty() }, [])
  // Radion fylls på så länge pluginet är på (bootstrapen lever med appen).
  useEffect(() => mountRadioRefill(), [])
  // Hemskärmswidgeten på Android följer spelaren lika länge.
  useEffect(() => mountMusicWidget(), [])
  // ... och uppspelningar anmäls (egen server, ListenBrainz) med samma livslängd.
  useEffect(() => mountScrobbler(async () => [statsTarget, ...(await activeTargets())]), [])
  const isTv = useTvMode()
  const phone = usePhoneViewport() && !isTv
  const pageOpen = useMusicPageOpen()
  const videoOpen = useVideoOpen()
  const hasCurrent = usePlayerField((p) => p.queue.current !== null)
  /*
    BARA NÄR DET SPELAR (Jerry 2026-12-16: "är låten pausad och man lämnar, ska
    inte minispelaren visas på andra ställen"). Lämnar man Musik med låten
    pausad syns ingen spelare i resten av appen. Spelade den när man gick står
    spelaren kvar också efter en paus härifrån — annars försvann den i samma
    tryck och gick inte att starta igen.
  */
  const playing = usePlayerField((p) => p.playing)
  const [wanted, setWanted] = useState(false)
  const wasOpen = useRef(pageOpen)
  useEffect(() => {
    if (wasOpen.current && !pageOpen) setWanted(getPlayerSnapshot().playing)
    wasOpen.current = pageOpen
  }, [pageOpen])
  useEffect(() => { if (playing) setWanted(true) }, [playing])
  /*
    Pausad härifrån: efter en stund (Inställningar → Ljud, 5 min som förval) lämnar spelaren plats åt klockan igen.
    VÄGGKLOCKAN RÄKNAR (Jerry 2026-12-19: "byter ej till klockan efter en stund"). En timer står still medan
    Macen sover och släpar i ett fönster i bakgrunden, så pausens tidpunkt jämförs med klockan var 15:e sekund
    och så fort fönstret syns igen.
  */
  const idleMin = useMiniIdle()
  useEffect(() => {
    if (playing || !wanted || pageOpen || idleMin === 0) return
    const since = Date.now()
    const check = () => { if (Date.now() - since >= idleMin * 60_000) setWanted(false) }
    const tick = window.setInterval(check, 15_000)
    document.addEventListener('visibilitychange', check)
    window.addEventListener('focus', check)
    return () => { window.clearInterval(tick); document.removeEventListener('visibilitychange', check); window.removeEventListener('focus', check) }
  }, [playing, wanted, pageOpen, idleMin])
  const shown = hasCurrent && !pageOpen && !videoOpen && wanted
  // TV och skrivbord: sidor med klocka lånar ut hörnet uppe till höger, och
  // skylten bor BARA där (Jerry 2026-12-14: "enda stället minispelaren ska
  // synas på är där klockan finns"). Telefonen har ingen klocka: kortet.
  const cornerSlot = useCornerSlot(!phone && shown)
  if (!shown || typeof document === 'undefined') return null
  const open = () => requestOpenBrowsePage({ pageId: MUSIC_PAGE_ID, params: { np: '1' } })

  if (!phone) return cornerSlot ? <CornerSign slot={cornerSlot} /> : null
  return createPortal(
    <div data-testid="music-global-mini" data-music-global-mini-phone="" style={{ position: 'fixed', left: 8, right: 8, zIndex: 60, color: TV.text, fontFamily: TV.font }}>
      <style>{PHONE_PLACEMENT_CSS}</style>
      <MiniPlayer platform="phone" onOpen={open} inline />
    </div>,
    document.body,
  )
}

function usePhoneViewport(): boolean {
  const read = () => typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < PHONE_PX
  const [phone, setPhone] = useState(read)
  useEffect(() => {
    const onResize = () => setPhone(read())
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return phone
}

/** Kärnans spelare sätter `data-has-player-open` på <html>; Live TV/mpv skickar `lumio-player-open`. */
let eventVideoOpen = false
function subscribeVideo(cb: () => void): () => void {
  if (typeof document === 'undefined') return () => {}
  const onEvent = (e: Event) => { eventVideoOpen = Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open); cb() }
  window.addEventListener('lumio-player-open', onEvent)
  const obs = typeof MutationObserver !== 'undefined' ? new MutationObserver(cb) : null
  obs?.observe(document.documentElement, { attributes: true, attributeFilter: ['data-has-player-open'] })
  return () => { window.removeEventListener('lumio-player-open', onEvent); obs?.disconnect() }
}
function useVideoOpen(): boolean {
  return useSyncExternalStore(
    subscribeVideo,
    () => eventVideoOpen || (typeof document !== 'undefined' && document.documentElement.hasAttribute('data-has-player-open')),
    () => false,
  )
}
