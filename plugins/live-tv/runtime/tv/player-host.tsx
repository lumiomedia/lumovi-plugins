'use client'

import { useEffect, useLayoutEffect, useSyncExternalStore, type ComponentType } from 'react'
import { requestOpenBrowsePage } from '@/lib/plugin-sdk'
import { cutoutClipPath, useSurfaceCutouts } from './surface-cutouts'

/**
 * SPELARVÄRDEN — minispelaren lever kvar utanför Live TV (fas 2, Jerry
 * 2026-12-09: "betyder att jag ej kan lämna live tv fönstret, och browsa
 * appen helt").
 *
 * Kanalspelaren ritades förut av skalet, och skalet avmonteras när man går
 * till appens hem — då dog strömmen. Nu ritas den av värden, en bootstrap som
 * appen håller monterad hela tiden (`index.ts`). Skalet PUBLICERAR spelaren
 * (komponent + props) hit i stället för att rita den; samma element på samma
 * plats i värden betyder samma React-instans, så varken strömmen eller den
 * nativa ytan startar om när ägaren byts.
 *
 * Två ägare:
 * - `shell`: Live TV är öppen och styr allt, som förut.
 * - `detached`: skalet har avmonterats med minirutan igång. Värden byter då
 *   bara ut vägarna ut: ✕ stänger, tryck förstorar (öppnar Live TV, som
 *   adopterar spelaren och visar den i helskärm).
 *
 * Utan monterad värd (äldre app utan bootstraps, tester av skalet ensamt)
 * ritar skalet spelaren själv precis som förut.
 */

export type HostedPlayerProps = Record<string, unknown> & {
  mini?: boolean
  onClose: () => void
  onExpand?: () => void
  onMinimize?: () => void
}

export interface HostedPlayer {
  Player: ComponentType<HostedPlayerProps>
  props: HostedPlayerProps
  /** Begäran skalet spelar — skalet tar tillbaka den vid nästa montering. */
  request: unknown
  owner: 'shell' | 'detached'
  /** Sidan "förstora" ska öppna (Live TV eller Sport). */
  page: { pageId: string; params?: Record<string, string> }
}

let hosts = 0
let current: HostedPlayer | null = null
/** Satt av "förstora" utanför Live TV: skalet adopterar då i helskärm. */
let expandOnAdopt = false
const listeners = new Set<() => void>()

function emit(): void {
  for (const listener of listeners) listener()
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener)
  return () => { listeners.delete(listener) }
}

export function playerHostAvailable(): boolean {
  return hosts > 0
}

/** Skalet: rita i värden i stället för själv? Följer värdens montering. */
export function usePlayerHostAvailable(): boolean {
  return useSyncExternalStore(subscribe, playerHostAvailable, playerHostAvailable)
}

export function getHostedPlayer(): HostedPlayer | null {
  return current
}

/**
 * AVSTÄNGT tills appen kan rita videon OVANPÅ webbvyn (planerat 0.1.654).
 * Provat på telefon 2026-12-09 (0.26.8–0.26.9): den nativa ytan ligger under
 * webbvyn, så rutan behöver ett hål genom appens sidor. Hål i appens rot
 * gjorde hem-sidan svart; hål per element fladdrade vid rullning och raderna
 * läckte in över videon. Tills dess stänger spelaren när man lämnar Live TV,
 * som i 0.26.7.
 */
let detachSupported = false

/** Bara för tester. */
export function __setDetachSupportedForTests(value: boolean): void {
  detachSupported = value
}

/** Skalet publicerar sin spelare (eller `null` när inget spelar). */
export function publishShellPlayer(player: Omit<HostedPlayer, 'owner'> | null): void {
  if (player === null) {
    if (current?.owner !== 'shell') return
    current = null
  } else {
    current = { ...player, owner: 'shell' }
    expandOnAdopt = false
  }
  emit()
}

/**
 * Skalet avmonteras. Är en uppspelning igång och `keepAlive` sann (telefon)
 * lever den vidare som minirutan; annars stängs den.
 */
export function releaseShellPlayer(keepAlive: boolean): void {
  if (current?.owner !== 'shell') return
  if (!keepAlive || !detachSupported) {
    current = null
    emit()
    return
  }
  const page = current.page
  current = {
    ...current,
    owner: 'detached',
    props: {
      ...current.props,
      mini: true,
      onMinimize: undefined,
      onClose: closeDetached,
      onExpand: () => {
        expandOnAdopt = true
        requestOpenBrowsePage(page)
      },
    },
  }
  emit()
}

function closeDetached(): void {
  if (current?.owner !== 'detached') return
  current = null
  expandOnAdopt = false
  emit()
}

/**
 * Skalet monteras: finns en fristående minispelare tar skalet över den.
 * Ren läsning (körs i en `useState`-initierare, som StrictMode kör två
 * gånger) — själva ägarbytet sker när skalet publicerar sina props.
 */
export function peekDetachedPlayer(): { request: unknown; Player: ComponentType<HostedPlayerProps>; expand: boolean } | null {
  if (current?.owner !== 'detached') return null
  return { request: current.request, Player: current.Player, expand: expandOnAdopt }
}

/** Bara för tester. */
export function __resetPlayerHost(): void {
  current = null
  expandOnAdopt = false
  emit()
}

/** Ett element högre än så här klipps inte (se `holeTargets`). */
const MAX_CLIP_HEIGHT_VH = 1.2
/** Sidan laddar in innehåll under rutan utan att rulla: mät om då och då. */
const RECHECK_MS = 500

type Rect = { left: number; top: number; width: number; height: number }
type Hole = Rect & { radius: number }

/**
 * Vilka element under rutan som ska få hålet. Per punkt över rutan: det
 * yttersta elementet i träffkedjan som fortfarande är ungefär en skärm högt
 * (en rad, hjältebilden). Appens rot och andra höga lager klipps aldrig.
 */
export function holeTargets(hole: Rect, skip: Element | null): Element[] {
  const doc = document as Document & { elementsFromPoint?: (x: number, y: number) => Element[] }
  if (typeof doc.elementsFromPoint !== 'function') return []
  const maxHeight = window.innerHeight * MAX_CLIP_HEIGHT_VH
  const found = new Set<Element>()
  for (const fx of [0.02, 0.5, 0.98]) {
    for (const fy of [0.02, 0.5, 0.98]) {
      let picked: Element | null = null
      for (const el of doc.elementsFromPoint(hole.left + hole.width * fx, hole.top + hole.height * fy)) {
        if (skip?.contains(el)) continue
        if (el === document.documentElement || el === document.body) break
        if (el.getBoundingClientRect().height > maxHeight) break
        picked = el
      }
      if (picked) found.add(picked)
    }
  }
  return [...found]
}

/**
 * Hålet för den nativa ytan utanför Live TV. I Live TV klipper skalet sin egen
 * bakgrund och `<main>`; här är det appens sidor som ligger över videon.
 * (`data-native-surfaces`, som minispelaren sätter, gör redan html/body och
 * sidbakgrunden genomskinliga.)
 *
 * INTE appens rot (uppmätt på telefon 2026-12-09): med en clip-path på den
 * >5000 px höga roten slutade webbvyn rita bilderna — hem-sidan blev svart,
 * oavsett path() eller polygon(). Bara de små element som faktiskt ligger
 * under rutan får hålet, i sina egna koordinater, och mäts om vid rullning.
 */
function useDetachedHoleClips(active: boolean): void {
  const cutouts = useSurfaceCutouts()
  const holes: Hole[] = active ? cutouts.filter((cutout) => cutout.clipContent) : []
  const key = JSON.stringify(holes)
  useEffect(() => {
    const list: Hole[] = JSON.parse(key)
    if (list.length === 0 || typeof document === 'undefined') return
    const clipped = new Map<HTMLElement, { clip: string; webkit: string }>()
    const restore = (el: HTMLElement) => {
      const before = clipped.get(el)
      if (!before) return
      el.style.clipPath = before.clip
      if (before.webkit) el.style.setProperty('-webkit-clip-path', before.webkit)
      else el.style.removeProperty('-webkit-clip-path')
      clipped.delete(el)
    }
    let frame = 0
    const apply = () => {
      frame = 0
      const tile = document.querySelector('[data-testid="live-tv-mini"]')
      const next = new Map<HTMLElement, Hole[]>()
      for (const hole of list) {
        for (const el of holeTargets(hole, tile)) {
          if (!(el instanceof HTMLElement)) continue
          next.set(el, [...(next.get(el) ?? []), hole])
        }
      }
      for (const el of [...clipped.keys()]) if (!next.has(el)) restore(el)
      for (const [el, elHoles] of next) {
        if (!clipped.has(el)) clipped.set(el, { clip: el.style.clipPath, webkit: el.style.getPropertyValue('-webkit-clip-path') })
        const box = el.getBoundingClientRect()
        const clip = cutoutClipPath(elHoles.map((hole) => ({ ...hole, left: hole.left - box.left, top: hole.top - box.top })))
        if (el.style.clipPath !== clip) {
          el.style.clipPath = clip
          el.style.setProperty('-webkit-clip-path', clip)
        }
      }
    }
    const schedule = () => { if (!frame) frame = window.requestAnimationFrame(apply) }
    apply()
    window.addEventListener('scroll', schedule, { capture: true, passive: true })
    window.addEventListener('resize', schedule)
    const timer = window.setInterval(schedule, RECHECK_MS)
    return () => {
      window.removeEventListener('scroll', schedule, { capture: true })
      window.removeEventListener('resize', schedule)
      window.clearInterval(timer)
      if (frame) window.cancelAnimationFrame(frame)
      for (const el of [...clipped.keys()]) restore(el)
    }
  }, [key])
}

/**
 * Appens egen spelare (film, serie) tar hela skärmen och sätter
 * `html.mpv-playing` — minirutan får inte spela under den.
 */
function useCloseOnAppPlayer(active: boolean): void {
  useEffect(() => {
    if (!active || typeof MutationObserver === 'undefined') return
    const html = document.documentElement
    const check = () => { if (html.classList.contains('mpv-playing')) closeDetached() }
    check()
    const observer = new MutationObserver(check)
    observer.observe(html, { attributes: true, attributeFilter: ['class'] })
    return () => observer.disconnect()
  }, [active])
}

export function LiveTvPlayerHost() {
  useLayoutEffect(() => {
    hosts += 1
    emit()
    return () => {
      hosts -= 1
      emit()
    }
  }, [])
  const hosted = useSyncExternalStore(subscribe, getHostedPlayer, getHostedPlayer)
  const detached = hosted?.owner === 'detached'
  useDetachedHoleClips(detached)
  useCloseOnAppPlayer(detached)
  if (!hosted) return null
  // Alltid samma plats och inget `key`: ägarbytet monterar inte om spelaren.
  const { Player, props } = hosted
  return <Player {...props} />
}
