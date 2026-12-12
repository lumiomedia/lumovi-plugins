'use client'

import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'

/**
 * LJUD, TEXT OCH LJUDSYNK PER KANAL (Jerry 2026-12-12, punkt 1–3 ur
 * konkurrentlistan). Valen sparas som SPRÅK, inte som spår-id: en kanals id:n
 * byter ordning mellan sändningar och servrar, språket gör det inte.
 *
 * `all` gäller alla kanaler; en kanals egna fält går före fält för fält.
 * "Använd för alla kanaler" flyttar ett val till `all` och tar bort samma
 * fält från varje kanal, så ett gammalt kanalval inte skuggar det nya.
 */
export const AV_PREFS_KEY = 'channel_av_v1'

export const AUDIO_DELAY_STEP_MS = 50
export const AUDIO_DELAY_MAX_MS = 1000

export interface AvPref {
  /** Önskat ljudspråk (ISO 639-1/-2, som spåret anger). */
  audioLang?: string
  /** Önskat textspråk, eller 'off' för ingen text. */
  sub?: string
  /** Ljudfördröjning i ms; positivt = ljudet senare. */
  delayMs?: number
}

export interface AvPrefs { all: AvPref; channels: Record<string, AvPref> }

export interface LiveTrack {
  id: number
  lang: string | null
  title: string | null
  channels: number | null
  codec: string | null
  selected: boolean
}

const EMPTY: AvPrefs = { all: {}, channels: {} }

export function clampAudioDelay(ms: number): number {
  if (!Number.isFinite(ms)) return 0
  const stepped = Math.round(ms / AUDIO_DELAY_STEP_MS) * AUDIO_DELAY_STEP_MS
  return Math.max(-AUDIO_DELAY_MAX_MS, Math.min(AUDIO_DELAY_MAX_MS, stepped)) || 0
}

function sanitizePref(raw: unknown): AvPref | null {
  if (!raw || typeof raw !== 'object') return null
  const r = raw as Record<string, unknown>
  const out: AvPref = {}
  if (typeof r.audioLang === 'string' && r.audioLang.trim()) out.audioLang = r.audioLang.trim().slice(0, 16)
  if (typeof r.sub === 'string' && r.sub.trim()) out.sub = r.sub.trim().slice(0, 16)
  if (typeof r.delayMs === 'number') {
    const d = clampAudioDelay(r.delayMs)
    if (d !== 0) out.delayMs = d
  }
  return Object.keys(out).length ? out : null
}

export function sanitizeAvPrefs(raw: unknown): AvPrefs {
  if (!raw || typeof raw !== 'object') return { all: {}, channels: {} }
  const r = raw as { all?: unknown; channels?: unknown }
  const channels: Record<string, AvPref> = {}
  if (r.channels && typeof r.channels === 'object') {
    for (const [key, value] of Object.entries(r.channels as Record<string, unknown>)) {
      const pref = key ? sanitizePref(value) : null
      if (pref) channels[key] = pref
    }
  }
  return { all: sanitizePref(r.all) ?? {}, channels }
}

export function resolveAvPref(prefs: AvPrefs, key: string): AvPref {
  return { ...prefs.all, ...(prefs.channels[key] ?? {}) }
}

/** Lägger `patch` på kanalens val; tomma värden (delay 0, tom sträng) tar bort fältet. */
export function withChannelAvPref(prefs: AvPrefs, key: string, patch: AvPref): AvPrefs {
  const merged = sanitizePref({ ...(prefs.channels[key] ?? {}), ...patch })
  const channels = { ...prefs.channels }
  if (merged) channels[key] = merged
  else delete channels[key]
  return { all: prefs.all, channels }
}

export function applyAvPrefToAll(prefs: AvPrefs, patch: AvPref): AvPrefs {
  const fields = Object.keys(patch) as (keyof AvPref)[]
  const channels: Record<string, AvPref> = {}
  for (const [key, pref] of Object.entries(prefs.channels)) {
    const rest = { ...pref }
    for (const f of fields) delete rest[f]
    if (Object.keys(rest).length) channels[key] = rest
  }
  return { all: sanitizePref({ ...prefs.all, ...patch }) ?? {}, channels }
}

// ISO 639-2 (B och T) → 639-1 för språken som brukar dyka upp i IPTV-strömmar.
const ISO3: Record<string, string> = {
  eng: 'en', swe: 'sv', nor: 'no', nob: 'no', nno: 'no', dan: 'da', fin: 'fi', isl: 'is', ice: 'is',
  deu: 'de', ger: 'de', fra: 'fr', fre: 'fr', spa: 'es', ita: 'it', por: 'pt', nld: 'nl', dut: 'nl',
  pol: 'pl', ces: 'cs', cze: 'cs', slk: 'sk', slo: 'sk', hun: 'hu', ron: 'ro', rum: 'ro', bul: 'bg',
  hrv: 'hr', srp: 'sr', slv: 'sl', ell: 'el', gre: 'el', tur: 'tr', rus: 'ru', ukr: 'uk', ara: 'ar',
  heb: 'he', fas: 'fa', per: 'fa', hin: 'hi', urd: 'ur', ben: 'bn', pan: 'pa', tam: 'ta', tel: 'te',
  zho: 'zh', chi: 'zh', jpn: 'ja', kor: 'ko', tha: 'th', vie: 'vi', ind: 'id', msa: 'ms', may: 'ms',
  alb: 'sq', sqi: 'sq', mkd: 'mk', mac: 'mk', est: 'et', lav: 'lv', lit: 'lt', kur: 'ku', som: 'so',
}

export function normalizeLang(lang: string | null | undefined): string | null {
  if (!lang) return null
  const base = lang.trim().toLowerCase().split(/[-_]/)[0]
  if (!base || base === 'und' || base === 'unk' || base === 'mis') return null
  return ISO3[base] ?? base
}

export function langMatches(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = normalizeLang(a)
  return x !== null && x === normalizeLang(b)
}

export function pickTrackForLang(tracks: LiveTrack[], lang: string | null | undefined): number | null {
  if (!lang) return null
  return tracks.find((t) => langMatches(t.lang, lang))?.id ?? null
}

export interface AvTrackState {
  audio: LiveTrack[]
  subs: LiveTrack[]
  selectedAudio: number | null
  selectedSub: number | null
}

/**
 * Vad som ska bytas för att strömmen ska följa valet: `audio` = spår-id,
 * `sub` = spår-id eller null (av). Saknas fältet ska inget röras — också när
 * det önskade språket inte finns i just den här sändningen.
 */
export function planAvApply(state: AvTrackState, pref: AvPref): { audio?: number; sub?: number | null } {
  const out: { audio?: number; sub?: number | null } = {}
  const audio = pickTrackForLang(state.audio, pref.audioLang)
  if (audio !== null && audio !== state.selectedAudio) out.audio = audio
  if (pref.sub === 'off') {
    if (state.selectedSub !== null) out.sub = null
  } else if (pref.sub) {
    const sub = pickTrackForLang(state.subs, pref.sub)
    if (sub !== null && sub !== state.selectedSub) out.sub = sub
  }
  return out
}

function languageName(lang: string, locale: string): string {
  const code = normalizeLang(lang)
  if (!code) return lang
  try {
    const name = new Intl.DisplayNames([locale], { type: 'language' }).of(code)
    if (name && name.toLowerCase() !== code) return name.charAt(0).toUpperCase() + name.slice(1)
  } catch { /* okänt språk eller äldre motor */ }
  return lang
}

function channelLayout(channels: number | null): string | null {
  if (!channels || channels <= 2) return null
  if (channels === 6) return '5.1'
  if (channels === 8) return '7.1'
  return `${channels} ch`
}

/** "Swedish · 5.1 · Kommentar"; spår utan språk och titel får `fallback` ("Spår 2"). */
export function trackLabel(track: LiveTrack, locale: string, fallback: string): string {
  const parts: string[] = []
  if (track.lang && normalizeLang(track.lang)) parts.push(languageName(track.lang, locale))
  const layout = channelLayout(track.channels)
  if (layout) parts.push(layout)
  const title = track.title?.trim()
  if (title && !parts.some((p) => p.toLowerCase() === title.toLowerCase())) parts.push(title)
  return parts.length ? parts.join(' · ') : fallback
}

export function getAvPrefs(): AvPrefs {
  return sanitizeAvPrefs(readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, AV_PREFS_KEY, EMPTY))
}

export function writeAvPrefs(next: AvPrefs): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, AV_PREFS_KEY, next)
}

export function onAvPrefsChanged(listener: () => void): () => void {
  return onPluginStorageChanged(LIVE_TV_PLUGIN_ID, AV_PREFS_KEY, listener)
}
