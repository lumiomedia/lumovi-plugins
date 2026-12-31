'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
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
import { P2, glassSurface } from './tokens'
import { P2Icon } from './icons'
import { LogoPlate } from './logo-plate'
import { cleanChannelName, cleanProgrammeTitle } from './title-clean'
import type { PanelTab } from './player-nav'

/** Så många rader ritas åt gången; listan kan vara tiotusentals kanaler. */
export const PANEL_WINDOW = 8
/**
 * TV-listans rader återanvänds: nyckeln är radens plats i en fast ring, inte kanalen. Vid ett steg
 * ner får raden som lämnar fönstret nästa kanals innehåll i stället för att rivas och byggas om.
 * Större än något fönster som ryms på 1080 px.
 */
const PANEL_SLOTS = 24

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

export function panelModel(a: {
  tab: PanelTab; channel: M3uChannel; tv: LiveTvPlayerTvProps; sources: PlayerSource[]; nowMs: number; picked: ReadonlySet<string>
  /**
   * Hela kanallistan i listans ordning, inte bara favoriterna och 25 kanaler åt varje håll
   * (Jerry på Mi Boxen 2026-12-28: "varför ser jag bara 49 kanaler? man hade velat nå alla").
   * Bara för ytor som ritar ett fönster av rader (TV): telefon och dator ritar alla rader de får.
   */
  all?: boolean
  /** Kanalerna när listan är filtrerad på en kategori (TV). Går före `all`. */
  channels?: readonly M3uChannel[]
}): PanelModel {
  const key = channelKey(a.channel)
  if (a.tab === 'channels') {
    const list = a.channels ? a.channels : !a.all ? favouriteRowChannels(a.channel, a.tv) : a.tv.neighbours.some((c) => channelKey(c) === key) ? a.tv.neighbours : [a.channel, ...a.tv.neighbours]
    const rows: PanelRow[] = list.map((channel) => ({ kind: 'channel', channel, playing: channelKey(channel) === key }))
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
const TWO_LINES = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as const

/** Panelens mått per yta (omgång 2). Desktop är tv × 0,75. */
export const PANEL_DIMS = {
  // Namn 23 och flikar 24, inte handoffens 22/21: appens TV-standard (Jerry 2026-12-28). Gäller TV-läget på dator.
  tv: { w: 860, radius: 28, padX: 56, padY: 50, rowH: 78, gap: 8, rowRadius: 14, rowPadX: 20, title: 23, sub: 19, label: 19, tracking: 1.5, logoW: 68, logoH: 42, logoR: 8, tab: 24, tabH: 54, num: 28, inner: 16, icon: 30, badge: 46, multi: 54 },
  // En riktig TV (Android TV-boxen): större kort och text. Måtten ovan var bra i TV-läget på datorn
  // men för små från soffan, och beskrivningarna gick inte att läsa (Jerry på Mi Boxen 2026-12-28).
  tvBox: { w: 980, radius: 28, padX: 56, padY: 46, rowH: 96, gap: 10, rowRadius: 16, rowPadX: 24, title: 28, sub: 24, label: 21, tracking: 1.5, logoW: 88, logoH: 54, logoR: 10, tab: 26, tabH: 58, num: 36, inner: 20, icon: 34, badge: 54, multi: 64 },
  // Telefonen (omgång 2, telefonens handoff): inget nummer i kortet, tryckytor minst 44 px.
  phone: { w: 0, radius: 0, padX: 16, padY: 0, rowH: 62, gap: 7, rowRadius: 14, rowPadX: 12, title: 15, sub: 13, label: 12, tracking: 1.1, logoW: 52, logoH: 34, logoR: 7, tab: 15, tabH: 44, num: 0, inner: 12, icon: 22, badge: 34, multi: 44 },
  phoneLandscape: { w: 440, radius: 22, padX: 16, padY: 14, rowH: 62, gap: 7, rowRadius: 14, rowPadX: 12, title: 15, sub: 13, label: 12, tracking: 1.1, logoW: 52, logoH: 34, logoR: 7, tab: 14, tabH: 38, num: 0, inner: 12, icon: 22, badge: 34, multi: 44 },
  desktop: { w: 645, radius: 21, padX: 42, padY: 38, rowH: 57, gap: 6, rowRadius: 10, rowPadX: 15, title: 16, sub: 14, label: 12, tracking: 1.1, logoW: 51, logoH: 32, logoR: 6, tab: 16, tabH: 38, num: 21, inner: 12, icon: 22, badge: 34, multi: 40 },
} as const
export type PanelSurface = keyof typeof PANEL_DIMS

/** Kortets yta: korallram = fokus, korallton = det som spelas, ljusare = pekaren över. */
export function cardColours(a: { focused: boolean; playing: boolean; hovered?: boolean; glow?: boolean }): CSSProperties {
  return {
    background: a.focused ? P2.focusCard : a.playing ? P2.selected : a.hovered ? 'rgba(252, 252, 255, .11)' : P2.card,
    border: `1px solid ${a.playing ? P2.selectedLine : P2.cardLine}`,
    outline: a.focused ? `2px solid ${P2.focusRingColor}` : 'none',
    outlineOffset: 2,
    boxShadow: a.focused && a.glow !== false ? P2.focusGlow : 'none',
  }
}

const BADGE_TONES = ['#2D5FC4', '#1F7A4D', '#8A6A12', '#B4232F', '#3A4256', '#236E63'] as const
/** "IFK Göteborg" → "IFK", "Rögle" → "RÖG". */
export function teamShort(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const first = words[0] ?? ''
  if (first.length <= 4 && first === first.toUpperCase() && /\p{L}/u.test(first)) return first
  return (first.length >= 3 ? first.slice(0, 3) : words.map((w) => w[0]).join('').slice(0, 3)).toUpperCase()
}
function Badge({ name, size, overlap }: { name: string; size: number; overlap: boolean }) {
  let hash = 0
  for (let i = 0; i < name.length; i += 1) hash = (hash * 31 + name.charCodeAt(i)) >>> 0
  return <span data-p2-badge="" aria-hidden="true" style={{ flex: 'none', width: size, height: size, marginLeft: overlap ? -Math.round(size * 0.22) : 0, borderRadius: '50%', display: 'grid', placeItems: 'center', background: BADGE_TONES[hash % BADGE_TONES.length], border: '2px solid rgba(20, 22, 30, .9)', boxSizing: 'border-box', color: '#fff', fontSize: Math.round(size * 0.3), fontWeight: 600 }}>{teamShort(name)}</span>
}

/**
 * Panelens innehåll (omgång 2, handoffen 2026-12-28): flikar, och varje kanal,
 * match och källa som ett kort. Korallram = fokus, korallton = det som spelas —
 * båda kan synas samtidigt. Kanalraden i fokus fälls ut med beskrivning, förlopp
 * och nästa program. Med pekare (`hover`) markeras raden bara: då är det kanalen
 * som spelas som är utfälld, så att raderna inte hoppar under pekaren.
 * Ritar bara ett fönster av rader runt fokus.
 */
export function PanelBody({ surface, tab, tabs, row, col, tv, model, picked, nowMs, onRow, onTab, hover = false, scroll = false, bare = false, expand, textScale = 1, onClose, filter }: {
  surface: PanelSurface
  tab: PanelTab
  tabs: readonly PanelTab[]
  /** −1 = flikraden. */
  row: number
  col: 0 | 1
  tv: LiveTvPlayerTvProps
  model: PanelModel
  /** Matcher markerade för multiview (match-id). */
  picked: ReadonlySet<string>
  nowMs: number
  /** Pekarklick på en rad (col 1 = multiviewknappen) eller en flik. */
  onRow?(row: number, col: 0 | 1): void
  onTab?(tab: PanelTab): void
  /** Pekarläge: raden under pekaren markeras, och bara kanalen som spelas är utfälld. */
  hover?: boolean
  /** Rita alla rader och låt listan rullas (desktop) i stället för ett fönster runt fokus. */
  scroll?: boolean
  /** Bara raderna, i vanligt flöde: ytan ritar flikarna själv och rullar listan (telefon stående). */
  bare?: boolean
  /** Vilken kanalrad som är utfälld. Förvalt: fokusraden, eller med pekare den som spelas. `none` på stående telefon, där informationen redan står ovanför. */
  expand?: 'focus' | 'playing' | 'none'
  /** Synläget (stor text) på telefon. */
  textScale?: number
  /** Stängknapp i flikraden (telefon liggande: panelen täcker Stäng och knappraden). */
  onClose?(): void
  /** Kanalfliken på TV: kategorifiltret. `menuRow` −1 = menyn stängd. */
  filter?: { items: readonly string[]; selected: number; menuRow: number; onToggle?(): void; onPick?(index: number): void; /** Pekaryta: rita alla val och låt menyn rullas, i stället för ett fönster runt fokus. */ scroll?: boolean }
}) {
  const { tt } = useTvText()
  const base = PANEL_DIMS[surface]
  const d = textScale === 1 ? base : { ...base, title: Math.round(base.title * textScale), sub: Math.round(base.sub * textScale), label: Math.round(base.label * textScale), tab: Math.round(base.tab * textScale) }
  const big = surface === 'tv' || surface === 'tvBox'
  const mode = expand ?? (hover ? 'playing' : 'focus')
  const [over, setOver] = useState<string | null>(null)
  const tabLabel: Record<PanelTab, string> = { channels: tt('playerChannels'), matches: tt('playerMatches'), sources: tt('playerSources') }
  const all = scroll || bare
  /*
    TV: listan fyller panelen ända ner. Hur många rader som ryms beror på raden i fokus — den
    fälls bara ut när kanalen har program, och blir högre med beskrivning och nästa program
    (mätt på Mi Boxen 2026-12-28: räknat på det högsta fallet stod tre rader tomma nedanför).
    En rad till ritas och klipps i nederkanten, så att det syns att listan fortsätter.
  */
  const tvList = big && !all
  const avail = 1080 - d.padY - d.tabH - (big ? 30 : 22) - 20
  let focusExtra = 0
  const focusedRow = tvList && mode === 'focus' && row >= 0 ? model.rows[row] : undefined
  if (focusedRow?.kind === 'channel') {
    const info = tv.nowFor(focusedRow.channel)
    if (info.now) focusExtra = Math.round(d.title * 1.3 + 2 + d.sub * 1.3 + d.inner * 2 + 10 + (info.now.description ? d.sub * 1.4 * 2 + 12 : 0) + d.sub * 1.3 + (info.next ? 12 + d.sub * 1.3 : 0)) - d.rowH
  }
  const headsExtra = tab === 'matches' ? Math.round((d.label * 1.4 + d.gap * 2) * 2) : 0
  const fit = tvList ? Math.max(3, Math.floor((avail - Math.max(0, focusExtra) - headsExtra + d.gap) / (d.rowH + d.gap))) : PANEL_WINDOW
  const start = all ? 0 : Math.max(0, Math.min(Math.max(0, row) - Math.min(3, fit - 1), model.count - fit))
  const visible = all ? model.rows : model.rows.slice(start, start + fit + (tvList ? 1 : 0))
  const liveCount = model.rows.filter((r) => r.kind === 'match' && r.live).length
  const count = tab === 'channels' ? tt(model.count === 1 ? 'channelsCountOne' : 'channelsCount', { count: model.count }) : tab === 'matches' ? (liveCount > 0 ? `${liveCount} ${tt('live')}` : '') : `${model.count} ${tt('playerSources')}`
  const hoverProps = (id: string) => (hover ? { onPointerEnter: () => setOver(id), onPointerLeave: () => setOver((v) => (v === id ? null : v)) } : {})

  const card = (index: number, playing: boolean, children: ReactNode, extra?: ReactNode) => {
    const focused = !hover && row === index && col === 0
    return (
      <div data-testid="p2-row" data-p2-focused={focused ? '1' : undefined} aria-current={playing ? 'true' : undefined} onClick={onRow ? () => onRow(index, 0) : undefined} {...hoverProps(`r${index}`)} style={{ cursor: onRow ? 'pointer' : undefined, flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', justifyContent: 'center', minHeight: d.rowH, padding: `${extra ? d.inner : 0}px ${d.rowPadX}px`, boxSizing: 'border-box', borderRadius: d.rowRadius, color: P2.text, ...cardColours({ focused, playing, hovered: over === `r${index}`, glow: big }) }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: d.inner, minWidth: 0 }}>{children}</div>
        {extra}
      </div>
    )
  }
  const two = (title: string, sub: string | null) => (
    <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: d.title, fontWeight: 600, ...ONE_LINE }}>{title}</span>
      {sub ? <span style={{ fontSize: d.sub, color: P2.textSecondary, ...ONE_LINE }}>{sub}</span> : null}
    </span>
  )

  const drawRow = (r: PanelRow, index: number) => {
    if (r.kind === 'channel') {
      // nowFor anropas bara för rader som ritas.
      const info = tv.nowFor(r.channel)
      const programme = info.now
      const title = displayTitle(programme?.title)
      const left = programme ? Math.max(0, Math.ceil((programme.stop - nowMs) / 60_000)) : null
      const number = tv.numberOf?.(r.channel) ?? null
      const open = mode === 'none' ? false : mode === 'playing' ? r.playing : row === index
      const nextTitle = displayTitle(info.next?.title)
      const indent = (d.num > 0 ? d.num + d.inner : 0) + d.logoW + d.inner
      const extra = open && programme ? (
        <div data-p2-expanded="" style={{ marginLeft: indent, marginTop: big ? 10 : 8, display: 'flex', flexDirection: 'column', gap: big ? 12 : 9, fontSize: d.sub, color: P2.textSecondary }}>
          {programme.description ? <span style={{ lineHeight: 1.4, ...TWO_LINES }}>{programme.description}</span> : null}
          <span style={{ display: 'flex', alignItems: 'center', gap: big ? 14 : 10, fontVariantNumeric: 'tabular-nums' }}>
            {formatClock(programme.start, tv.locale)}
            <span style={{ flex: 1, maxWidth: big ? 420 : 296, height: big ? 4 : 3, borderRadius: 2, background: P2.progressRail }}>
              <span style={{ display: 'block', height: '100%', borderRadius: 2, width: `${Math.round(progressOf(programme.start, programme.stop, nowMs) * 100)}%`, background: P2.progress }} />
            </span>
            {formatClock(programme.stop, tv.locale)}
          </span>
          {info.next && nextTitle ? <span style={ONE_LINE}><span style={{ color: P2.accentText, fontWeight: 600 }}>{tt('playerNext')}</span> {formatClock(info.next.start, tv.locale)} {cleanProgrammeTitle(nextTitle).title}</span> : null}
        </div>
      ) : null
      return card(index, r.playing, <>
        {d.num > 0 ? <span style={{ flex: 'none', width: d.num, textAlign: 'center', fontSize: d.sub, color: P2.textFaint, fontVariantNumeric: 'tabular-nums' }}>{number ?? ''}</span> : null}
        <LogoPlate channel={r.channel} width={d.logoW} height={d.logoH} radius={d.logoR} />
        {two(cleanChannelName(r.channel.name).name, title ? cleanProgrammeTitle(title).title : null)}
        {left !== null ? <span style={{ flex: 'none', fontSize: d.sub, color: P2.textSecondary, whiteSpace: 'nowrap' }}>{tt('minutesShort', { min: left })}</span> : null}
      </>, extra)
    }
    if (r.kind === 'match') {
      const title = r.match.home && r.match.away ? `${r.match.home} – ${r.match.away}` : r.match.event ?? r.match.league
      const multiFocused = !hover && row === index && col === 1
      const marked = picked.has(r.match.id)
      const teams = r.match.home && r.match.away ? [r.match.home, r.match.away] : [r.match.league]
      return (
        <>
          {card(index, r.playing, <>
            <span style={{ flex: 'none', display: 'flex', width: Math.round(d.badge * 1.78) }}>{teams.map((t, i) => <Badge key={`${t}${i}`} name={t} size={d.badge} overlap={i > 0} />)}</span>
            {two(title, r.match.league)}
            {r.live
              ? <span data-p2-live-chip="" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: big ? 8 : 6, padding: big ? '3px 12px' : '2px 9px', borderRadius: big ? 8 : 6, background: P2.liveSoft, color: P2.liveSoftText, fontSize: d.label, fontWeight: 600, letterSpacing: 1 }}><span style={{ width: big ? 8 : 6, height: big ? 8 : 6, borderRadius: '50%', background: P2.live }} />{tt('live').toUpperCase()}</span>
              : <span style={{ flex: 'none', fontSize: d.sub, color: P2.textSecondary, fontVariantNumeric: 'tabular-nums' }}>{formatClock(r.match.start, tv.locale)}</span>}
          </>)}
          <div data-testid="p2-multi" role="button" aria-label={tt('menuMultiview')} aria-pressed={marked} onClick={onRow ? () => onRow(index, 1) : undefined} {...hoverProps(`m${index}`)} style={{ cursor: onRow ? 'pointer' : undefined, flex: 'none', width: d.multi, height: d.multi, borderRadius: Math.round(d.rowRadius * 0.85), display: 'grid', placeItems: 'center', boxSizing: 'border-box', color: marked ? P2.accentTextStrong : P2.textSecondary, ...cardColours({ focused: multiFocused, playing: false, hovered: over === `m${index}`, glow: big }), ...(marked && !multiFocused ? { background: P2.selectedStrong, border: `1px solid ${P2.selectedLine}` } : {}) }}>
            <P2Icon name="multiview" size={Math.round(d.icon * 0.8)} />
          </div>
        </>
      )
    }
    if (r.kind === 'together') {
      return card(index, false, <><P2Icon name="multiview" size={d.icon} /><span style={{ fontSize: d.title, fontWeight: 600 }}>{tt('playerWatchTogether', { n: r.count })}</span></>)
    }
    if (r.kind === 'source') {
      // Kvaliteten först, sedan namnet utan kvalitetsmärket (annars står det två gånger); spellistan under. Aldrig serveradressen.
      return card(index, r.source.current, <>
        <LogoPlate channel={r.source.channel} width={d.logoW} height={d.logoH} radius={d.logoR} />
        {two([r.source.quality, r.source.quality ? cleanChannelName(r.source.label).name : r.source.label].filter(Boolean).join(' '), r.source.origin)}
        {r.source.current ? <span data-p2-check="" style={{ flex: 'none', display: 'grid', color: P2.accent }}><P2Icon name="check" size={d.icon} /></span> : null}
      </>)
    }
    return <div data-testid="p2-row" style={{ flex: 1, padding: `${d.inner}px ${d.rowPadX}px`, fontSize: d.title, color: P2.textMuted }}>{tt('playerNoLiveMatches')}</div>
  }
  /** Matchernas grupprubrik står före gruppens första rad. */
  const groupHead = (r: PanelRow, index: number): string | null => {
    if (r.kind !== 'match') return null
    const prev = model.rows[index - 1]
    if (r.live) return index === 0 ? tt('sportLiveNow') : null
    return !prev || (prev.kind === 'match' && prev.live) ? tt('sportLaterToday') : null
  }
  const label = { fontSize: d.label, letterSpacing: d.tracking, textTransform: 'uppercase', color: P2.textLabel, whiteSpace: 'nowrap' } as const

  const list = (
      <div data-p2-list="" style={{ display: 'flex', flexDirection: 'column', gap: d.gap, ...(scroll ? { flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', padding: `4px 4px ${Math.max(16, d.padY)}px`, margin: '-4px -4px 0' } : tvList ? { height: avail + 20, overflow: 'hidden', padding: '6px 34px 0', margin: '-6px -34px 0' } : {}) }}>
        {visible.map((r, i) => {
          const head = groupHead(r, start + i)
          return (
            <div key={all ? start + i : (start + i) % PANEL_SLOTS} style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: d.gap }}>
              {head ? <span style={{ ...label, margin: `${i === 0 ? 0 : d.gap}px 0 ${big ? 4 : 2}px 6px` }}>{head}</span> : null}
              <div style={{ display: 'flex', alignItems: 'center', gap: big ? 12 : 9 }}>{drawRow(r, start + i)}</div>
            </div>
          )
        })}
      </div>
  )
  if (bare) return list

  return (
    <section aria-label={tabLabel[tab]} style={{ position: 'absolute', left: d.padX, right: d.padX, top: d.padY, bottom: scroll ? 0 : undefined, display: 'flex', flexDirection: 'column', gap: big ? 30 : 22 }}>
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: d.inner }}>
        {/* Filtret står till VÄNSTER om flikarna: vänster från Channels öppnar det, så man slipper gå genom Matches och Sources (Jerry på Mi Boxen 2026-12-28). */}
        {filter && filter.items.length > 1 ? (
          <div data-testid="p2-panel-filter" role="button" aria-haspopup="listbox" aria-expanded={filter.menuRow >= 0} onClick={filter.onToggle} style={{ cursor: filter.onToggle ? 'pointer' : undefined, flex: 'none', maxWidth: '34%', height: d.tabH + (big ? 12 : 8), padding: `0 ${big ? 18 : 14}px 0 ${big ? 22 : 16}px`, boxSizing: 'border-box', borderRadius: 999, display: 'flex', alignItems: 'center', gap: big ? 10 : 8, fontSize: d.tab, fontWeight: 600, background: filter.selected > 0 ? P2.selectedStrong : P2.card, border: `1px solid ${filter.selected > 0 ? P2.selectedLine : P2.cardLine}`, color: P2.text }}>
            <svg width={big ? 18 : 14} height={big ? 18 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none' }}><path d="M15 5l-7 7 7 7" /></svg>
            <span style={ONE_LINE}>{filter.items[filter.selected] ?? filter.items[0]}</span>
          </div>
        ) : null}
        <div role="tablist" style={{ display: 'flex', gap: 2, padding: big ? 6 : 4, borderRadius: 999, background: P2.card, border: `1px solid ${P2.cardLine}` }}>
          {tabs.map((t) => {
            const selected = t === tab
            // −1 är flikraden; pekarytor skickar −2 (inget fokus).
            const focusedTab = !hover && selected && row === -1
            return (
              <div key={t} role="tab" aria-selected={selected} data-p2-tab={t} data-p2-focused={focusedTab ? '1' : undefined} onClick={onTab ? () => onTab(t) : undefined} style={{ cursor: onTab ? 'pointer' : undefined, height: d.tabH, padding: `0 ${big ? 24 : 18}px`, boxSizing: 'border-box', borderRadius: 999, display: 'flex', alignItems: 'center', fontSize: d.tab, fontWeight: selected ? 600 : 400, background: selected ? 'rgba(252, 252, 255, .18)' : 'transparent', color: selected ? P2.text : P2.textSecondary, outline: focusedTab ? `2px solid ${P2.focusRingColor}` : 'none', outlineOffset: 2 }}>{tabLabel[t]}</div>
            )
          })}
        </div>
        {onClose ? <button type="button" aria-label={tt('playerClosePanel')} onClick={onClose} style={{ border: 0, padding: 0, font: 'inherit', cursor: 'pointer', flex: 'none', marginLeft: 'auto', width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button> : count && !(filter && filter.items.length > 1) ? <span data-p2-count="" style={{ ...label, marginLeft: 'auto' }}>{count}</span> : null}
      </div>
      {list}
      {filter && filter.menuRow >= 0 ? (() => {
        // Ett fönster av rader runt fokus: listan kan vara hundratals grupper.
        const MENU = 9
        const from = filter.scroll ? 0 : Math.max(0, Math.min(filter.menuRow - 4, filter.items.length - MENU))
        return (
          <div role="listbox" data-testid="p2-panel-filter-menu" style={{ position: 'absolute', left: 0, top: d.tabH + (big ? 22 : 16), zIndex: 6, width: big ? 520 : 390, boxSizing: 'border-box', padding: big ? 10 : 8, borderRadius: big ? 22 : 16, display: 'flex', flexDirection: 'column', gap: big ? 6 : 4, ...(filter.scroll ? { maxHeight: '70%', overflowY: 'auto', scrollbarWidth: 'none' } : {}), ...glassSurface('tv') }}>
            {(filter.scroll ? filter.items : filter.items.slice(from, from + MENU)).map((label, i) => {
              const index = from + i
              const focused = !filter.scroll && index === filter.menuRow
              return (
                <div key={`${label}${index}`} role="option" aria-selected={index === filter.selected} data-p2-focused={focused ? '1' : undefined} onClick={filter.onPick ? () => filter.onPick?.(index) : undefined} style={{ cursor: filter.onPick ? 'pointer' : undefined, flex: 'none', height: big ? 60 : 44, padding: `0 ${big ? 22 : 16}px`, boxSizing: 'border-box', borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, fontSize: d.tab, fontWeight: index === filter.selected ? 600 : 400, background: focused ? P2.focusCard : 'transparent', color: P2.text, outline: focused ? `2px solid ${P2.focusRingColor}` : 'none', outlineOffset: -2 }}>
                  <span style={ONE_LINE}>{label}</span>
                  {index === filter.selected ? <span style={{ flex: 'none', display: 'grid', color: P2.accent }}><P2Icon name="check" size={big ? 26 : 18} /></span> : null}
                </div>
              )
            })}
          </div>
        )
      })() : null}
    </section>
  )
}

/** Panelen på TV: glasyta i full höjd till vänster. Fjärren äger fokus. */
export function SidePanel({ box = false, ...props }: Omit<Parameters<typeof PanelBody>[0], 'surface' | 'hover' | 'scroll'> & { channel: M3uChannel; /** En riktig TV (inte TV-läget på dator): större kort och text. */ box?: boolean }) {
  const d = box ? PANEL_DIMS.tvBox : PANEL_DIMS.tv
  return (
    <div data-testid="p2-panel" style={{ pointerEvents: 'auto', position: 'absolute', left: 0, top: 0, bottom: 0, width: d.w, boxSizing: 'border-box', borderRadius: `0 ${d.radius}px ${d.radius}px 0`, color: P2.text, ...glassSurface('tv'), borderLeft: 0 }}>
      <PanelBody surface={box ? 'tvBox' : 'tv'} {...props} />
    </div>
  )
}
