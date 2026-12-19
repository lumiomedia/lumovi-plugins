import { useSyncExternalStore } from 'react'

/**
 * MUSIKENS NAVIGERING (egen sidomeny, Jerry 2026-12-14).
 *
 * Ramen (rälsen/flikraden) och sidan är två skilda React-träd som värden ritar
 * var för sig, men samma pluginbunt — så de delar den här lilla butiken.
 * `seq` ökar vid varje val, också av samma sektion: sidan tömmer då sin stack
 * av undersidor (ett tryck på Album när en albumsida står öppen går till listan).
 * `from` är sidan man kom ifrån (Live TV), så Tillbaka hittar hem.
 */

export const MUSIC_SECTIONS = ['home', 'search', 'stats', 'albums', 'artists', 'songs', 'playlists', 'radio', 'downloads', 'audio', 'sources', 'layout'] as const
export type MusicSection = (typeof MUSIC_SECTIONS)[number]

export interface MusicNav { section: MusicSection; from: string | null; seq: number }

const INITIAL: MusicNav = { section: 'home', from: null, seq: 0 }
let state: MusicNav = INITIAL
const listeners = new Set<() => void>()
const queueListeners = new Set<() => void>()
const notify = () => { for (const l of listeners) l() }

export const isMusicSection = (v: unknown): v is MusicSection => typeof v === 'string' && (MUSIC_SECTIONS as readonly string[]).includes(v)

export function getMusicNav(): MusicNav { return state }

export function setMusicSection(section: MusicSection): void {
  state = { ...state, section, seq: state.seq + 1 }
  notify()
}

export function setMusicFrom(from: string | null): void {
  if (state.from === from) return
  state = { ...state, from }
  notify()
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export function useMusicNav(): MusicNav { return useSyncExternalStore(subscribe, getMusicNav, getMusicNav) }

/** Ramens Kö: sidan öppnar Spelas nu med kön. */
export function requestMusicQueue(): void { for (const l of queueListeners) l() }
export function onMusicQueueRequest(cb: () => void): () => void {
  queueListeners.add(cb)
  return () => { queueListeners.delete(cb) }
}

/**
 * MENYNS TILLBAKA GÅR ETT STEG (Jerry 2026-12-15: ingen egen Tillbaka-knapp på
 * undersidorna). Sidan anmäler hur många undersidor som står öppna; med någon
 * öppen stänger menyns Tillbaka den översta, annars lämnar den Musik.
 */
let subDepth = 0
const subBackListeners = new Set<() => void>()
export function setMusicSubDepth(n: number): void { subDepth = n }
export function getMusicSubDepth(): number { return subDepth }
export function requestMusicSubBack(): void { for (const l of subBackListeners) l() }
export function onMusicSubBack(cb: () => void): () => void {
  subBackListeners.add(cb)
  return () => { subBackListeners.delete(cb) }
}

/**
 * En Spela-knapp på skrivbordet (utvalt album, albumsidan) öppnar Spelas nu i
 * coverflow-läget (Jerry 2026-12-15); minispelaren syns först när man lämnar
 * den vyn.
 */
const nowPlayingListeners = new Set<(fromRail: boolean) => void>()
/** `fromRail`: menyns Spelas-post — öppnar på alla plattformar och lägger fokus i spelaren (Jerry 2026-12-17: "händer inget när jag trycker"). */
export function requestNowPlaying(fromRail = false): void { for (const l of nowPlayingListeners) l(fromRail) }
export function onNowPlayingRequest(cb: (fromRail: boolean) => void): () => void {
  nowPlayingListeners.add(cb)
  return () => { nowPlayingListeners.delete(cb) }
}

/**
 * Står musikens egen meny runt sidan just nu? (Ramen anmäler sig vid
 * montering.) Bara då flyttar sök och källor ut ur hemmets rubrikrad — i en
 * äldre app utan ramstöd står hemmet som förut.
 */
let frameActive = false
const frameListeners = new Set<() => void>()
export function setMusicFrameActive(on: boolean): void {
  if (frameActive === on) return
  frameActive = on
  for (const l of frameListeners) l()
}
const getFrameActive = () => frameActive
function subscribeFrame(cb: () => void): () => void {
  frameListeners.add(cb)
  return () => { frameListeners.delete(cb) }
}
export function useMusicFrameActive(): boolean { return useSyncExternalStore(subscribeFrame, getFrameActive, getFrameActive) }

/** Står en undersida (album, artist, spellista) överst? Menyn markerar då ingen post (Jerry 2026-12-18). */
let subPageOpen = false
const subPageListeners = new Set<() => void>()
export function setMusicSubPageOpen(on: boolean): void {
  if (subPageOpen === on) return
  subPageOpen = on
  for (const l of subPageListeners) l()
}
const getSubPageOpen = () => subPageOpen
function subscribeSubPage(cb: () => void): () => void {
  subPageListeners.add(cb)
  return () => { subPageListeners.delete(cb) }
}
export function useMusicSubPageOpen(): boolean { return useSyncExternalStore(subscribeSubPage, getSubPageOpen, getSubPageOpen) }

/** Är Spelas nu öppen? Menyn markerar då Spelas i stället för sidan under (Jerry 2026-12-18). */
let npOpen = false
const npOpenListeners = new Set<() => void>()
export function setNowPlayingOpen(on: boolean): void {
  if (npOpen === on) return
  npOpen = on
  for (const l of npOpenListeners) l()
}
const getNpOpen = () => npOpen
function subscribeNpOpen(cb: () => void): () => void {
  npOpenListeners.add(cb)
  return () => { npOpenListeners.delete(cb) }
}
export function useNowPlayingOpen(): boolean { return useSyncExternalStore(subscribeNpOpen, getNpOpen, getNpOpen) }

export function _resetMusicNavForTest(): void { state = INITIAL; frameActive = false; subDepth = 0; npOpen = false; subPageOpen = false; queuePageOpen = false; notify(); for (const l of frameListeners) l(); for (const l of npOpenListeners) l(); for (const l of subPageListeners) l() }

/**
 * KÖN ÄR EN EGEN SIDA (Jerry 2026-12-19: "Kö ska bli aktivt i menyn, du ska vara
 * kvar där"). Sidan anmäler när kösidan står överst, så menyn kan markera Kö.
 */
let queuePageOpen = false
const queuePageListeners = new Set<() => void>()
export function setMusicQueuePageOpen(open: boolean): void {
  if (queuePageOpen === open) return
  queuePageOpen = open
  for (const l of queuePageListeners) l()
}
const subscribeQueuePage = (cb: () => void) => { queuePageListeners.add(cb); return () => { queuePageListeners.delete(cb) } }
const getQueuePageOpen = () => queuePageOpen
export function useMusicQueuePageOpen(): boolean { return useSyncExternalStore(subscribeQueuePage, getQueuePageOpen, getQueuePageOpen) }
