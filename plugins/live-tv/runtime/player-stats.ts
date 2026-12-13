'use client'

/**
 * STATISTIKÖVERLÄGG I LIVE TV (2026-12-13): samma slags ruta som appens
 * VOD-spelare (video-player-modal.tsx "statsHud"), men ur pluginets egna
 * motorer:
 *
 * - Android: ExoPlayers siffror i bryggans statusrad (`useNativePlayer().stats`).
 * - Skrivbordet: mpv-egenskaper via värdens `mpvCommand(['get_property', …])`.
 *   Äldre appar exporterar den inte — då blir raderna "–" i stället för fel.
 * - Webben (LAN/fjärr): videoelementet plus hls.js-nivån.
 *
 * Läses en gång per sekund, bara medan rutan är på.
 */
import { useEffect, useState } from 'react'
import * as hostSdk from '@/lib/plugin-sdk'

export interface DroidStats {
  videoCodec: string
  width: number
  height: number
  fps: number
  bitrate: number
  audioCodec: string
  sampleRate: number
  channels: number
  dropped: number
  buffered: number
  decoder: string
  speed?: number
}

const mbit = (bps: number | null) => (bps != null && bps > 0 ? `${(bps / 1_000_000).toFixed(1)} Mbit/s` : '–')
const shortMime = (mime: string) => mime.replace(/^video\//, '').replace(/^audio\//, '') || '–'

export function droidStatsLines(s: DroidStats | null | undefined): string[] {
  if (!s) return []
  return [
    `Video  ${shortMime(s.videoCodec)}  ${s.width || '?'}×${s.height || '?'}${s.fps > 0 ? `  ${s.fps.toFixed(1)} fps` : ''}`,
    `Decoder  ${s.decoder || '–'}`,
    `Bitrate  ${mbit(s.bitrate)}`,
    `Drops  ${s.dropped}   Buffer  ${s.buffered.toFixed(0)} s`,
    `Audio  ${shortMime(s.audioCodec)}${s.sampleRate > 0 ? `  ${s.sampleRate} Hz` : ''}${s.channels > 0 ? `  ${s.channels}ch` : ''}`,
  ]
}

export const MPV_STATS_PROPS = ['video-codec', 'hwdec-current', 'video-params/w', 'video-params/h', 'video-bitrate', 'estimated-vf-fps', 'frame-drop-count', 'demuxer-cache-duration', 'audio-codec-name', 'audio-params/samplerate'] as const

/** mpv-bryggan svarar med strängar ("1920", "0") — se video-player-modal.tsx. */
const num = (v: unknown): number | null => {
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  if (typeof v === 'string') {
    const parsed = Number.parseFloat(v.trim())
    return Number.isFinite(parsed) ? parsed : null
  }
  return null
}
const str = (v: unknown, fallback: string) => (typeof v === 'string' && v ? v : fallback)

export function mpvStatsLines(values: Partial<Record<(typeof MPV_STATS_PROPS)[number], unknown>>): string[] {
  const fps = num(values['estimated-vf-fps'])
  const cache = num(values['demuxer-cache-duration'])
  const rate = num(values['audio-params/samplerate'])
  return [
    `Video  ${str(values['video-codec'], '–')}  ${num(values['video-params/w']) ?? '?'}×${num(values['video-params/h']) ?? '?'}${fps != null ? `  ${fps.toFixed(1)} fps` : ''}`,
    `Hwdec  ${str(values['hwdec-current'], 'no')}`,
    `Bitrate  ${mbit(num(values['video-bitrate']))}`,
    `Drops  ${num(values['frame-drop-count']) ?? 0}   Cache  ${cache != null ? `${cache.toFixed(0)} s` : '–'}`,
    `Audio  ${str(values['audio-codec-name'], '–')}${rate != null ? `  ${rate} Hz` : ''}`,
  ]
}

/** hls.js nivå (webbmotorn), när en finns. */
export interface HlsLevelInfo { bitrate: number | null; level: string | null }

export function htmlStatsLines(video: HTMLVideoElement | null, hls: HlsLevelInfo | null): string[] {
  if (!video) return []
  const quality = typeof video.getVideoPlaybackQuality === 'function' ? video.getVideoPlaybackQuality() : null
  let ahead = 0
  for (let i = 0; i < video.buffered.length; i += 1) {
    if (video.buffered.start(i) <= video.currentTime && video.buffered.end(i) >= video.currentTime) { ahead = video.buffered.end(i) - video.currentTime; break }
  }
  return [
    `Video  ${video.videoWidth || '?'}×${video.videoHeight || '?'}`,
    `Bitrate  ${mbit(hls?.bitrate ?? null)}${hls?.level ? `  (${hls.level})` : ''}`,
    `Frames  ${quality?.totalVideoFrames ?? '–'}   Drops  ${quality?.droppedVideoFrames ?? '–'}   Buffer  ${ahead.toFixed(0)} s`,
  ]
}

type MpvCommand = (args: unknown[]) => Promise<unknown>
/** Värdens `mpvCommand` (app 0.1.658+); strikta testmockar kastar på okända exporter. */
function hostMpvCommand(): MpvCommand | null {
  try {
    const fn = (hostSdk as unknown as Record<string, unknown>).mpvCommand
    return typeof fn === 'function' ? (fn as MpvCommand) : null
  } catch {
    return null
  }
}

export interface PlayerStatsSources {
  engine: 'html' | 'mpv' | 'droid'
  droidStats: DroidStats | null | undefined
  video: () => HTMLVideoElement | null
  hlsLevel: () => HlsLevelInfo | null
}

/** Raderna för rutan, en avläsning per sekund medan `enabled`. */
export function usePlayerStats(enabled: boolean, sources: PlayerStatsSources): string[] {
  const [lines, setLines] = useState<string[]>([])
  const { engine, droidStats } = sources
  // Android-siffrorna kommer redan med varje statusrad: inget eget intervall.
  useEffect(() => {
    if (enabled && engine === 'droid') setLines(droidStatsLines(droidStats))
  }, [enabled, engine, droidStats])
  useEffect(() => {
    if (!enabled) { setLines([]); return }
    if (engine === 'droid') return
    let cancelled = false
    const tick = async () => {
      if (engine === 'html') { setLines(htmlStatsLines(sources.video(), sources.hlsLevel())); return }
      const command = hostMpvCommand()
      const values = command
        ? await Promise.all(MPV_STATS_PROPS.map((name) => command(['get_property', name]).catch(() => null)))
        : MPV_STATS_PROPS.map(() => null)
      if (cancelled) return
      setLines(mpvStatsLines(Object.fromEntries(MPV_STATS_PROPS.map((name, i) => [name, values[i]]))))
    }
    void tick()
    const id = window.setInterval(() => { void tick() }, 1000)
    return () => { cancelled = true; window.clearInterval(id) }
  }, [enabled, engine]) // eslint-disable-line react-hooks/exhaustive-deps
  return lines
}
