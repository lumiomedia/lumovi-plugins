'use client'

import type { ReactNode } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock, progressOf } from '../../live-tv-ui'
import { displayTitle } from '../../display-title'
import { qualityFromName } from '../../live-tv-model'
import { fallbackCandidates } from '../../stream-fallback'
import { currentMatchSources, matchesForPlayer } from '../../sport/tv/player-sport'
import { rankedSources } from '../../sport/sport-day-model'
import type { MatchSource, SportMatch } from '../../sport/sport-model'
import { favouriteRowChannels } from '../player-chrome-parts'
import type { LiveTvPlayerTvProps, PlayerSportProps } from '../tv-player-types'
import { useTvText } from '../tv-strings'
import { P2, P2_FOCUS_RING, glassSurface } from './tokens'
import { P2Icon } from './icons'
import { LogoPlate } from './logo-plate'
import { cleanChannelName, cleanProgrammeTitle } from './title-clean'
import type { PanelTab } from './player-nav'

/** Så många rader ritas åt gången; listan kan vara tiotusentals kanaler. */
export const PANEL_WINDOW = 8
/** Högst så många rutor i multiview. */
const MAX_TOGETHER = 4

/* ------------------------------------------------------------------ källor */

export interface PlayerSource {
  key: string
  label: string
  /** Spellistans namn för matchkällor; null för varianter i samma lista. */
  origin: string | null
  quality: string | null
  current: boolean
  /** Kanalen källan sänder på, för logotypplattan. */
  channel: Pick<M3uChannel, 'name' | 'logo' | 'logoFallback'>
  pick(): void
}

/**
 * Kanalens källor: matchens källor när kanalen sänder en match, annars samma
 * kanal i andra kvaliteter i listan (det spelaren själv byter till när en
 * ström hackar). Färre än två = ingen lista och ingen knapp. Serveradresser
 * visas aldrig.
 */
export function playerSources(channel: M3uChannel, tv: Pick<LiveTvPlayerTvProps, 'sport' | 'neighbours' | 'onSwitchChannel'>, nowMs: number): PlayerSource[] {
  const key = channelKey(channel)
  const sport = tv.sport
  const match = sport ? currentMatchSources(sport, key, nowMs) : null
  if (sport && match) {
    return match.sources.map((s) => ({ key: s.channelKey, label: s.name, origin: sport.playlistName(s.sourceId), quality: s.quality, current: s.channelKey === key, channel: { name: s.name, logo: s.logo }, pick: () => sport.onSwitchSource(s) }))
  }
  const variants = fallbackCandidates(channel, { sportSources: [], channels: tv.neighbours, tried: new Set() })
  if (variants.length === 0) return []
  return [channel, ...variants].map((c) => ({ key: channelKey(c), label: c.name, origin: null, quality: qualityFromName(c), current: channelKey(c) === key, channel: c, pick: () => tv.onSwitchChannel(c) }))
}

/** "FHD 1/4": kvaliteten och vilken källa av hur många som spelas. */
export function sourceButtonLabel(sources: PlayerSource[], quality: string | null): string {
  const at = Math.max(0, sources.findIndex((s) => s.current)) + 1
  return [quality, `${at}/${sources.length}`].filter(Boolean).join(' ')
}

/* ------------------------------------------------------------------ modell */

export type PanelRow =
  | { kind: 'channel'; channel: M3uChannel; playing: boolean }
  | { kind: 'match'; match: SportMatch; live: boolean; playing: boolean }
  | { kind: 'together'; count: number }
  | { kind: 'source'; source: PlayerSource }
  | { kind: 'empty' }

export interface PanelModel {
  rows: PanelRow[]
  count: number
  /** Raden för det som spelas (0 när det inte finns i listan). */
  playingRow: number
  /** Rader med multiviewknapp: raderna 0 … multiRows − 1. */
  multiRows: number
}

/** Kanalen en match visas på i multiview: bästa källan som finns i spellistan. */
export function multiviewKeyFor(match: SportMatch, sport: Pick<PlayerSportProps, 'overrides' | 'isKnownChannel'>): string | null {
  return rankedSources(match, sport.overrides).find((s: MatchSource) => sport.isKnownChannel(s.channelKey))?.channelKey ?? null
}

export function panelModel(a: { tab: PanelTab; channel: M3uChannel; tv: LiveTvPlayerTvProps; sources: PlayerSource[]; nowMs: number; picked: ReadonlySet<string> }): PanelModel {
  const key = channelKey(a.channel)
  if (a.tab === 'channels') {
    const rows: PanelRow[] = favouriteRowChannels(a.channel, a.tv).map((channel) => ({ kind: 'channel', channel, playing: channelKey(channel) === key }))
    return { rows, count: rows.length, playingRow: Math.max(0, rows.findIndex((r) => r.kind === 'channel' && r.playing)), multiRows: 0 }
  }
  if (a.tab === 'matches') {
    const lists = a.tv.sport ? matchesForPlayer(a.tv.sport.matches, key, a.nowMs) : { onChannel: [], live: [], later: [] }
    const matches: PanelRow[] = [
      ...lists.onChannel.map((match): PanelRow => ({ kind: 'match', match, live: true, playing: true })),
      ...lists.live.map((match): PanelRow => ({ kind: 'match', match, live: true, playing: false })),
      ...lists.later.map((match): PanelRow => ({ kind: 'match', match, live: false, playing: false })),
    ]
    if (matches.length === 0) return { rows: [{ kind: 'empty' }], count: 1, playingRow: 0, multiRows: 0 }
    const together = matches.filter((r) => r.kind === 'match' && a.picked.has(r.match.id)).length
    const rows = together >= 2 ? [...matches, { kind: 'together', count: Math.min(MAX_TOGETHER, together) } as PanelRow] : matches
    return { rows, count: rows.length, playingRow: 0, multiRows: matches.length }
  }
  const rows: PanelRow[] = a.sources.map((source) => ({ kind: 'source', source }))
  return { rows, count: rows.length, playingRow: Math.max(0, a.sources.findIndex((s) => s.current)), multiRows: 0 }
}

/* --------------------------------------------------------------- komponent */

const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

/**
 * Panelen (handoffen, tv-04–06): Channels, Matches och Sources delar EN
 * panel till vänster; inga rader ligger permanent över bilden. Vitt = fokus,
 * mörkblått = det som spelas eller är på — båda kan synas samtidigt.
 * Ritar bara ett fönster av rader runt fokus. Mått ur TV.dc.html.
 */
export function SidePanel({ tab, tabs, row, col, tv, model, picked, nowMs, onRow, onTab }: {
  tab: PanelTab
  tabs: readonly PanelTab[]
  /** −1 = flikraden. */
  row: number
  col: 0 | 1
  channel: M3uChannel
  tv: LiveTvPlayerTvProps
  model: PanelModel
  /** Matcher markerade för multiview (match-id). */
  picked: ReadonlySet<string>
  nowMs: number
  /** Pekarklick på en rad (col 1 = multiviewknappen) eller en flik. */
  onRow?(row: number, col: 0 | 1): void
  onTab?(tab: PanelTab): void
}) {
  const { tt } = useTvText()
  const tabLabel: Record<PanelTab, string> = { channels: tt('playerChannels'), matches: tt('playerMatches'), sources: tt('playerSources') }
  const start = Math.max(0, Math.min(Math.max(0, row) - 3, model.count - PANEL_WINDOW))
  const visible = model.rows.slice(start, start + PANEL_WINDOW)

  const rowBox = (index: number, playing: boolean, children: ReactNode, focusedHere = row === index && col === 0) => {
    const colours = focusedHere ? { background: P2.focus, color: P2.onFocus, boxShadow: P2_FOCUS_RING } : playing ? { background: P2.selected, color: P2.text } : { background: 'transparent', color: P2.text }
    return <div data-testid="p2-row" aria-current={playing ? 'true' : undefined} onClick={onRow ? () => onRow(index, 0) : undefined} style={{ cursor: onRow ? 'pointer' : undefined, flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 26, height: 100, padding: '0 24px', boxSizing: 'border-box', borderRadius: 18, ...colours }}>{children}</div>
  }
  const sub = (focusedHere: boolean) => (focusedHere ? P2.onFocusSecondary : P2.textMutedTv)

  const drawRow = (r: PanelRow, index: number) => {
    const focusedHere = row === index && col === 0
    if (r.kind === 'channel') {
      // nowFor anropas bara för rader som ritas.
      const programme = tv.nowFor(r.channel).now
      const title = displayTitle(programme?.title)
      const left = programme ? Math.max(0, Math.ceil((programme.stop - nowMs) / 60_000)) : null
      return rowBox(index, r.playing, <>
        <LogoPlate channel={r.channel} width={96} height={62} radius={12} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 30, fontWeight: 600, ...ONE_LINE }}>{cleanChannelName(r.channel.name).name}</span>
          {title ? <span style={{ fontSize: 25, color: sub(focusedHere), ...ONE_LINE }}>{cleanProgrammeTitle(title).title}</span> : null}
        </span>
        {programme && left !== null ? (
          <span style={{ flex: 'none', width: 130, display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 10 }}>
            <span style={{ fontSize: 25, fontWeight: 600, color: sub(focusedHere) }}>{tt('minutesShort', { min: left })}</span>
            <span style={{ width: 130, height: 6, borderRadius: 3, background: P2.progressRail }}>
              <span style={{ display: 'block', height: 6, borderRadius: 3, width: `${Math.round(progressOf(programme.start, programme.stop, nowMs) * 100)}%`, background: focusedHere ? P2.progressOnFocus : P2.progress }} />
            </span>
          </span>
        ) : null}
      </>)
    }
    if (r.kind === 'match') {
      const title = r.match.home && r.match.away ? `${r.match.home} – ${r.match.away}` : r.match.event ?? r.match.league
      const multiFocused = row === index && col === 1
      const marked = picked.has(r.match.id)
      return (
        <>
          {rowBox(index, r.playing, <>
            <span style={{ flex: 'none', width: 110, fontSize: 25, fontWeight: 600, color: r.live ? P2.liveText : sub(focusedHere) }}>{r.live ? tt('live') : formatClock(r.match.start, tv.locale)}</span>
            <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
              <span style={{ fontSize: 30, fontWeight: 600, ...ONE_LINE }}>{title}</span>
              <span style={{ fontSize: 25, color: sub(focusedHere), ...ONE_LINE }}>{r.match.league}</span>
            </span>
          </>)}
          <div data-testid="p2-multi" role="button" aria-label={tt('menuMultiview')} aria-pressed={marked} onClick={onRow ? () => onRow(index, 1) : undefined} style={{ cursor: onRow ? 'pointer' : undefined, flex: 'none', width: 100, height: 100, borderRadius: 18, display: 'grid', placeItems: 'center', background: multiFocused ? P2.focus : marked ? P2.selectedStrong : P2.surfaceChip, color: P2.text, boxShadow: multiFocused ? P2_FOCUS_RING : undefined }}>
            <P2Icon name={marked ? 'check' : 'multiview'} size={40} />
          </div>
        </>
      )
    }
    if (r.kind === 'together') {
      return rowBox(index, false, <><P2Icon name="multiview" size={40} /><span style={{ fontSize: 30, fontWeight: 600 }}>{tt('playerWatchTogether', { n: r.count })}</span></>)
    }
    if (r.kind === 'source') {
      return rowBox(index, r.source.current, <>
        <LogoPlate channel={r.source.channel} width={96} height={62} radius={12} />
        <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
          <span style={{ fontSize: 30, fontWeight: 600, ...ONE_LINE }}>{r.source.label}</span>
          {r.source.origin ? <span style={{ fontSize: 25, color: sub(focusedHere), ...ONE_LINE }}>{r.source.origin}</span> : null}
        </span>
        {r.source.quality ? <span style={{ flex: 'none', padding: '3px 14px', borderRadius: 9, border: '2px solid rgba(255,255,255,.32)', fontSize: 23, fontWeight: 600 }}>{r.source.quality}</span> : null}
        {r.source.current ? <span data-p2-check="" style={{ flex: 'none', display: 'grid' }}><P2Icon name="check" size={40} /></span> : null}
      </>)
    }
    return <div data-testid="p2-row" style={{ flex: 1, padding: '30px 24px', fontSize: 30, color: P2.textMutedTv }}>{tt('playerNoLiveMatches')}</div>
  }

  return (
    <div data-testid="p2-panel" style={{ pointerEvents: 'auto', position: 'absolute', left: 0, top: 0, bottom: 0, width: 1044, boxSizing: 'border-box', borderRadius: '0 36px 36px 0', color: P2.text, ...glassSurface('tv'), borderLeft: 0 }}>
      <section aria-label={tabLabel[tab]} style={{ position: 'absolute', left: 72, top: 56, width: 900, display: 'flex', flexDirection: 'column', gap: 26 }}>
        <div role="tablist" style={{ display: 'flex', gap: 12, paddingLeft: 12 }}>
          {tabs.map((t) => {
            const selected = t === tab
            const focusedTab = selected && row < 0
            return (
              <div key={t} role="tab" aria-selected={selected} data-p2-tab={t} onClick={onTab ? () => onTab(t) : undefined} style={{ cursor: onTab ? 'pointer' : undefined, height: 68, padding: '0 28px', boxSizing: 'border-box', borderRadius: 16, display: 'flex', alignItems: 'center', fontSize: 28, fontWeight: 600, boxShadow: focusedTab ? P2_FOCUS_RING : undefined, background: focusedTab ? P2.focus : selected ? 'rgba(255,255,255,.10)' : 'transparent', color: focusedTab ? P2.onFocus : selected ? P2.text : P2.textMutedTv }}>{tabLabel[t]}</div>
            )
          })}
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
          {visible.map((r, i) => (
            <div key={start + i} style={{ display: 'flex', alignItems: 'center', gap: 14 }}>{drawRow(r, start + i)}</div>
          ))}
        </div>
      </section>
    </div>
  )
}
