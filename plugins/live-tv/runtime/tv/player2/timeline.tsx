'use client'

import { useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { formatClock } from '../../live-tv-ui'
import { useTvText } from '../tv-strings'
import { formatLag, type Timeline } from './timeline-model'
import { P2, P2_SIZE, type P2Surface } from './tokens'

/**
 * Tidslinjen (handoffen 2026-12-27): EN linje för program och cache.
 * Lagren nerifrån och upp: spår, streckat (sändes före kanalen slogs på),
 * sett (rött live, gult efter), blekt gult fram till live, rött live-streck,
 * vit prick. Mått ur TV.dc.html; övriga ytor läser sina ur `P2_SIZE`.
 */
export function PlayerTimeline({ tl, surface, focused, pending, lag, locale, timeZone, onSeekPct, labels = true }: {
  tl: Timeline
  surface: P2Surface
  /** Fjärrens fokus (TV) eller hovring/drag (pekare): tjockare spår, större prick, bubbla. */
  focused: boolean
  /** Första spolningen på Android väntar på bytet från relä till spellista. */
  pending: boolean
  /** Sekunder efter live, för bubblan. */
  lag: number
  locale: string
  /** Bara för tester: fast tidszon. */
  timeZone?: string
  /** Klick/drag på linjen (pekare). Saknas på TV. */
  onSeekPct?(pct: number): void
  /** Tiderna i ändarna. Av i stående telefon, där de står ovanför linjen. */
  labels?: boolean
}) {
  const { tt } = useTvText()
  const size = P2_SIZE[surface]
  const tv = surface === 'tv'
  const clock = (sec: number) => (timeZone
    ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(sec * 1000)
    : formatClock(sec * 1000, locale))

  const trackH = focused ? size.trackHScrub : size.trackH
  const knob = focused ? size.knobFocus : size.knob
  const boxH = tv ? 44 : Math.max(size.knob + 8, 24)
  const tone = tl.isLive ? P2.live : P2.behind
  const pctOf = (event: ReactPointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect()
    return rect.width > 0 ? Math.max(0, Math.min(100, ((event.clientX - rect.left) / rect.width) * 100)) : 0
  }
  /*
    Pekare: linjen följer fingret medan man drar men motorn spolas EN gång, vid släpp — varje
    rörelse som sökning gav hundratals anrop, och första spolningen på Android tar ~10 s.
    Ett tryck som bara zoomar linjen (skalan byts under fingret utan att det rört sig) spolar
    inte: procenten man såg när man tryckte betyder något annat i den nya skalan.
  */
  const drag = useRef<{ x: number; moved: boolean; scale: Timeline['scale'] } | null>(null)
  const [preview, setPreview] = useState<number | null>(null)
  const canSeek = !!onSeekPct && tl.seekable
  const onDown = (event: ReactPointerEvent<HTMLDivElement>) => {
    drag.current = { x: event.clientX, moved: false, scale: tl.scale }
    try { event.currentTarget.setPointerCapture?.(event.pointerId) } catch { /* äldre webbvyer */ }
  }
  const onMove = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    if (!d) return
    if (Math.abs(event.clientX - d.x) > 4) d.moved = true
    if (d.moved) setPreview(pctOf(event))
  }
  const onUp = (event: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current
    drag.current = null
    setPreview(null)
    if (d && (d.moved || d.scale === tl.scale)) onSeekPct?.(pctOf(event))
  }
  const knobPct = preview ?? tl.positionPct
  const labelStyle = { flex: 'none', width: tv ? 82 : 56, fontSize: size.time, fontWeight: 600, fontVariantNumeric: 'tabular-nums' } as const
  const fromLabel = tl.scale === 'none' ? '' : clock(tl.from)
  const toLabel = tl.scale === 'program' ? clock(tl.to) : tt('playerLiveEdge')
  const seen = tl.seekable ? Math.max(0, tl.positionPct - tl.uncachedEnd) : 0
  // Live inom motorns tolerans (Android ligger några sekunder efter): ingen gul bit bredvid LIVE.
  const ahead = tl.seekable && !tl.isLive ? Math.max(0, tl.livePct - tl.positionPct) : 0

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: tv ? 28 : 14 }}>
      {labels ? <span data-testid="tl-from" style={labelStyle}>{fromLabel}</span> : null}
      <div
        data-testid="tl-hit"
        role="slider"
        aria-label={tt('playerTimeline')}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(tl.positionPct)}
        aria-busy={pending ? 'true' : undefined}
        onPointerDown={canSeek ? onDown : undefined}
        onPointerMove={canSeek ? onMove : undefined}
        onPointerUp={canSeek ? onUp : undefined}
        onPointerCancel={canSeek ? () => { drag.current = null; setPreview(null) } : undefined}
        style={{ position: 'relative', flex: 1, height: boxH, cursor: onSeekPct && tl.seekable ? 'pointer' : undefined, touchAction: 'none' }}
      >
        <div data-testid="tl-track" style={{ position: 'absolute', left: 0, right: 0, top: (boxH - trackH) / 2, height: trackH, borderRadius: trackH, overflow: 'hidden', background: P2.track }}>
          <div data-testid="tl-uncached" style={{ position: 'absolute', top: 0, bottom: 0, left: 0, width: `${tl.uncachedEnd}%`, background: P2.trackUncached }} />
          <div data-testid="tl-seen" style={{ position: 'absolute', top: 0, bottom: 0, left: `${tl.uncachedEnd}%`, width: `${seen}%`, background: tone, transition: 'background .4s' }} />
          <div data-testid="tl-ahead" style={{ position: 'absolute', top: 0, bottom: 0, left: `${tl.positionPct}%`, width: `${ahead}%`, background: P2.behindAhead }} />
        </div>
        <div data-testid="tl-live-tick" style={{ position: 'absolute', left: `${tl.livePct}%`, top: tv ? 7 : (boxH - (size.trackH + 10)) / 2, width: tv ? 5 : 3, height: tv ? 30 : size.trackH + 10, marginLeft: tv ? -2.5 : -1.5, borderRadius: 3, background: P2.live }} />
        {tl.seekable ? (
          // Byter linjen skala flyttas pricken direkt: ingen övergång på `left` (handoffen: animera inte pricken över hela linjen).
          <div data-testid="tl-knob" style={{ position: 'absolute', left: `${knobPct}%`, top: boxH / 2, width: knob, height: knob, transform: 'translate(-50%, -50%)', borderRadius: '50%', background: '#fff', boxShadow: focused ? `0 0 0 ${tv ? 8 : 4}px ${tl.isLive ? 'rgba(239,68,68,.4)' : 'rgba(250,204,21,.4)'}` : '0 1px 4px rgba(0,0,0,.5)', opacity: pending ? 0.6 : 1 }} />
        ) : null}
        {tl.seekable && focused ? (
          <span data-testid="tl-bubble" style={{ position: 'absolute', left: `${tl.positionPct}%`, bottom: tv ? 56 : boxH + 6, transform: `translateX(${tl.positionPct > 92 ? '-100%' : tl.positionPct < 8 ? '0' : '-50%'})`, padding: tv ? '10px 22px' : '5px 10px', borderRadius: tv ? 14 : 8, background: 'rgba(4,6,10,.88)', border: `1px solid ${P2.lineEdge}`, color: P2.text, fontSize: tv ? 30 : 14, fontWeight: 600, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
            {clock(tl.position)}{tl.isLive ? '' : ` · ${formatLag(lag)}`}
          </span>
        ) : null}
      </div>
      {labels ? <span data-testid="tl-to" style={{ ...labelStyle, textAlign: 'right' }}>{toLabel}</span> : null}
    </div>
  )
}
