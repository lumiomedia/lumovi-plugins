import { jsonStore } from '../library/store-util'

/**
 * HUR LÄNGE SPELAREN STÅR KVAR EFTER EN PAUS, utanför Musik (Jerry 2026-12-16:
 * "om man pausar … så ska den efter 5 min (ha en setting där man kan ändra
 * detta) gå tillbaka till klockan"). Minuter; 0 = står kvar tills man stänger
 * den. Gäller spelaren i klockans hörn och telefonens kort i resten av appen.
 */
export const MINI_IDLE_CHOICES = [1, 5, 15, 30, 0] as const
export type MiniIdle = (typeof MINI_IDLE_CHOICES)[number]
const store = jsonStore<MiniIdle>('music_mini_idle_min_v1', 5, (v): v is MiniIdle => (MINI_IDLE_CHOICES as readonly unknown[]).includes(v))
export const getMiniIdle = store.read
export const setMiniIdle = store.write
export const useMiniIdle = store.use
