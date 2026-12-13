'use client'

/**
 * Skalets generella byggstenar (tokens, station, Chip, Segment, Icons …) bor i
 * plugins/_shared/tv-kit sedan Musik-pluginet (2026-12-13) — de delas mellan
 * pluginen. Här ligger bara det som är Live TV:s eget: kanalbilden.
 */
import { useState, type CSSProperties, type ReactNode } from 'react'
import * as sdk from '@/lib/plugin-sdk'
import { channelKey, getLiveTvLogoSrc, type M3uChannel } from '../live-tv-data'
import { LiveTvLogoImage } from '../live-tv-logo-image'
import { initialsOf } from '../live-tv-ui'
import { TV, dp } from '../../../_shared/tv-kit/tv-ui'

export * from '../../../_shared/tv-kit/tv-ui'

/**
 * Kanalbild: sparad bildruta (playerFrameUrl) → logotyp → initialer. Barnen
 * ritas ovanpå (taggar, text, gradient).
 */
/** Sparade bildrutor som kanalbild — av sedan 2026-09-17, se ChannelArt. */
export const USE_PLAYER_FRAMES = false

export function ChannelArt({ channel, frameVersion, height, aspect, radius, children, style }: {
  channel:
    | Pick<M3uChannel, 'name' | 'logo' | 'logoFallback' | 'url'>
    | Pick<M3uChannel, 'name' | 'logo' | 'logoFallback'>
  frameVersion?: number | string | null
  height?: number
  aspect?: string
  radius?: number
  children?: ReactNode
  style?: CSSProperties
}) {
  const [frameFailed, setFrameFailed] = useState(false)
  // Leverantörens bildserver kan ligga nere (503) eller sakna filen; då ska
  // kortet falla tillbaka på initialer, inte stå tomt (Jerry 2026-09-14).
  const [logoFailed, setLogoFailed] = useState(false)
  // Bildrutan är cachad under channelKey (namn + url). Utan url kan vi inte
  // forma en tillförlitlig nyckel, så vi hoppar rakt till logotyp/initialer
  // i stället för att chansa med en ostabil nyckel.
  // Sparade bildrutor är AV (Jerry 2026-09-17): en gammal screengrab som inte
  // matchar det som faktiskt sänds förvirrar mer än en logotyp. Kedjan
  // (bildruta → logotyp → initialer) står kvar bakom flaggan om den ska på igen.
  const frameSrc = USE_PLAYER_FRAMES && !frameFailed && 'url' in channel ? sdk.playerFrameUrl(channelKey(channel), frameVersion ?? null) : null
  const primaryLogo = getLiveTvLogoSrc(channel.logo)
  const fallbackLogo = getLiveTvLogoSrc(channel.logoFallback)
  const logo = logoFailed ? null : primaryLogo ?? fallbackLogo
  return (
    <div style={{ position: 'relative', height, aspectRatio: aspect, background: 'rgba(252,252,255,0.06)', borderRadius: radius, overflow: 'hidden', display: 'flex', alignItems: 'center', justifyContent: 'center', ...style }}>
      {frameSrc ? (
        <img src={frameSrc} alt="" onError={() => setFrameFailed(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : logo ? (
        <LiveTvLogoImage
          src={logo}
          fallbackSrc={primaryLogo ? fallbackLogo : undefined}
          alt=""
          className="lumio-tv-logo-img"
          onError={() => setLogoFailed(true)}
        />
      ) : (
        <span data-initials="" aria-hidden="true" style={{ fontSize: dp(22), fontWeight: 600, color: TV.dim, letterSpacing: '0.04em' }}>{initialsOf(channel.name)}</span>
      )}
      {children}
    </div>
  )
}

