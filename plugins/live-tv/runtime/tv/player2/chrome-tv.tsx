'use client'

import { useEffect, useRef, useState } from 'react'
import { channelKey } from '../../live-tv-data'
import { formatClock } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { useChannelRecording } from '../../use-channel-recording'
import { liveSleepLabel } from '../../use-live-sleep'
import { RecordingErrorNote } from '../recording-error-note'
import { useTvText } from '../tv-strings'
import { TV } from '../tv-ui'
import type { TvPlayerChromeProps } from '../tv-player-chrome'
import { P2, P2_SCRIM } from './tokens'
import { getTimeline, nextBufferAnchor, timelineInput, type BufferAnchor } from './timeline-model'
import { cleanChannelName, cleanEventChannel, cleanProgrammeTitle } from './title-clean'
import { NAV_INITIAL, type NavState } from './player-nav'
import { PlayerTimeline } from './timeline'
import { TitleBlock } from './title-block'
import { NextBlock } from './next-block'
import { ControlRow, controlIds } from './control-row'

/** Kromens egen sekundklocka: modellens klocka tickar en gång i minuten, tidslinjen behöver sekunder. */
function useSecondClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

/** De gamla överläggen (inspelningsfel) är ritade i 1,4× på TV. */
const legacyPs = (n: number) => Math.round(n * 1.4)

/**
 * Live-spelarens krom på TV (handoffen 2026-12-27). Nerifrån och upp:
 * knapprad, tidslinje, titelblock med Next till höger. Inga rader ligger
 * permanent över bilden: kanaler, matcher och källor delar en panel.
 *
 * Allt som ritas här styrs av `nav` (player-nav.ts). Roten tar inte pekaren
 * och inga element tar DOM-fokus: fjärren äger spelaren.
 */
export function TvPlayerChromeTv({ channel, tv, controls, paused, onClose, initialNav }: TvPlayerChromeProps & { initialNav?: NavState }) {
  const { tt } = useTvText()
  const [nav] = useState<NavState>(initialNav ?? NAV_INITIAL)
  const info = tv.nowFor(channel)
  // Låst inspelning (Plus): förklaringens knapp stänger spelaren innan Inställningar öppnas.
  const rec = useChannelRecording(channel, info.now, tv.nowMs, { beforeOpenSettings: onClose })
  const barOpen = nav.mode === 'controls' || nav.mode === 'timeline'
  const nowMs = useSecondClock(barOpen)

  // Cachens start som klockslag, förankrad per kanal (se nextBufferAnchor).
  const key = channelKey(channel)
  const anchor = useRef<{ key: string; at: BufferAnchor | null }>({ key, at: null })
  if (anchor.current.key !== key) anchor.current = { key, at: null }
  const ts = controls?.timeshift
  anchor.current.at = ts ? nextBufferAnchor(anchor.current.at, { now: nowMs / 1000, length: ts.range.end - ts.range.start }) : null

  const input = timelineInput({ nowMs, timeshift: ts, anchor: anchor.current.at, programme: info.now, scrubbing: nav.mode === 'timeline' })
  const tl = getTimeline(input)
  const behind = tl.seekable && !tl.isLive

  const names = cleanChannelName(channel.name)
  const event = cleanEventChannel(channel.name)
  const channelName = event?.title ?? names.name
  const rawTitle = displayTitle(info.now?.title)
  const cleaned = rawTitle ? cleanProgrammeTitle(rawTitle) : null
  const number = tv.channelNumber != null ? String(tv.channelNumber) : null
  // Utan program är kanalnamnet rubriken; kanalraden bär då bara numret.
  const channelLine = cleaned ? [number, channelName].filter(Boolean).join(' · ') : number
  const minutesLeft = info.now ? Math.max(0, Math.ceil((info.now.stop - nowMs) / 60_000)) : null
  const meta = [cleaned?.kind ?? null, minutesLeft !== null ? tt('playerMinLeft', { n: minutesLeft }) : null].filter(Boolean).join(' · ') || null
  const nextTitle = displayTitle(info.next?.title)

  const ids = controlIds({ behind, hasMatches: !!tv.sport, hasSources: false, hasAv: !!controls?.av, canRecord: rec.enabled })
  const sleepOn = controls?.sleep && controls.sleep.mode !== 'off' && controls.sleep.remainingMin != null

  return (
    <div data-p2="tv" tabIndex={-1} style={{ position: 'absolute', inset: 0, zIndex: 30, pointerEvents: 'none', outline: 'none', color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>
      {barOpen ? (
        <div data-testid="p2-bar" style={{ position: 'absolute', inset: 0, background: P2_SCRIM.tv }}>
          <div style={{ position: 'absolute', left: 96, right: 96, bottom: 56, display: 'flex', flexDirection: 'column', gap: 30 }}>
            {rec.error ? <RecordingErrorNote error={rec.error} ps={legacyPs} tt={tt} onOpenSupporter={rec.openSupporter} /> : null}
            <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-between', gap: 60 }}>
              <TitleBlock
                channel={channel}
                channelLine={channelLine}
                title={cleaned?.title ?? channelName}
                quality={tv.quality ?? names.quality}
                meta={meta}
                recSeconds={rec.active ? (nowMs - (rec.active.startedAt ?? rec.active.startAt)) / 1000 : null}
                surface="tv"
              />
              {info.next && nextTitle ? <NextBlock label={`${tt('playerNext')} ${formatClock(info.next.start, tv.locale)}`} title={cleanProgrammeTitle(nextTitle).title} hidden={nav.mode === 'timeline'} tv /> : null}
            </div>
            <PlayerTimeline tl={tl} surface="tv" focused={nav.mode === 'timeline'} pending={false} lag={input.lag} locale={tv.locale} />
            <ControlRow
              ids={ids}
              focus={nav.mode === 'controls' ? nav.focus : null}
              paused={paused}
              live={!behind}
              behindLag={input.lag}
              state={{
                recording: !!rec.active,
                recordLocked: rec.locked,
                sleepLabel: sleepOn && controls?.sleep ? liveSleepLabel(controls.sleep, tt) : null,
                pictureLabel: controls?.aspectLabel ?? '',
                sourceLabel: null,
                matchCount: null,
              }}
              surface="tv"
            />
          </div>
        </div>
      ) : null}
    </div>
  )
}
