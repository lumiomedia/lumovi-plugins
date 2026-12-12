'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import {
  getMpvAudioTracks,
  getMpvSubtitleTracks,
  mpvSetPropertyStrings,
  nativeSetAudioDelay,
  type MpvAudioTrack,
  type MpvSubtitleTrack,
  type NativeTrack,
} from '@/lib/plugin-sdk'
import {
  applyAvPrefToAll,
  clampAudioDelay,
  getAvPrefs,
  onAvPrefsChanged,
  planAvApply,
  resolveAvPref,
  withChannelAvPref,
  writeAvPrefs,
  type AvPref,
  type LiveTrack,
} from './av-prefs'

/**
 * Ljudspår, text och ljudsynk för Live TV-spelaren, oavsett motor.
 *
 * - droid (media3): spåren finns redan i `useNativePlayer`-tillståndet.
 * - mpv (skrivbordet): spåren frågas fram efter filladdning, och några gånger
 *   till under de första sekunderna — en TS-ström annonserar ofta sina
 *   text- och ljudspår först när PMT:n kommit.
 * - html (webbläsaren): inga spår att välja, `available` är falskt.
 *
 * Kanalens sparade val (av-prefs.ts) läggs på när spåren blivit kända för
 * en ny fil, och ljudfördröjningen sätts vid varje filladdning — VOD-spelaren
 * kan ha lämnat en annan fördröjning efter sig i samma motor.
 */

/** Den del av spelartillståndet som hooken läser (MpvPlayerState / NativePlayerState). */
export interface LiveAvPlayer {
  fileLoadedToken: number
  sid: number | null
  setAudioTrack: (id: number) => void
  audioTracks?: NativeTrack[]
  subtitleTracks?: NativeTrack[]
  selectedAudio?: number
  setSubtitleTrack?: (sid: number | null) => void
}

export interface LiveAv {
  available: boolean
  audio: LiveTrack[]
  subs: LiveTrack[]
  selectedAudio: number | null
  selectedSub: number | null
  delayMs: number
  /** Har kanalen egna val (som "använd för alla" kan flytta)? */
  hasChannelChoice: boolean
  chooseAudio: (id: number) => void
  chooseSub: (id: number | null) => void
  setDelay: (ms: number) => void
  applyToAll: () => void
}

const MPV_REFRESH_MS = [0, 1500, 4000, 9000]

function fromNative(tracks: NativeTrack[] | undefined, selected: number | null): LiveTrack[] {
  return (tracks ?? []).map((t) => ({
    id: t.id,
    lang: t.lang || null,
    title: t.title || null,
    channels: typeof t.channels === 'number' ? t.channels : null,
    codec: t.codec ?? null,
    selected: t.id === selected,
  }))
}

function fromMpvAudio(tracks: MpvAudioTrack[]): LiveTrack[] {
  return tracks.map((t) => ({ id: t.aid, lang: t.language, title: t.title, channels: t.channels, codec: t.codec, selected: t.selected }))
}

function fromMpvSubs(tracks: MpvSubtitleTrack[]): LiveTrack[] {
  return tracks.filter((t) => !t.external).map((t) => ({ id: t.sid, lang: t.language, title: t.title, channels: null, codec: null, selected: t.selected }))
}

export function useLiveAv(engine: 'mpv' | 'droid' | 'html', player: LiveAvPlayer, channelKey: string): LiveAv {
  const [prefs, setPrefs] = useState(() => getAvPrefs())
  useEffect(() => onAvPrefsChanged(() => setPrefs(getAvPrefs())), [])
  const pref = useMemo(() => resolveAvPref(prefs, channelKey), [prefs, channelKey])

  // mpv: spåren frågas fram; droid läser dem direkt ur tillståndet.
  const [mpvAudio, setMpvAudio] = useState<LiveTrack[]>([])
  const [mpvSubs, setMpvSubs] = useState<LiveTrack[]>([])
  const refreshMpv = useCallback(async () => {
    try {
      const [a, s] = await Promise.all([getMpvAudioTracks(), getMpvSubtitleTracks()])
      setMpvAudio(fromMpvAudio(Array.isArray(a) ? a : []))
      setMpvSubs(fromMpvSubs(Array.isArray(s) ? s : []))
    } catch { /* spårlistan svarar inte under laddningen; nästa försök tar den */ }
  }, [])
  const token = player.fileLoadedToken
  useEffect(() => {
    if (engine !== 'mpv' || token === 0) return
    setMpvAudio([]); setMpvSubs([])
    const timers = MPV_REFRESH_MS.map((ms) => window.setTimeout(() => { void refreshMpv() }, ms))
    return () => timers.forEach((t) => window.clearTimeout(t))
  }, [engine, token, refreshMpv])

  const droidSelectedAudio = typeof player.selectedAudio === 'number' && player.selectedAudio >= 0 ? player.selectedAudio : null
  const audio = engine === 'droid' ? fromNative(player.audioTracks, droidSelectedAudio) : engine === 'mpv' ? mpvAudio : []
  const subs = engine === 'droid' ? fromNative(player.subtitleTracks, player.sid) : engine === 'mpv' ? mpvSubs : []
  const selectedAudio = audio.find((t) => t.selected)?.id ?? null
  const selectedSub = engine === 'droid' ? player.sid : subs.find((t) => t.selected)?.id ?? null

  const playerRef = useRef(player)
  playerRef.current = player

  const selectAudio = useCallback((id: number) => {
    playerRef.current.setAudioTrack(id)
    if (engine === 'mpv') window.setTimeout(() => { void refreshMpv() }, 300)
  }, [engine, refreshMpv])

  const selectSub = useCallback((id: number | null) => {
    if (engine === 'droid') playerRef.current.setSubtitleTrack?.(id)
    else if (engine === 'mpv') {
      void mpvSetPropertyStrings(id === null
        ? [{ name: 'sid', value: 'no' }]
        : [{ name: 'sid', value: String(id) }, { name: 'sub-visibility', value: 'yes' }])
      window.setTimeout(() => { void refreshMpv() }, 300)
    }
  }, [engine, refreshMpv])

  // Kanalens val läggs på en gång per fil och kanal och spårsort, när just
  // den sortens spår är kända: en TS-ström visar ofta ljudet före texten.
  const appliedAudioRef = useRef('')
  const appliedSubRef = useRef('')
  const fileKey = `${token}|${channelKey}`
  useEffect(() => {
    if (engine === 'html') return
    const state = { audio, subs, selectedAudio, selectedSub }
    if (audio.length > 0 && appliedAudioRef.current !== fileKey) {
      appliedAudioRef.current = fileKey
      const plan = planAvApply(state, { audioLang: pref.audioLang })
      if (plan.audio !== undefined) selectAudio(plan.audio)
    }
    if (subs.length > 0 && appliedSubRef.current !== fileKey) {
      appliedSubRef.current = fileKey
      const plan = planAvApply(state, { sub: pref.sub })
      if (plan.sub !== undefined) selectSub(plan.sub)
    }
  }, [engine, fileKey, audio, subs, selectedAudio, selectedSub, pref, selectAudio, selectSub])

  // Ljudfördröjningen: vid varje ny fil och när valet ändras.
  const delayMs = clampAudioDelay(pref.delayMs ?? 0)
  useEffect(() => {
    if (engine === 'droid') void nativeSetAudioDelay(delayMs).catch(() => {})
    else if (engine === 'mpv' && token > 0) void mpvSetPropertyStrings([{ name: 'audio-delay', value: (delayMs / 1000).toFixed(3) }])
  }, [engine, token, delayMs])

  const store = useCallback((patch: AvPref) => {
    writeAvPrefs(withChannelAvPref(getAvPrefs(), channelKey, patch))
    setPrefs(getAvPrefs())
  }, [channelKey])

  const chooseAudio = useCallback((id: number) => {
    selectAudio(id)
    const lang = audio.find((t) => t.id === id)?.lang
    if (lang) store({ audioLang: lang })
  }, [selectAudio, audio, store])

  const chooseSub = useCallback((id: number | null) => {
    selectSub(id)
    if (id === null) { store({ sub: 'off' }); return }
    const lang = subs.find((t) => t.id === id)?.lang
    if (lang) store({ sub: lang })
  }, [selectSub, subs, store])

  const setDelay = useCallback((ms: number) => store({ delayMs: clampAudioDelay(ms) }), [store])

  const applyToAll = useCallback(() => {
    const current = getAvPrefs()
    const own = current.channels[channelKey]
    if (!own) return
    writeAvPrefs(applyAvPrefToAll(current, own))
    setPrefs(getAvPrefs())
  }, [channelKey])

  return {
    available: engine !== 'html',
    audio,
    subs,
    selectedAudio,
    selectedSub,
    delayMs,
    hasChannelChoice: Boolean(prefs.channels[channelKey]),
    chooseAudio,
    chooseSub,
    setDelay,
    applyToAll,
  }
}
