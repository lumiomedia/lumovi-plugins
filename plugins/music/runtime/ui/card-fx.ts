import { createContext, useContext } from 'react'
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
