import { createContext, useContext } from 'react'
import { jsonStore } from '../library/store-util'

/**
 * RUTNÄTENS KOLUMNER (Jerry 2026-12-15: "inställning för hur många i rad",
 * "ska kunna sättas separat"). Varje rutnät — album, spellistor, artister —
 * minns sitt eget val. 0 = automatiskt (så många som ryms). Gäller
 * skrivbordet; TV och telefon har sina egna fasta rutnät.
 */
export const GRID_COLUMN_CHOICES = [0, 4, 5, 6, 7, 8, 9, 10] as const
export const GRID_KEYS = ['albums', 'playlists', 'artists'] as const
export type GridKey = (typeof GRID_KEYS)[number]
type Prefs = Partial<Record<GridKey, number>>

const valid = (n: unknown): n is number => typeof n === 'number' && (GRID_COLUMN_CHOICES as readonly number[]).includes(n)
const store = jsonStore<Prefs>('music_grid_cols_v2', {}, (v): v is Prefs => !!v && typeof v === 'object' && !Array.isArray(v))
const pick = (prefs: Prefs, key: GridKey): number => (valid(prefs[key]) ? prefs[key]! : 0)

export function getGridColumns(key: GridKey): number { return pick(store.read(), key) }
export function setGridColumns(key: GridKey, columns: number): void { store.write({ ...store.read(), [key]: valid(columns) ? columns : 0 }) }
export function useGridColumns(key: GridKey): number { return pick(store.use(), key) }

/** Sant inne i ett rutnät där kortet ska fylla sin kolumn i stället för att ha fast bredd. */
export const GridFluid = createContext(false)
export function useGridFluid(): boolean { return useContext(GridFluid) }
