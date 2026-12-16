import { MUSIC_PLUGIN_ID } from '../ids'
import { musicText } from '../music-strings'
import { MusicAppHomeRow } from './app-home-row'
import { loadRowChoices, rowChoices } from './row-data'

const LANGS = ['en', 'sv', 'de', 'fr', 'es'] as const
type Text = Record<(typeof LANGS)[number], string>
const every = (make: (lang: string) => string): Text => Object.fromEntries(LANGS.map((l) => [l, make(l)])) as Text

export const MUSIC_HOME_ROW_ID = `${MUSIC_PLUGIN_ID}.albums-row`
export const MUSIC_HOME_SOURCE_ID = `${MUSIC_PLUGIN_ID}.albums`

interface Host {
  registerHomeRow?: (row: { id: string; title: Text; showOnHome: boolean; Row: unknown }) => void
  registerHomeSource?: (source: { id: string; label: Text; rowId: string; option?: { label: Text; choices(): Array<{ value: string; label: Text }> } }) => void
}

/**
 * Anmäl musikraden som en källa i värdens Anpassa startsidan. Raden syns inte
 * av sig själv (`showOnHome: false`): användaren lägger till den och väljer
 * vad den visar. En äldre värd utan facken får Musik utan hemrad.
 */
export function registerMusicHomeRow(ctx: unknown): void {
  const host = ctx as Host
  if (typeof host.registerHomeRow !== 'function' || typeof host.registerHomeSource !== 'function') return
  host.registerHomeRow.call(ctx, { id: MUSIC_HOME_ROW_ID, title: every((l) => musicText(l, 'music')), showOnHome: false, Row: MusicAppHomeRow })
  host.registerHomeSource.call(ctx, {
    id: MUSIC_HOME_SOURCE_ID,
    label: every((l) => musicText(l, 'appRowSource')),
    rowId: MUSIC_HOME_ROW_ID,
    option: {
      label: every((l) => musicText(l, 'appRowContent')),
      // Värden anropar det här vid varje ritning: läs in biblioteket första gången, svara med det som finns.
      choices: () => {
        void loadRowChoices()
        const perLang = LANGS.map((l) => rowChoices(l))
        return perLang[0]!.map((c, i) => ({ value: c.value, label: Object.fromEntries(LANGS.map((l, j) => [l, perLang[j]![i]!.label])) as Text }))
      },
    },
  })
}
