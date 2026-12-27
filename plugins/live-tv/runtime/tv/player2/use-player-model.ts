'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { channelKey } from '../../live-tv-data'
import { formatClock } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { useChannelRecording } from '../../use-channel-recording'
import { liveSleepLabel } from '../../use-live-sleep'
import { isReminded, onRemindersChanged, toggleReminder } from '../../reminders'
import { matchesForPlayer, replayOnChannel } from '../../sport/tv/player-sport'
import type { TvPlayerChromeProps } from '../tv-player-chrome'
import { useTvText } from '../tv-strings'
import { getTimeline, nextBufferAnchor, seekBy as seekByModel, seekTo as seekToModel, timelineInput, type BufferAnchor } from './timeline-model'
import { cleanChannelName, cleanEventChannel, cleanProgrammeTitle } from './title-clean'
import { playerSources, sourceButtonLabel } from './side-panel'

/** Kromens egen sekundklocka: modellens klocka tickar en gång i minuten, tidslinjen behöver sekunder. */
export function useSecondClock(active: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])
  return now
}

/**
 * Det alla ytor (TV, desktop, mobil) läser ur spelaren: titelblockets texter,
 * tidslinjen med spolning, källor, matcher, inspelning, sömntimer och
 * påminnelsen för nästa program. Ytorna ritar olika men räknar likadant.
 * TV-kromen (chrome-tv.tsx) skrevs före den här och räknar ännu själv.
 */
export function usePlayerModel(a: Pick<TvPlayerChromeProps, 'channel' | 'tv' | 'controls' | 'paused' | 'onTogglePause' | 'onClose'> & {
  /** Linjen hovras, dras i eller har fokus: den visar bara cachen. */
  scrubbing: boolean
  /** Kontrollerna syns: sekundklockan går. */
  clockActive: boolean
}) {
  const { channel, tv, controls, paused, onTogglePause, onClose } = a
  const { tt } = useTvText()
  const key = channelKey(channel)
  const info = tv.nowFor(channel)
  // Låst inspelning (Plus): förklaringens knapp stänger spelaren innan Inställningar öppnas.
  const rec = useChannelRecording(channel, info.now, tv.nowMs, { beforeOpenSettings: onClose })
  const nowMs = useSecondClock(a.clockActive)

  // Cachens start som klockslag, förankrad per kanal (se nextBufferAnchor).
  const anchor = useRef<{ key: string; at: BufferAnchor | null }>({ key, at: null })
  if (anchor.current.key !== key) anchor.current = { key, at: null }
  const ts = controls?.timeshift
  anchor.current.at = ts ? nextBufferAnchor(anchor.current.at, { now: nowMs / 1000, length: ts.range.end - ts.range.start }) : null

  /** Dit vi just bad motorn spola: gäller tills motorn hunnit dit (högst 12 s; första spolningen på Android är långsam). */
  const [seekTarget, setSeekTarget] = useState<{ lag: number; until: number } | null>(null)
  const engine = timelineInput({ nowMs, timeshift: ts, anchor: anchor.current.at, programme: info.now, scrubbing: a.scrubbing })
  const target = seekTarget && Date.now() < seekTarget.until ? seekTarget : null
  const reached = target !== null && Math.abs(engine.lag - target.lag) <= 5
  useEffect(() => { if (reached) setSeekTarget(null) }, [reached])
  const input = target ? { ...engine, lag: target.lag } : engine
  const pending = target !== null && !reached
  const tl = getTimeline(input)
  const behind = tl.seekable && !tl.isLive

  const seekToLag = (lag: number) => {
    if (!ts) return
    setSeekTarget({ lag, until: Date.now() + 12_000 })
    if (lag <= 0) ts.onGoLive()
    else ts.onSeek(ts.range.end - lag)
  }
  /** Hoppa framåt/bakåt. Falskt = ingen cache att spola i. */
  const seekBy = (delta: number): boolean => {
    const next = seekByModel(input, delta)
    if (next === null) return false
    seekToLag(next)
    return true
  }
  /** Klick/drag på linjen, i procent av den skala som visas. */
  const seekPct = (pct: number) => {
    const next = seekToModel(input, tl, pct)
    if (next !== null) seekToLag(next)
  }
  /** Go live startar också uppspelningen om den var pausad (handoffen). */
  const goLive = () => { seekToLag(0); if (paused) onTogglePause() }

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
  const rawNext = displayTitle(info.next?.title)
  const next = info.next && rawNext ? { programme: info.next, title: cleanProgrammeTitle(rawNext).title, label: `${tt('playerNext')} ${formatClock(info.next.start, tv.locale)}` } : null

  const [, bumpReminders] = useState(0)
  useEffect(() => onRemindersChanged(() => bumpReminders((n) => n + 1)), [])
  const reminded = info.next ? isReminded(channel, info.next) : false
  const toggleRemind = () => { if (info.next) toggleReminder(channel, info.next) }

  // Listarbetet görs per kanal och minut, inte per omritning.
  const minute = Math.floor(tv.nowMs / 60_000)
  const { neighbours, sport: sportProps, onSwitchChannel } = tv
  /* eslint-disable react-hooks/exhaustive-deps */
  const sources = useMemo(() => playerSources(channel, { sport: sportProps, neighbours, onSwitchChannel }, minute * 60_000), [key, neighbours, sportProps, onSwitchChannel, minute])
  const liveMatches = useMemo(() => { if (!sportProps) return 0; const m = matchesForPlayer(sportProps.matches, key, minute * 60_000); return m.onChannel.length + m.live.length }, [key, sportProps, minute])
  const replayMatch = useMemo(() => (sportProps ? replayOnChannel(sportProps.replays ?? [], key, minute * 60_000) : null), [key, sportProps, minute])
  /* eslint-enable react-hooks/exhaustive-deps */
  const quality = tv.quality ?? names.quality
  const sleepOn = controls?.sleep && controls.sleep.mode !== 'off' && controls.sleep.remainingMin != null

  return {
    tt, key, info, rec, nowMs, input, tl, behind, pending, seekBy, seekPct, goLive,
    channelName, title: cleaned?.title ?? channelName, channelLine, quality, meta, next, reminded, toggleRemind,
    sources, sourceLabel: sources.length > 1 ? sourceButtonLabel(sources, quality) : null,
    liveMatches, replayMatch,
    // En repris (catch-up-adress eller en match som sänds i repris) är inte live.
    isReplay: tv.replay === true || replayMatch !== null,
    sleepLabel: sleepOn && controls?.sleep ? liveSleepLabel(controls.sleep, tt) : null,
    recSeconds: rec.active ? (nowMs - (rec.active.startedAt ?? rec.active.startAt)) / 1000 : null,
    seekable: tl.seekable,
  }
}

export type PlayerModel = ReturnType<typeof usePlayerModel>
