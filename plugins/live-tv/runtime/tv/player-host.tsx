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
  if (!keepAlive) {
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

const APP_ROOT_ID = 'root'

/**
 * Hålet för den nativa ytan utanför Live TV. I Live TV klipper skalet sin egen
 * bakgrund och `<main>`; här är det appens sidor som ligger över videon, så
 * appens rot klipps. (`data-native-surfaces`, som minispelaren sätter, gör
 * redan html/body och sidbakgrunden genomskinliga.)
 */
function useDetachedRootClip(active: boolean): void {
  const cutouts = useSurfaceCutouts()
  const holes = active ? cutouts.filter((cutout) => cutout.clipContent) : []
  const clip = holes.length > 0 ? cutoutClipPath(holes) : null
  useLayoutEffect(() => {
    const root = document.getElementById(APP_ROOT_ID)
    if (!root || !clip) return
    const before = { clip: root.style.clipPath, webkit: root.style.getPropertyValue('-webkit-clip-path') }
    root.style.clipPath = clip
    root.style.setProperty('-webkit-clip-path', clip)
    return () => {
      root.style.clipPath = before.clip
      if (before.webkit) root.style.setProperty('-webkit-clip-path', before.webkit)
      else root.style.removeProperty('-webkit-clip-path')
    }
  }, [clip])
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
  useDetachedRootClip(detached)
  useCloseOnAppPlayer(detached)
  if (!hosted) return null
  // Alltid samma plats och inget `key`: ägarbytet monterar inte om spelaren.
  const { Player, props } = hosted
  return <Player {...props} />
}
