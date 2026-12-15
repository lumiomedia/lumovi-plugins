import { createContext, useContext } from 'react'
import { jsonStore } from '../library/store-util'

/**
 * RUTNÄTENS KOLUMNER (Jerry 2026-12-15: "inställning för hur många i rad").
 * 0 = automatiskt (så många som ryms). Gäller skrivbordets rutnät: album,
 * spellistor, artistens album. TV och telefon har sina egna fasta rutnät.
 */
export const GRID_COLUMN_CHOICES = [0, 4, 5, 6, 7, 8, 9, 10] as const
const store = jsonStore<number>('music_grid_cols_v1', 0, (v): v is number => typeof v === 'number' && (GRID_COLUMN_CHOICES as readonly number[]).includes(v))
export const getGridColumns = store.read
export const setGridColumns = store.write
export const useGridColumns = store.use

/** Sant inne i ett rutnät där kortet ska fylla sin kolumn i stället för att ha fast bredd. */
export const GridFluid = createContext(false)
export function useGridFluid(): boolean { return useContext(GridFluid) }
