import { jsonStore } from '../library/store-util'

/**
 * Kortens animering på musikens sidor: appens blänk (förval), en vinylskiva
 * som glider ut ur omslaget, eller ingenting. Reglerna står i music-styles.tsx.
 */
export type CardFx = 'glare' | 'vinyl' | 'off'
export const CARD_FX: CardFx[] = ['glare', 'vinyl', 'off']
const store = jsonStore<CardFx>('music_card_fx_v1', 'glare', (v): v is CardFx => v === 'glare' || v === 'vinyl' || v === 'off')
export const getCardFx = store.read
export const setCardFx = store.write
export const useCardFx = store.use
