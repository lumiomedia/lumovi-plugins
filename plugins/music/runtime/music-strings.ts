import { useCallback, useMemo } from 'react'
import { useLang } from '@/lib/plugin-sdk'

const EN = {
  music: 'Music',
}

type Table = Record<keyof typeof EN, string>

const SV: Table = {
  music: 'Musik',
}
const DE: Table = {
  music: 'Musik',
}
const FR: Table = {
  music: 'Musique',
}
const ES: Table = {
  music: 'Música',
}

const TABLES = { en: EN, sv: SV, de: DE, fr: FR, es: ES } as const
export type MusicStringKey = keyof typeof EN

function tableLang(lang: string | undefined): keyof typeof TABLES {
  const base = (lang ?? 'en').toLowerCase().slice(0, 2)
  return base in TABLES ? (base as keyof typeof TABLES) : 'en'
}

export function musicText(lang: string | undefined, key: MusicStringKey, vars?: Record<string, string | number>): string {
  let out: string = TABLES[tableLang(lang)][key] ?? EN[key]
  if (vars) for (const [name, value] of Object.entries(vars)) out = out.split(`{${name}}`).join(String(value))
  return out
}

/** `mt` är memoiserad per språk (samma skäl som Live TV:s `useTvText`). */
export function useMusicText() {
  const lang: string = useLang().lang
  const mt = useCallback((key: MusicStringKey, vars?: Record<string, string | number>) => musicText(lang, key, vars), [lang])
  return useMemo(() => ({ lang, mt }), [lang, mt])
}
