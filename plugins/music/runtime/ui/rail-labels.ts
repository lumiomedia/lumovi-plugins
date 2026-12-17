import { jsonStore } from '../library/store-util'

/**
 * NAMNEN I MUSIKENS SIDOMENY (Jerry 2026-12-17: "dölj namnen tills man står
 * på en", samma val som Live TV:s meny). `focus` = bara på posten med fokus
 * (standard), `always` = alla, `off` = bara ikoner. Namnen tar sin plats i
 * läget `focus`, så menyn hoppar inte när fokus flyttas.
 */
export type RailLabelMode = 'focus' | 'always' | 'off'
export const RAIL_LABEL_MODES: RailLabelMode[] = ['focus', 'always', 'off']
const store = jsonStore<RailLabelMode>('music_rail_labels_v1', 'focus', (v): v is RailLabelMode => v === 'focus' || v === 'always' || v === 'off')
export const getRailLabelMode = store.read
export const setRailLabelMode = store.write
export const useRailLabelMode = store.use

/**
 * DOLD SIDOMENY PÅ TV (Jerry 2026-12-17: "setting att dölja rail, och att den
 * kommer fram snyggt när man går till sidan" — som Live TV:s val). Av som
 * förval. På: menyn ligger utanför vänsterkanten, sidan får hela bredden, och
 * vänster vid sidans kant låter den glida fram.
 */
const hiddenStore = jsonStore<boolean>('music_rail_hidden_v1', false, (v): v is boolean => typeof v === 'boolean')
export const getRailHidden = hiddenStore.read
export const setRailHidden = hiddenStore.write
export const useRailHidden = hiddenStore.use
