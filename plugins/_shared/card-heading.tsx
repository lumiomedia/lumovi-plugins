'use client'

import type { ReactNode } from 'react'
import { TOKENS, eyebrowStyle } from '@/lib/plugin-sdk'

/** Rubriken värden skickar när sektionen ritar den själv (`headingInside`). */
export interface SectionHeading {
  label: string
  hint: string
}

/**
 * Överst i tjänstens kort: namnet och "Från pluginet …" till vänster, statusen
 * i kortets hörn (Jerry 2026-12-02 — ett kort per tjänst, märket uppe till
 * höger). Utan rubrik (äldre värd, eller pluginets egen sida) ritas inget.
 */
export function CardHeading({ heading, badge }: { heading?: SectionHeading; badge?: ReactNode }) {
  if (!heading) return null
  return (
    <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 16 }}>
      <div style={{ minWidth: 0 }}>
        <div style={{ ...eyebrowStyle, color: TOKENS.text }}>{heading.label}</div>
        <div style={{ fontSize: 12.5, lineHeight: 1.5, color: TOKENS.textMute, marginTop: 6 }}>{heading.hint}</div>
      </div>
      {badge ? <span style={{ flex: 'none' }}>{badge}</span> : null}
    </div>
  )
}
