'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock, progressOf } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { AUDIO_DELAY_MAX_MS, AUDIO_DELAY_STEP_MS, trackLabel } from '../../av-prefs'
import { isReminded, toggleReminder } from '../../reminders'
import type { EpgProgramme } from '../../epg/types'
import type { LiveAv } from '../../use-live-av'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { useTvText } from '../tv-strings'
import { P2 } from './tokens'
import { P2Icon } from './icons'
import { LogoPlate } from './logo-plate'
import { cleanChannelName, cleanProgrammeTitle, splitEpisode } from './title-clean'
import { multiviewKeyFor, type PanelRow } from './side-panel'

/*
  Listorna som pekarytorna (desktop, telefon liggande och stående) delar:
  panelens rader, ljud och undertexter, och tablåns rader. TV ritar sina egna
  (side-panel.tsx, guide-sheet.tsx, av-panel-tv.tsx) eftersom fjärren styr
  fokus där; här trycker eller klickar man direkt.
*/

const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
export const NO_BUTTON: CSSProperties = { border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }
const formatDelay = (ms: number) => (ms > 0 ? `+${ms} ms` : `${ms} ms`)

/** Panelens rader: kanaler, matcher (med multiviewknapp) och källor. Raden "Watch N together" ritas av ytan själv. */
export function PanelRows({ rows, tv, picked, onPick, onMark, textScale = 1 }: {
  rows: PanelRow[]
  tv: LiveTvPlayerTvProps
  picked: ReadonlySet<string>
  onPick(row: PanelRow): void
  onMark(matchId: string): void
  /** Synlägets textskala (telefon); 1 annars. */
  textScale?: number
}) {
  const { tt } = useTvText()
  const fs = (px: number) => Math.round(px * textScale)
  const pickRow = onPick
  const markMatch = onMark
  const rowStyle = (active: boolean, playing: boolean): CSSProperties => ({ flex: 'none', display: 'flex', alignItems: 'center', borderRadius: 10, background: playing ? P2.selected : active ? P2.surfaceHover : 'transparent' })
  const [hoverRow, setHoverRow] = useState<number | null>(null)
  const drawRow = (r: PanelRow, i: number): ReactNode => {
    const hover = { onMouseEnter: () => setHoverRow(i), onMouseLeave: () => setHoverRow((h) => (h === i ? null : h)) }
    const body = (playing: boolean, children: ReactNode) => (
      <button type="button" data-testid="p2-row" aria-current={playing ? 'true' : undefined} onClick={() => pickRow(r)} style={{ ...NO_BUTTON, flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 14, minHeight: 64, padding: '8px 12px', background: 'transparent', color: P2.text, textAlign: 'left' }}>{children}</button>
    )
    if (r.kind === 'channel') {
      const programme = tv.nowFor(r.channel).now
      const title = displayTitle(programme?.title)
      return (
        <div key={i} {...hover} style={rowStyle(hoverRow === i, r.playing)}>
          {body(r.playing, <>
            <LogoPlate channel={r.channel} width={46} height={34} radius={6} />
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: fs(15), fontWeight: 500, ...ONE_LINE }}>{cleanChannelName(r.channel.name).name}</span>
              {title ? <span style={{ fontSize: fs(13), color: P2.textMuted, ...ONE_LINE }}>{cleanProgrammeTitle(title).title}</span> : null}
              {programme ? <span style={{ display: 'block', height: 3, marginTop: 3, borderRadius: 2, background: P2.progressRail }}><span style={{ display: 'block', height: 3, borderRadius: 2, width: `${Math.round(progressOf(programme.start, programme.stop, tv.nowMs) * 100)}%`, background: P2.progress }} /></span> : null}
            </span>
            {programme ? <span style={{ flex: 'none', fontSize: 13, fontWeight: 500, color: P2.textMuted }}>{formatClock(programme.stop, tv.locale)}</span> : null}
          </>)}
        </div>
      )
    }
    if (r.kind === 'match') {
      const title = r.match.home && r.match.away ? `${r.match.home} – ${r.match.away}` : r.match.event ?? r.match.league
      const marked = picked.has(r.match.id)
      const canMulti = tv.sport ? multiviewKeyFor(r.match, tv.sport) !== null : false
      return (
        <div key={i} {...hover} style={rowStyle(hoverRow === i, r.playing)}>
          {body(r.playing, <>
            <span style={{ flex: 'none', width: 46, fontSize: 15, fontWeight: 600, color: r.live ? P2.liveText : P2.textSecondary }}>{r.live ? tt('live') : formatClock(r.match.start, tv.locale)}</span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: fs(15), fontWeight: 500, ...ONE_LINE }}>{title}</span>
              <span style={{ fontSize: fs(13), color: P2.textMuted, ...ONE_LINE }}>{r.match.league}</span>
            </span>
          </>)}
          {canMulti ? (
            <button type="button" data-testid="p2-multi" aria-label={tt('menuAddMultiview')} aria-pressed={marked} onClick={() => markMatch(r.match.id)} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, marginRight: 10, borderRadius: 10, background: marked ? P2.selectedStrong : P2.surfaceChip, color: P2.text, display: 'grid', placeItems: 'center' }}>
              <P2Icon name={marked ? 'check' : 'multiview'} size={22} />
            </button>
          ) : null}
        </div>
      )
    }
    if (r.kind === 'source') {
      return (
        <div key={i} {...hover} style={rowStyle(hoverRow === i, r.source.current)}>
          {body(r.source.current, <>
            <LogoPlate channel={r.source.channel} width={46} height={34} radius={6} />
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: fs(15), fontWeight: 500, ...ONE_LINE }}>{r.source.label}</span>
              {r.source.origin ? <span style={{ fontSize: fs(13), color: P2.textMuted, ...ONE_LINE }}>{r.source.origin}</span> : null}
            </span>
            {r.source.quality ? <span style={{ flex: 'none', padding: '2px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,.3)', fontSize: 12, fontWeight: 600 }}>{r.source.quality}</span> : null}
            {r.source.current ? <P2Icon name="check" size={22} /> : null}
          </>)}
        </div>
      )
    }
    if (r.kind === 'together') return null
    return <p key={i} data-testid="p2-row" style={{ margin: 0, padding: '18px 12px', fontSize: 15, color: P2.textMuted }}>{tt('playerNoLiveMatches')}</p>
  }
  return <>{rows.map(drawRow)}</>
}

/** Ljud, undertexter och ljudsynk som knappar. Valen sparas per kanal, och panelen säger det. */
export function AvOptions({ av, locale }: { av: LiveAv; locale: string }) {
  const { tt } = useTvText()
  const tv = { locale }
  const label = (t: (typeof av.audio)[number], i: number) => trackLabel(t, tv.locale, tt('avTrackN', { n: i + 1 }))
  const loading = av.audio.length === 0 && av.subs.length === 0
  const option = (key: string, text: string, on: boolean, run: () => void) => (
    <button key={key} type="button" data-testid="p2-av-option" aria-pressed={on} onClick={run} style={{ ...NO_BUTTON, flex: '1 1 30%', height: 52, padding: '0 12px', borderRadius: 10, background: on ? P2.selected : P2.surfaceChip, color: P2.text, fontSize: 15, fontWeight: 500, ...ONE_LINE }}>{text}</button>
  )
  const group = (head: string, children: ReactNode) => (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}><span style={{ fontSize: 14, fontWeight: 500, color: P2.textMuted }}>{head}</span>{children}</div>
  )
  const note = (text: string) => <span style={{ fontSize: 14, color: P2.textMuted }}>{text}</span>
  const step = (aria: string, d: string, delta: number) => (
    <button type="button" aria-label={aria} onClick={() => av.setDelay(Math.max(-AUDIO_DELAY_MAX_MS, Math.min(AUDIO_DELAY_MAX_MS, av.delayMs + delta)))} style={{ ...NO_BUTTON, width: 60, height: 52, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}>
      <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d={d} /></svg>
    </button>
  )
  return (
    <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', padding: '0 22px 18px', display: 'flex', flexDirection: 'column', gap: 16 }}>
      {group(tt('audioLabel'), av.audio.length > 1
        ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{av.audio.map((t, i) => option(`a${t.id}`, label(t, i), t.id === av.selectedAudio, () => av.chooseAudio(t.id)))}</div>
        : note(loading ? tt('avLoading') : tt('avOneAudio')))}
      {group(tt('avSubtitles'), av.subs.length > 0
        ? <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>{option('s-off', tt('avSubsOff'), av.selectedSub === null, () => av.chooseSub(null))}{av.subs.map((t, i) => option(`s${t.id}`, label(t, i), t.id === av.selectedSub, () => av.chooseSub(t.id)))}</div>
        : note(loading ? tt('avLoading') : tt('avNoSubs')))}
      {group(tt('avSync'), (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', height: 52, borderRadius: 10, background: P2.surfaceChip }}>
          {step(tt('avSyncEarlier'), 'M6 12h12', -AUDIO_DELAY_STEP_MS)}
          <span data-testid="av-delay" style={{ fontSize: 17, fontWeight: 600 }}>{formatDelay(av.delayMs)}</span>
          {step(tt('avSyncLater'), 'M6 12h12M12 6v12', AUDIO_DELAY_STEP_MS)}
        </div>
      ))}
      {av.hasChannelChoice ? <button type="button" onClick={av.applyToAll} style={{ ...NO_BUTTON, height: 44, borderRadius: 10, background: P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 500 }}>{tt('avApplyAll')}</button> : null}
      <span style={{ fontSize: 13, color: P2.textMuted }}>{tt('avSavedHere')}</span>
    </div>
  )
}

/** Tablåns rader för pekarytorna: hela beskrivningen, Remind me på kommande, Watch channel på en annan kanals pågående program. */
export function GuideRows({ rows, loading, gChannel, playingKey, tv, onWatch, compact = false }: {
  rows: EpgProgramme[]
  loading: boolean
  /** Kanalen vars tablå visas. */
  gChannel: M3uChannel
  playingKey: string
  tv: Pick<LiveTvPlayerTvProps, 'nowMs' | 'locale'>
  onWatch(channel: M3uChannel): void
  /** Smal yta (stående telefon): tätare rad och knappen under texten. */
  compact?: boolean
}) {
  const { tt } = useTvText()
  const guide = { rows, loading }
  const m = { key: playingKey }
  const switchChannel = onWatch
  return (
    <>
      {guide.rows.length === 0 && !guide.loading ? <p style={{ margin: 0, padding: 28, fontSize: 16, color: P2.textMutedTv }}>{tt('playerNoGuideForChannel')}</p> : null}
      {guide.rows.map((p, i) => {
        const current = p.start <= tv.nowMs && p.stop > tv.nowMs
        const cleaned = cleanProgrammeTitle(displayTitle(p.title) ?? p.title)
        const split = splitEpisode(p.description ?? '')
        const kindLine = [cleaned.kind, split.episode].filter(Boolean).join(' · ')
        const set = !current && isReminded(gChannel, p)
        const otherChannel = channelKey(gChannel) !== m.key
        return (
          <div key={`${p.start}-${i}`} data-testid="p2-guide-row" aria-current={current ? 'true' : undefined} style={{ position: 'relative', display: 'flex', alignItems: 'center', flexWrap: compact ? 'wrap' : undefined, gap: compact ? '8px 12px' : 28, minHeight: compact ? 72 : 96, boxSizing: 'border-box', padding: compact ? '12px 16px' : '14px 28px', borderBottom: `1px solid ${P2.lineRow}`, background: current ? P2.selected : 'transparent' }}>
            <div style={{ flex: 'none', width: compact ? 58 : 92, alignSelf: 'flex-start', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: compact ? 16 : 19, fontWeight: 600 }}>{formatClock(p.start, tv.locale)}</span>
              <span style={{ fontSize: 14, color: P2.textMuted }}>{formatClock(p.stop, tv.locale)}</span>
            </div>
            <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 4 }}>
              <div style={{ display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: '2px 14px' }}>
                <span style={{ fontSize: compact ? 16 : 19, fontWeight: 600 }}>{cleaned.title}</span>
                {kindLine ? <span style={{ fontSize: 14, color: P2.textMuted }}>{kindLine}</span> : null}
              </div>
              {/* Beskrivningen skrivs ut i sin helhet; bara TV klipper den. */}
              {split.description ? <span style={{ fontSize: 15, lineHeight: 1.45, color: P2.textDescription }}>{split.description}</span> : null}
            </div>
            <span style={{ flex: 'none', fontSize: 15, fontWeight: 500, color: P2.textDescription, whiteSpace: 'nowrap' }}>
              {current ? tt('playerMinLeft', { n: Math.max(0, Math.ceil((p.stop - tv.nowMs) / 60_000)) }) : tt('minutesShort', { min: Math.round((p.stop - p.start) / 60_000) })}
            </span>
            {!current ? (
              <button type="button" aria-pressed={set} onClick={() => toggleReminder(gChannel, p)} style={{ ...NO_BUTTON, flex: compact ? '1 1 100%' : 'none', width: compact ? undefined : 156, height: 44, borderRadius: 10, background: set ? P2.selectedStrong : P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, whiteSpace: 'nowrap' }}>
                <P2Icon name={set ? 'check' : 'bell'} size={20} />{set ? tt('reminderSet') : tt('remindMe')}
              </button>
            ) : otherChannel ? (
              <button type="button" onClick={() => switchChannel(gChannel)} style={{ ...NO_BUTTON, flex: compact ? '1 1 100%' : 'none', width: compact ? undefined : 156, height: 44, borderRadius: 10, background: P2.focus, color: P2.text, fontSize: 14, fontWeight: 600 }}>{tt('playerWatchChannel')}</button>
            ) : null}
            {current ? <span aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 4, background: 'rgba(255,255,255,.14)' }}><span style={{ display: 'block', height: 4, width: `${Math.round(progressOf(p.start, p.stop, tv.nowMs) * 100)}%`, background: P2.progress }} /></span> : null}
          </div>
        )
      })}
    </>
  )
}
