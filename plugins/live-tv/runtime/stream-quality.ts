/**
 * FAST VIDEOKVALITET OCH TUNNLING (2026-12-13).
 *
 * Inställningen `streamQuality` låser en HLS-kanal till högsta eller lägsta
 * nivån i stället för motorns adaptiva val:
 *
 * - Webben (hls.js): nivån sätts när manifestet lästs (`hlsJsLevel`).
 * - Skrivbordet (mpv): mpv väljer EN variant när strömmen öppnas
 *   (`hls-bitrate`, förval max) och växlar inte själv — "Auto" och "Bästa"
 *   blir därför samma sak där, "Lägsta" ger min.
 * - Android (ExoPlayer): appens LiveTrackPrefs.kt via openNativePlayer.
 *   Äldre appar läser inte fälten och spelar adaptivt som förut.
 *
 * `tunneling` (bara Android): ljud och bild synkas i hårdvaran, vilket på
 * vissa TV-boxar ger jämnare bild. ExoPlayer slår bara på det där enheten
 * stöder det.
 */
export type StreamQuality = 'auto' | 'best' | 'lowest'
export const STREAM_QUALITY_OPTIONS: readonly StreamQuality[] = ['auto', 'best', 'lowest']

export function sanitizeStreamQuality(raw: unknown): StreamQuality {
  return (STREAM_QUALITY_OPTIONS as readonly unknown[]).includes(raw) ? (raw as StreamQuality) : 'auto'
}

export function nextStreamQuality(current: StreamQuality): StreamQuality {
  return STREAM_QUALITY_OPTIONS[(STREAM_QUALITY_OPTIONS.indexOf(current) + 1) % STREAM_QUALITY_OPTIONS.length]!
}

/** Index i hls.js `levels` att låsa till, eller -1 (adaptivt). */
export function hlsJsLevel(levels: ReadonlyArray<{ bitrate?: number }>, quality: StreamQuality): number {
  if (quality === 'auto' || levels.length === 0) return -1
  let pick = 0
  for (let i = 1; i < levels.length; i += 1) {
    const a = levels[i]!.bitrate ?? 0
    const b = levels[pick]!.bitrate ?? 0
    if (quality === 'best' ? a > b : a < b) pick = i
  }
  return pick
}

export function mpvHlsBitrate(quality: StreamQuality): 'min' | 'max' {
  return quality === 'lowest' ? 'min' : 'max'
}

export function nativeQualityOption(quality: StreamQuality, tunneling: boolean): { quality?: StreamQuality; tunneling?: boolean } {
  return {
    ...(quality !== 'auto' ? { quality } : {}),
    ...(tunneling ? { tunneling: true } : {}),
  }
}
