import { jsonStore } from '../library/store-util'

/**
 * LÄGET SOM HELSKÄRMEN ÖPPNAS I (Jerry 2026-12-18: "cover ska vara standard,
 * inte split … eller borde finnas setting"). Förut mindes Spelas nu det senast
 * valda läget, så ett enda tryck på Delad gjorde Delad till förval för alltid.
 * `last` ger det gamla beteendet för den som vill ha det.
 */
export type NpStartMode = 'cover' | 'split' | 'lyrics' | 'last'
export const NP_START_MODES: NpStartMode[] = ['cover', 'split', 'lyrics', 'last']
const store = jsonStore<NpStartMode>('music_np_start_v1', 'cover', (v): v is NpStartMode => v === 'cover' || v === 'split' || v === 'lyrics' || v === 'last')
export const getNpStartMode = store.read
export const setNpStartMode = store.write
export const useNpStartMode = store.use
