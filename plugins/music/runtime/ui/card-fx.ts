import { createContext, useContext, useSyncExternalStore } from 'react'
import { jsonStore } from '../library/store-util'

/**
 * Kortens animering på musikens sidor: appens blänk (förval), en vinylskiva
 * som glider ut ur omslaget, ett kort som fälls ut med albumets uppgifter på
 * en glasyta, eller ingenting. Reglerna står i music-styles.tsx.
 *
 * Valet bärs av VARJE KORT (`data-fx`), inte av sidans rot: en rad på
 * startsidan kan ha sitt eget val (Jerry 2026-12-16: "card animation ska vara
 * per rad"), och då får förfäderns val inte slå igenom.
 */
export type CardFx = 'glare' | 'vinyl' | 'expand' | 'off'
export const CARD_FX: CardFx[] = ['glare', 'vinyl', 'expand', 'off']
/** Det en rad kan välja i stället för blänket (blänket är grunden och inget val, Jerry 2026-12-16). */
export const ROW_FX: CardFx[] = ['vinyl', 'expand', 'off']
export const isCardFx = (v: unknown): v is CardFx => v === 'glare' || v === 'vinyl' || v === 'expand' || v === 'off'
const store = jsonStore<CardFx>('music_card_fx_v1', 'glare', isCardFx)
export const getCardFx = store.read
export const setCardFx = store.write
export const useCardFx = store.use

/** Radens eget val; null = standardvalet. */
export const RowCardFx = createContext<CardFx | null>(null)
/** Animeringen som gäller här: radens, annars standardvalet. */
export function useCardFxHere(): CardFx {
  const row = useContext(RowCardFx)
  const standard = useCardFx()
  return row ?? standard
}

/*
  PÅ PEKSKÄRM FINNS INGEN HOVER (Jerry 2026-12-16: "expand, vhs etc gör inget …
  touch ska ju trigga dem"). Ett långtryck på kortet visar dess animering —
  skivan glider ut, eller kortet fälls ut — som appens egna radkort gör. Ett
  tryck någon annanstans stänger. Ett kort i taget, för hela sidan.
*/
let held: string | null = null
const heldListeners = new Set<() => void>()
const emitHeld = () => { for (const l of heldListeners) l() }
function onAnyPress(e: Event): void {
  const target = e.target as Element | null
  if (target?.closest?.('[data-fx-on="1"]')) return
  setHeldCard(null)
}
/** Så länge växer ett utfällt kort (panelens max-width-övergång, 340 ms i music-styles.tsx). */
export const EXPAND_SETTLE_MS = 360

/**
 * ETT UTFÄLLT KORT HAMNAR MITT I VYN (Jerry 2026-12-17: "öppnar utanför vyn
 * om det ligger på sidan"). Kortet växer åt höger; när det vuxit klart rullas
 * raden så att kortet står i mitten. Den lodräta rullningen rörs bara om
 * kortet ligger utanför bild (`block: 'nearest'`).
 */
export function centerExpandedCard(el: HTMLElement, stillThere: () => boolean = () => el.isConnected): void {
  setTimeout(() => {
    if (!stillThere()) return
    el.scrollIntoView?.({ behavior: 'smooth', block: 'nearest', inline: 'center' })
  }, EXPAND_SETTLE_MS)
}

export function setHeldCard(id: string | null): void {
  if (held === id) return
  held = id
  if (typeof document !== 'undefined') {
    document.removeEventListener('pointerdown', onAnyPress, true)
    if (id !== null) document.addEventListener('pointerdown', onAnyPress, true)
  }
  emitHeld()
}
export function useHeldCard(id: string): boolean {
  return useSyncExternalStore((cb) => { heldListeners.add(cb); return () => { heldListeners.delete(cb) } }, () => held === id, () => false)
}

/** Det hållna kortets id (eller null), för ytor som jämför själva. */
export function useHeldRaw(): string | null {
  return useSyncExternalStore((cb) => { heldListeners.add(cb); return () => { heldListeners.delete(cb) } }, () => held, () => null)
}
