'use client'

import type { M3uChannel } from '../../live-tv-data'
import { P2, P2_SIZE, type P2Surface } from './tokens'
import { LogoPlate } from './logo-plate'

const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

/** 49 → "0:49", 3725 → "1:02:05". */
export function formatRecElapsed(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor(s / 60) % 60
  return (h ? `${h}:${two(m)}` : String(m)) + ':' + two(s % 60)
}

/**
 * Titelblocket (handoffen): kanal, program och LIVE står på ETT ställe.
 * Logotypplatta + kanalrad, programmets titel, kvalitetsmärke + typ och tid
 * kvar. Utan program är kanalnamnet rubriken och kanalraden bär bara
 * plattan. Mått ur TV.dc.html.
 */
export function TitleBlock({ channel, channelLine, title, quality, meta, recSeconds, surface, plate = true }: {
  channel: M3uChannel
  /** "6 · V Sport Premium". null = kanalnamnet står redan som rubrik. */
  channelLine: string | null
  title: string
  quality: string | null
  /** "Premier League · 39 min left". */
  meta: string | null
  /** Sekunder sedan inspelningen startade; null = spelar inte in. */
  recSeconds: number | null
  surface: P2Surface
  /** Logotypplattan. Av i liggande telefon, där raden bara är text. */
  plate?: boolean
}) {
  const size = P2_SIZE[surface]
  const tv = surface === 'tv'
  return (
    <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: tv ? 10 : 6 }}>
      <div data-testid="p2-channel" style={{ display: 'flex', alignItems: 'center', gap: tv ? 14 : 10, fontSize: size.channel, fontWeight: 400, color: P2.text }}>
        {plate ? <LogoPlate channel={channel} width={tv ? 68 : 51} height={tv ? 42 : 32} radius={tv ? 8 : 6} /> : null}
        {channelLine ? <span style={ONE_LINE}>{channelLine}</span> : null}
        {recSeconds !== null ? (
          <span data-testid="p2-rec" style={{ display: 'flex', alignItems: 'center', gap: tv ? 12 : 6, padding: tv ? '4px 14px' : '2px 8px', borderRadius: tv ? 8 : 6, background: P2.rec, color: '#fff', fontSize: tv ? 19 : 12, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            <span style={{ width: tv ? 11 : 8, height: tv ? 11 : 8, borderRadius: '50%', background: '#fff' }} />REC {formatRecElapsed(recSeconds)}
          </span>
        ) : null}
      </div>
      <div role="heading" aria-level={1} data-testid="p2-title" style={{ fontSize: size.title, lineHeight: 1.12, fontWeight: 600, letterSpacing: '-.012em', ...ONE_LINE }}>{title}</div>
      {quality || meta ? (
        <div data-testid="p2-meta" style={{ display: 'flex', alignItems: 'center', gap: tv ? 14 : 8, fontSize: size.meta, color: P2.textSecondary }}>
          {quality ? <span style={{ padding: tv ? '2px 10px' : '1px 7px', borderRadius: tv ? 6 : 5, border: '1px solid rgba(255,255,255,.32)', color: P2.text, fontSize: tv ? 19 : 12, fontWeight: 600 }}>{quality}</span> : null}
          {meta ? <span style={ONE_LINE}>{meta}</span> : null}
        </div>
      ) : null}
    </div>
  )
}
