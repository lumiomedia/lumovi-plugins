import { useCallback, useMemo } from 'react'
import { useLang } from '@/lib/plugin-sdk'

const EN = {
  play: 'Play', pause: 'Pause', back10: 'Back 10 seconds', forward10: 'Forward 10 seconds', close: 'Close',
  skip: 'Skip {what}', skipped: 'Skipped: {what}',
  sponsor: 'Sponsor', selfpromo: 'Self-promotion', interaction: 'Reminder to subscribe', intro: 'Intro', outro: 'Outro',
  preview: 'Preview', filler: 'Filler', music_offtopic: 'Non-music section',
}
export type TubeStringKey = keyof typeof EN
const SV: Record<TubeStringKey, string> = {
  play: 'Spela', pause: 'Pausa', back10: 'Bakåt 10 sekunder', forward10: 'Framåt 10 sekunder', close: 'Stäng',
  skip: 'Hoppa över {what}', skipped: 'Hoppade över: {what}',
  sponsor: 'Sponsor', selfpromo: 'Egenreklam', interaction: 'Påminnelse om att prenumerera', intro: 'Intro', outro: 'Outro',
  preview: 'Förhandsvisning', filler: 'Utfyllnad', music_offtopic: 'Avsnitt utan musik',
}
const DE: Record<TubeStringKey, string> = {
  play: 'Abspielen', pause: 'Pause', back10: '10 Sekunden zurück', forward10: '10 Sekunden vor', close: 'Schließen',
  skip: '{what} überspringen', skipped: 'Übersprungen: {what}',
  sponsor: 'Sponsor', selfpromo: 'Eigenwerbung', interaction: 'Abo-Erinnerung', intro: 'Intro', outro: 'Outro',
  preview: 'Vorschau', filler: 'Füllmaterial', music_offtopic: 'Abschnitt ohne Musik',
}
const FR: Record<TubeStringKey, string> = {
  play: 'Lire', pause: 'Pause', back10: 'Reculer de 10 secondes', forward10: 'Avancer de 10 secondes', close: 'Fermer',
  skip: 'Passer : {what}', skipped: 'Passé : {what}',
  sponsor: 'Sponsor', selfpromo: 'Autopromotion', interaction: 'Rappel d’abonnement', intro: 'Intro', outro: 'Outro',
  preview: 'Aperçu', filler: 'Remplissage', music_offtopic: 'Passage sans musique',
}
const ES: Record<TubeStringKey, string> = {
  play: 'Reproducir', pause: 'Pausa', back10: 'Retroceder 10 segundos', forward10: 'Avanzar 10 segundos', close: 'Cerrar',
  skip: 'Saltar: {what}', skipped: 'Saltado: {what}',
  sponsor: 'Patrocinio', selfpromo: 'Autopromoción', interaction: 'Recordatorio de suscripción', intro: 'Intro', outro: 'Cierre',
  preview: 'Avance', filler: 'Relleno', music_offtopic: 'Parte sin música',
}
const TABLES: Record<string, Record<TubeStringKey, string>> = { en: EN, sv: SV, de: DE, fr: FR, es: ES }

export function tubeText(lang: string, key: TubeStringKey, vars?: Record<string, string | number>): string {
  let out = (TABLES[lang.slice(0, 2)] ?? EN)[key] ?? EN[key]
  if (vars) for (const [k, v] of Object.entries(vars)) out = out.split(`{${k}}`).join(String(v))
  return out
}
export function useTubeText() {
  const lang: string = useLang().lang
  const tt = useCallback((key: TubeStringKey, vars?: Record<string, string | number>) => tubeText(lang, key, vars), [lang])
  return useMemo(() => ({ lang, tt }), [lang, tt])
}
