'use client'

import type { M3uChannel } from '../../live-tv-data'
import type { NowNextLater } from '../../epg/types'
import { formatClock, progressOf } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { P2, glassSurface } from './tokens'
import { cleanChannelName, cleanProgrammeTitle } from './title-clean'
import { LogoPlate } from './logo-plate'

const ELLIPSIS = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

function Arrow({ up }: { up: boolean }) {
  return <svg width={36} height={36} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d={up ? 'M5 15l7-7 7 7' : 'M5 9l7 7 7-7'} /></svg>
}

/**
 * Zappkortet (handoffen, tv-03): föregående, kandidaten och nästa. Visas bara
 * medan man byter kanal — det ersätter korten för föregående/nästa som låg
 * permanent över bilden. Mått ur TV.dc.html, ritat i 70 %: i full storlek
 * tog kortet för mycket av bilden (Jerry på Mi Boxen 2026-12-27).
 */
export function ZapCard({ list, index, nowFor, nowMs, locale }: {
  list: M3uChannel[]
  index: number
  /** Kanalen som spelas (för framtida märkning; kortet visar kandidaten). */
  playingKey: string
  nowFor(channel: M3uChannel): NowNextLater
  nowMs: number
  locale: string
}) {
  const n = list.length
  const at = (offset: number) => list[((index + offset) % n + n) % n]
  const title = (c: M3uChannel) => {
    const raw = displayTitle(nowFor(c).now?.title)
    return raw ? cleanProgrammeTitle(raw).title : null
  }
  const side = (c: M3uChannel, up: boolean) => (
    <div data-testid="zap-row" style={{ display: 'flex', alignItems: 'center', gap: 26, height: 120, padding: '0 36px', color: P2.textMutedTv }}>
      <Arrow up={up} />
      {/* Större än prototypens 28/25: kortet ritas i 70 % och raderna gick inte att läsa (Jerry på Mi Boxen 2026-12-27). */}
      <span style={{ fontSize: 44, fontWeight: 700, color: '#DCE2EC', whiteSpace: 'nowrap' }}>{cleanChannelName(c.name).name}</span>
      <span style={{ fontSize: 38, ...ELLIPSIS }}>{title(c) ?? ''}</span>
    </div>
  )
  const current = at(0)
  const programme = nowFor(current).now
  const name = cleanChannelName(current.name).name
  const big = title(current)
  return (
    <div data-testid="zap-card" style={{ position: 'absolute', left: 96, bottom: 56, width: 860, transform: 'scale(0.7)', transformOrigin: 'left bottom', display: 'flex', flexDirection: 'column', borderRadius: 28, overflow: 'hidden', color: P2.text, ...glassSurface('tv') }}>
      {side(at(-1), true)}
      <div data-testid="zap-row" aria-current="true" style={{ display: 'flex', gap: 32, padding: '34px 36px', background: 'rgba(255,255,255,.09)' }}>
        <LogoPlate channel={current} width={136} height={92} radius={14} />
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 8, justifyContent: 'center' }}>
          {/* Utan tablå är kanalnamnet rubriken: ingen rad om att tablån saknas. */}
          {big ? <span style={{ fontSize: 28, fontWeight: 700, color: '#D5DBE6', ...ELLIPSIS }}>{name}</span> : null}
          <span data-zap-title="" style={{ fontSize: 42, lineHeight: 1.18, fontWeight: 800, ...ELLIPSIS }}>{big ?? name}</span>
          {programme ? (
            <span style={{ display: 'flex', alignItems: 'center', gap: 24, marginTop: 10, fontSize: 25, color: P2.textSecondary, whiteSpace: 'nowrap' }}>
              <span style={{ flex: 1, height: 8, borderRadius: 4, background: P2.track }}>
                <span style={{ display: 'block', height: 8, borderRadius: 4, width: `${Math.round(progressOf(programme.start, programme.stop, nowMs) * 100)}%`, background: P2.progress }} />
              </span>
              {formatClock(programme.stop, locale)}
            </span>
          ) : null}
        </div>
      </div>
      {side(at(1), false)}
    </div>
  )
}
