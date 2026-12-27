'use client'

import { useState } from 'react'
import { getLiveTvLogoSrc, type M3uChannel } from '../../live-tv-data'
import { LiveTvLogoImage } from '../../live-tv-logo-image'
import { initialsOf } from '../../live-tv-ui'
import { P2 } from './tokens'

/**
 * Logotypplattan: ljus platta med kanalens logotyp, eller initialerna när
 * logotypen saknas eller inte går att hämta. Det enda stället i spelaren där
 * texten får vara mindre än TV:ns minsta (handoffen: "utom i logotypplattorna").
 */
export function LogoPlate({ channel, width, height, radius }: { channel: Pick<M3uChannel, 'name' | 'logo' | 'logoFallback'>; width: number; height: number; radius: number }) {
  const [failed, setFailed] = useState(false)
  const primary = getLiveTvLogoSrc(channel.logo)
  const fallback = getLiveTvLogoSrc(channel.logoFallback)
  const logo = failed ? null : primary ?? fallback
  return (
    <span data-p2-logo="" style={{ flex: 'none', width, height, borderRadius: radius, background: P2.logoBg, color: P2.logoText, display: 'grid', placeItems: 'center', overflow: 'hidden', padding: logo ? Math.round(height * 0.14) : 0, boxSizing: 'border-box' }}>
      {logo ? (
        <LiveTvLogoImage src={logo} fallbackSrc={primary ? fallback : undefined} alt="" className="lumio-tv-logo-img" onError={() => setFailed(true)} />
      ) : (
        <span data-initials="" aria-hidden="true" style={{ fontSize: Math.round(height * 0.34), fontWeight: 600, letterSpacing: '0.02em' }}>{initialsOf(channel.name)}</span>
      )}
    </span>
  )
}
