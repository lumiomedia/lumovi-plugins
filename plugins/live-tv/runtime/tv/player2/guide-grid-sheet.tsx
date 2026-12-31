'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock, progressOf } from '../../live-tv-ui'
import { startOfLocalDay } from '../../live-tv-model'
import type { EpgProgramme } from '../../epg/types'
import { useSchedules } from '../../hooks/useSchedules'
import { displayTitle } from '../../display-title'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { useTvText, type TvStringKey } from '../tv-strings'
import { P2, glassSurface } from './tokens'
import { P2Icon } from './icons'
import { cleanChannelName, cleanProgrammeTitle, splitEpisode } from './title-clean'
import { WINDOW_MIN, WINDOW_MS, cellBox, programmeAt, ticks, windowStart } from './guide-grid'

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

const HOUR_MS = 3_600_000
/** Så många hela rader syns i rutnätet. */
export const GRID_VISIBLE = 5
/** Rader som ritas och hämtas utanför det som syns, över och under. */
const GRID_MARGIN = 2
/** Högst så många kategorier i raden (All och Favourites inräknade). */
const MAX_CATEGORIES = 8
/** Så många val ritas åt gången i kategoriernas dropdown. */
const MENU_WINDOW = 7
const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

/** Guidens mått per yta (omgång 2). Desktop är tv × 0,75. */
export const GRID_DIMS = {
  tv: { h: 800, radius: 28, padX: 64, padTop: 34, headH: 178, title: 38, desc: 20, meta: 21, rowH: 84, inset: 6, cellRadius: 14, channelW: 300, gridW: 1492, gridTitle: 20, gridSub: 19, catH: 46, catText: 20, tick: 19, chName: 21, button: 21, buttonH: 56, gap: 20, scale: 1 },
  // En riktig TV: större text i huvudet och rutorna (Jerry på Mi Boxen 2026-12-28: svårt att läsa från soffan).
  tvBox: { h: 820, radius: 28, padX: 64, padTop: 30, headH: 196, title: 42, desc: 25, meta: 25, rowH: 88, inset: 6, cellRadius: 14, channelW: 320, gridW: 1472, gridTitle: 23, gridSub: 21, catH: 52, catText: 23, tick: 21, chName: 24, button: 24, buttonH: 62, gap: 20, scale: 1 },
  desktop: { h: 600, radius: 21, padX: 48, padTop: 26, headH: 134, title: 28, desc: 15, meta: 16, rowH: 63, inset: 4, cellRadius: 10, channelW: 225, gridW: 1119, gridTitle: 15, gridSub: 13, catH: 34, catText: 15, tick: 13, chName: 16, button: 16, buttonH: 42, gap: 15, scale: 0.75 },
} as const
export type GridSurface = keyof typeof GRID_DIMS

/* ------------------------------------------------------------------ modell */

export interface GuideCategory { id: string; label: string }

/**
 * Kategorierna: All, Favourites (när det finns några) och kanalgrupperna i
 * listans ordning. Finns det fler grupper än som får plats visas de vanligaste.
 */
export function guideCategories(tv: Pick<LiveTvPlayerTvProps, 'neighbours' | 'pinnedKeys'>, tt: TT, max: number = MAX_CATEGORIES): GuideCategory[] {
  const cats: GuideCategory[] = [{ id: 'all', label: tt('playerGuideAll') }]
  if (tv.pinnedKeys.length > 0) cats.push({ id: 'fav', label: tt('favourites') })
  const counts = new Map<string, number>()
  for (const c of tv.neighbours) { const g = c.group?.trim(); if (g) counts.set(g, (counts.get(g) ?? 0) + 1) }
  if (counts.size > 1) {
    // En dropdown (telefonens inställning) rymmer alla grupper: då är `max` oändligt.
    const room = max - cats.length
    const keep = new Set([...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, room).map(([g]) => g))
    for (const g of counts.keys()) if (keep.has(g)) cats.push({ id: `g:${g}`, label: g })
  }
  return cats
}

/** Kanalerna i en kategori. Kanalen som spelas finns alltid med i All, även utanför listan. */
export function guideGridChannels(channel: M3uChannel, tv: Pick<LiveTvPlayerTvProps, 'neighbours' | 'pinnedKeys'>, categoryId: string): M3uChannel[] {
  if (categoryId === 'fav') { const pinned = new Set(tv.pinnedKeys); return tv.neighbours.filter((c) => pinned.has(channelKey(c))) }
  if (categoryId.startsWith('g:')) { const g = categoryId.slice(2); return tv.neighbours.filter((c) => c.group?.trim() === g) }
  const key = channelKey(channel)
  return tv.neighbours.some((c) => channelKey(c) === key) ? tv.neighbours : [channel, ...tv.neighbours]
}

/** En kanals program i tidsordning, utan dubbletter (två EPG-källor ger samma program två gånger). */
export function gridProgrammes(programmes: readonly EpgProgramme[] | undefined): EpgProgramme[] {
  if (!programmes) return []
  // Samma lista frågas för varje ritad rad vid varje knapptryck: räkna en gång per hämtad tablå.
  const hit = gridProgrammesCache.get(programmes)
  if (hit) return hit
  const seen = new Set<string>()
  const out = programmes.filter((p) => { const k = `${p.start}|${p.title}`; if (seen.has(k)) return false; seen.add(k); return true }).sort((a, b) => a.start - b.start)
  gridProgrammesCache.set(programmes, out)
  return out
}
const gridProgrammesCache = new WeakMap<readonly EpgProgramme[], EpgProgramme[]>()

/**
 * Tablå för raderna som syns plus två över och under — aldrig hela listan.
 * Det som redan hämtats behålls medan man rullar. Hämtningen väntar en kort
 * stund efter att rullningen stannat, så att ett hållet tryck inte ger en
 * begäran per rad och inget konkurrerar med strömmen i onödan.
 * Saknad nyckel = inte hämtad ännu (rita tom ruta, inte "ingen tablå").
 */
export function useGridSchedules(open: boolean, channels: readonly M3uChannel[], first: number, nowMs: number): Record<string, EpgProgramme[]> {
  const [settled, setSettled] = useState(first)
  // När guiden öppnas gäller raden direkt, utan väntan: annars hämtades först tablån för
  // listans topp och kanalen som spelas stod utan program en stund.
  const wasOpen = useRef(false)
  const opening = open && !wasOpen.current
  useEffect(() => {
    if (!open) { wasOpen.current = false; return }
    if (!wasOpen.current) { wasOpen.current = true; setSettled(first); return }
    if (settled === first) return
    const timer = setTimeout(() => setSettled(first), 140)
    return () => clearTimeout(timer)
  }, [open, first, settled])
  const at = opening ? first : settled
  const dayStart = startOfLocalDay(nowMs)
  const list = useMemo(() => (open ? channels.slice(Math.max(0, at - GRID_MARGIN), at + GRID_VISIBLE + 1 + GRID_MARGIN) : []), [open, channels, at])
  // Från föregående timme, så att fönstret runt midnatt också har program.
  const { schedules } = useSchedules(list, dayStart, dayStart + 36 * HOUR_MS)
  const kept = useRef<Record<string, EpgProgramme[]>>({})
  if (!open) kept.current = {}
  else if (Object.keys(schedules).some((k) => kept.current[k] !== schedules[k])) kept.current = { ...kept.current, ...schedules }
  return kept.current
}

/** "40 min left", "2 h 25 min left". */
export function formatLeft(ms: number, tt: TT): string {
  const min = Math.max(0, Math.ceil(ms / 60_000))
  if (min < 60) return tt('playerMinLeft', { n: min })
  const h = Math.floor(min / 60)
  return min % 60 === 0 ? tt('playerHoursLeft', { h }) : tt('playerHoursMinLeft', { h, m: min % 60 })
}

export type GuideAction = 'watch' | 'watching' | 'remind' | 'reminded' | 'shown'
/** Vad OK gör på rutan i fokus (handoffens tabell "Knappen till höger"). */
export function guideAction(a: { programme: EpgProgramme | null; playing: boolean; reminded: boolean; nowMs: number }): GuideAction {
  const p = a.programme
  // Utan tablå går kanalen ändå att starta.
  if (!p || (p.start <= a.nowMs && a.nowMs < p.stop)) return a.playing ? 'watching' : 'watch'
  if (p.start > a.nowMs) return a.reminded ? 'reminded' : 'remind'
  return 'shown'
}
const ACTION_TEXT: Record<GuideAction, TvStringKey> = { watch: 'watchNow', watching: 'playerWatchingNow', remind: 'remindMe', reminded: 'reminderSet', shown: 'playerAlreadyShown' }

/* --------------------------------------------------------------- komponent */

/**
 * Guiden (omgång 2, handoffen 2026-12-28): ark underifrån med alla kanaler mot
 * en tidsaxel, tre timmar brett. Huvudet beskriver rutan i fokus och har fast
 * höjd, så att rutnätet inte hoppar. Guiden är text: inga logotyper eller
 * programbilder. Korall = sänds nu, ljust = fokus. Bara raderna som syns (plus
 * två över och under) ritas, och de flyttas med `transform`.
 */
export function GuideGrid({ surface: surfaceIn, box = false, channels, row, focusTime, first, categories, category, playingKey, schedules, reminded, numberOf, nowMs, locale, timeZone, onCell, onCategory, onAction, onHover, onScroll, height, dropdown = false, menuRow = -1, onMenu, onMenuPick }: {
  surface: 'tv' | 'desktop'
  /** En riktig TV (inte TV-läget på dator): större text. */
  box?: boolean
  channels: readonly M3uChannel[]
  /** Kanalraden i fokus; −1 = kategorierna. */
  row: number
  focusTime: number
  /** Raden överst i rutnätet. */
  first: number
  categories: readonly GuideCategory[]
  category: number
  playingKey: string
  /** Saknad nyckel = hämtas. */
  schedules: Record<string, EpgProgramme[]>
  reminded(channel: M3uChannel, programme: EpgProgramme): boolean
  numberOf?(channel: M3uChannel): number | null
  nowMs: number
  locale: string
  /** Bara för tester: fast tidszon. */
  timeZone?: string
  /** Pekarklick på en ruta. */
  onCell?(row: number, time: number): void
  onCategory?(index: number): void
  /** Pekarklick på knappen till höger. */
  onAction?(): void
  /** Pekaren över en ruta (desktop): huvudet visar det programmet. */
  onHover?(row: number, time: number): void
  /** Hjul eller styrplatta över rutnätet (desktop): så många rader ner (+) eller upp (−). */
  onScroll?(rows: number): void
  /** Arkets höjd när fönstret inte har ritningens mått (desktop). */
  height?: number | string
  /** Kategorierna som dropdown i stället för chiprad (inställningen). */
  dropdown?: boolean
  /** Raden i fokus i den öppna menyn; −1 = stängd. */
  menuRow?: number
  /** Pekarklick på dropdownknappen. */
  onMenu?(): void
  /** Pekarklick på ett val i menyn. */
  onMenuPick?(index: number): void
}) {
  const wheel = useRef(0)
  const { tt } = useTvText()
  const surface = surfaceIn
  const d = GRID_DIMS[surface === 'tv' && box ? 'tvBox' : surface]
  const big = surface === 'tv'
  const clock = (ms: number) => (timeZone ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(ms) : formatClock(ms, locale))
  const pxPerMin = d.gridW / WINDOW_MIN
  const pct = (px: number) => `${(px / d.gridW) * 100}%`

  const focusedChannel = row >= 0 ? channels[row] ?? null : null
  const focusedKey = focusedChannel ? channelKey(focusedChannel) : null
  const focusedList = gridProgrammes(focusedKey ? schedules[focusedKey] : undefined)
  const focusedIndex = programmeAt(focusedList, focusTime)
  const focusedProgramme = focusedIndex >= 0 ? focusedList[focusedIndex] : null
  const from = windowStart(nowMs, focusedProgramme ? focusedProgramme.start : nowMs)
  const nowX = ((nowMs - from) / 60_000) * pxPerMin
  const nowShown = nowMs >= from && nowMs < from + WINDOW_MS

  // Huvudet: rutan i fokus, eller kanalen som spelas medan fokus står på kategorierna.
  const headChannel = focusedChannel ?? channels.find((c) => channelKey(c) === playingKey) ?? null
  const headList = focusedChannel ? focusedList : gridProgrammes(headChannel ? schedules[channelKey(headChannel)] : undefined)
  const headProgramme = focusedChannel ? focusedProgramme : headList[programmeAt(headList, nowMs)] ?? null
  const headNow = !!headProgramme && headProgramme.start <= nowMs && nowMs < headProgramme.stop
  const cleaned = headProgramme ? cleanProgrammeTitle(displayTitle(headProgramme.title) ?? headProgramme.title) : null
  const split = headProgramme ? splitEpisode(headProgramme.description ?? '') : null
  const headName = headChannel ? cleanChannelName(headChannel.name).name : ''
  const headNumber = headChannel ? numberOf?.(headChannel) ?? null : null
  const action = headChannel ? guideAction({ programme: headProgramme, playing: channelKey(headChannel) === playingKey, reminded: headProgramme ? reminded(headChannel, headProgramme) : false, nowMs }) : null

  const start = Math.max(0, first - GRID_MARGIN)
  const drawn = channels.slice(start, first + GRID_VISIBLE + 1 + GRID_MARGIN)

  return (
    <section data-testid="p2-guide" data-p2-keep="" aria-label={tt('playerGuide')} onWheel={onScroll ? (event) => { wheel.current += event.deltaY; const rows = Math.trunc(wheel.current / d.rowH); if (rows !== 0) { wheel.current -= rows * d.rowH; onScroll(rows) } } : undefined} style={{ pointerEvents: 'auto', position: 'absolute', left: 0, right: 0, bottom: 0, height: height ?? d.h, boxSizing: 'border-box', padding: `${d.padTop}px ${d.padX}px 0`, borderRadius: `${d.radius}px ${d.radius}px 0 0`, overflow: 'hidden', display: 'flex', flexDirection: 'column', color: P2.text, ...glassSurface(surface), borderBottom: 0 }}>
      {/* Huvudet har fast höjd: rutnätet hoppar inte när beskrivningen saknas. */}
      <div data-testid="p2-guide-head" style={{ flex: 'none', height: d.headH, display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: d.gap * 2 }}>
        <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: big ? 8 : 6 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: big ? 12 : 9, fontSize: d.meta, color: P2.textSecondary, whiteSpace: 'nowrap' }}>
            {headNumber !== null ? <span style={{ color: P2.accentText, fontWeight: 600 }}>{headNumber}</span> : null}
            {/* Utan tablå är kanalnamnet rubriken: det står inte två gånger. */}
            {cleaned ? <span style={ONE_LINE}>{headName}</span> : null}
            {headNow ? <span data-p2-live-chip="" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: big ? 8 : 6, padding: big ? '2px 10px' : '1px 8px', borderRadius: big ? 7 : 5, background: P2.liveSoft, color: P2.liveSoftText, fontSize: big ? 19 : 11, fontWeight: 600, letterSpacing: 1 }}><span style={{ width: big ? 8 : 6, height: big ? 8 : 6, borderRadius: '50%', background: P2.live }} />{tt('live').toUpperCase()}</span> : null}
            {split?.episode ? <span style={{ flex: 'none' }}>{split.episode}</span> : null}
          </div>
          <div data-testid="p2-guide-title" role="heading" aria-level={2} style={{ fontSize: d.title, lineHeight: 1.15, fontWeight: 600, ...ONE_LINE }}>{cleaned?.title ?? headName}</div>
          {headProgramme ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: big ? 18 : 13, fontSize: d.meta, color: P2.textSecondary, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
              <span>{clock(headProgramme.start)}–{clock(headProgramme.stop)} · {headNow ? formatLeft(headProgramme.stop - nowMs, tt) : tt('minutesShort', { min: Math.round((headProgramme.stop - headProgramme.start) / 60_000) })}</span>
              {headNow ? <span style={{ flex: 'none', width: big ? 260 : 195, height: big ? 4 : 3, borderRadius: 2, background: P2.progressRail }}><span style={{ display: 'block', height: '100%', borderRadius: 2, width: `${Math.round(progressOf(headProgramme.start, headProgramme.stop, nowMs) * 100)}%`, background: P2.progress }} /></span> : null}
            </div>
          ) : null}
          {split?.description ? <div data-p2-desc="" style={{ fontSize: d.desc, color: P2.textSecondary, ...ONE_LINE }}>{split.description}</div> : null}
        </div>
        {action ? (
          <div data-testid="p2-guide-action" data-p2-action={action} role="button" aria-disabled={action === 'shown' ? true : undefined} onClick={onAction} style={{ cursor: onAction && action !== 'shown' ? 'pointer' : undefined, flex: 'none', height: d.buttonH, padding: `0 ${big ? 28 : 21}px`, borderRadius: 999, display: 'flex', alignItems: 'center', fontSize: d.button, fontWeight: 600, whiteSpace: 'nowrap', ...(action === 'shown' ? { background: P2.card, color: P2.textMuted, border: `1px solid ${P2.cardLine}` } : action === 'reminded' ? { background: P2.selectedStrong, color: P2.accentTextStrong, border: `1px solid ${P2.selectedLine}` } : { background: P2.accent, color: P2.onAccentButton }) }}>{tt(ACTION_TEXT[action])}</div>
        ) : null}
      </div>

      {/* Luften runt raden (6 px) ger plats åt fokusramen: utan den klipptes ramen upptill och nertill.
          Höjden räknar in luften: appen sätter border-box, och utan det klipptes chippen i nederkanten (mätt på Mi Boxen 2026-12-28). */}
      {dropdown ? (
        <div style={{ flex: 'none', position: 'relative', height: d.catH, zIndex: 5 }}>
          <div role="button" data-testid="p2-guide-category-button" aria-haspopup="listbox" aria-expanded={menuRow >= 0} data-p2-focused={row < 0 && menuRow < 0 ? '1' : undefined} onClick={onMenu} style={{ cursor: onMenu ? 'pointer' : undefined, width: 'fit-content', maxWidth: big ? 520 : 390, height: d.catH, padding: `0 ${big ? 18 : 14}px 0 ${big ? 22 : 16}px`, boxSizing: 'border-box', borderRadius: 999, display: 'flex', alignItems: 'center', gap: big ? 12 : 9, fontSize: d.catText, fontWeight: 600, background: 'rgba(252, 252, 255, .2)', border: `1px solid ${P2.cardLine}`, color: P2.text, outline: row < 0 && menuRow < 0 ? `2px solid ${P2.focusRingColor}` : 'none', outlineOffset: 2 }}>
            <span style={ONE_LINE}>{categories[category]?.label ?? ''}</span>
            <svg width={big ? 20 : 15} height={big ? 20 : 15} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none', transform: menuRow >= 0 ? 'rotate(180deg)' : undefined }}><path d="M5 9l7 7 7-7" /></svg>
          </div>
          {menuRow >= 0 ? (() => {
            // Ett fönster av rader runt fokus: listan kan vara hundratals grupper och rullas inte på TV.
            const from = Math.max(0, Math.min(menuRow - 3, categories.length - MENU_WINDOW))
            return (
              <div role="listbox" data-testid="p2-guide-category-menu" style={{ position: 'absolute', left: 0, top: d.catH + (big ? 10 : 8), minWidth: big ? 380 : 285, maxWidth: big ? 620 : 465, boxSizing: 'border-box', padding: big ? 10 : 8, borderRadius: big ? 22 : 16, display: 'flex', flexDirection: 'column', gap: big ? 6 : 4, ...glassSurface(surface) }}>
                {categories.slice(from, from + MENU_WINDOW).map((c, i) => {
                  const index = from + i
                  const focused = index === menuRow
                  return (
                    <div key={c.id} role="option" aria-selected={index === category} data-p2-guide-category={index} data-p2-focused={focused ? '1' : undefined} onClick={onMenuPick ? () => onMenuPick(index) : undefined} style={{ cursor: onMenuPick ? 'pointer' : undefined, flex: 'none', height: big ? 54 : 40, padding: `0 ${big ? 20 : 15}px`, boxSizing: 'border-box', borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: big ? 18 : 13, fontSize: big ? 21 : 15, fontWeight: index === category ? 600 : 400, background: focused ? P2.focusCard : 'transparent', color: P2.text, outline: focused && big ? `2px solid ${P2.focusRingColor}` : 'none', outlineOffset: -2 }}>
                      <span style={ONE_LINE}>{c.label}</span>
                      {index === category ? <span style={{ flex: 'none', display: 'grid', color: P2.accent }}><P2Icon name="check" size={big ? 24 : 18} /></span> : null}
                    </div>
                  )
                })}
              </div>
            )
          })() : null}
        </div>
      ) : (
      <div role="tablist" style={{ flex: 'none', display: 'flex', gap: big ? 10 : 8, height: d.catH + 12, boxSizing: 'border-box', padding: 6, margin: -6, overflow: 'hidden' }}>
        {categories.map((c, i) => {
          const selected = i === category
          const focused = selected && row < 0
          return <div key={c.id} role="tab" aria-selected={selected} data-p2-guide-category={i} data-p2-focused={focused ? '1' : undefined} onClick={onCategory ? () => onCategory(i) : undefined} style={{ cursor: onCategory ? 'pointer' : undefined, flex: 'none', maxWidth: big ? 280 : 210, height: d.catH, padding: `0 ${big ? 22 : 16}px`, boxSizing: 'border-box', borderRadius: 999, display: 'flex', alignItems: 'center', fontSize: d.catText, fontWeight: selected ? 600 : 400, background: selected ? 'rgba(252, 252, 255, .2)' : P2.card, border: `1px solid ${P2.cardLine}`, color: selected ? P2.text : P2.textSecondary, outline: focused ? `2px solid ${P2.focusRingColor}` : 'none', outlineOffset: 2 }}><span style={ONE_LINE}>{c.label}</span></div>
        })}
      </div>
      )}

      {/* Tidsaxeln: klockan i korall på nu-linjen, markeringar var 30:e minut. */}
      <div data-testid="p2-guide-axis" style={{ flex: 'none', position: 'relative', height: big ? 44 : 33, margin: `${big ? 22 : 16}px 0 ${big ? 6 : 4}px ${d.channelW}px`, fontSize: d.tick, color: P2.textLabel, letterSpacing: 1, fontVariantNumeric: 'tabular-nums' }}>
        {ticks(from, nowMs).map((t) => <span key={t} data-p2-tick="" style={{ position: 'absolute', left: pct(((t - from) / 60_000) * pxPerMin), top: big ? 10 : 8 }}>{clock(t)}</span>)}
        {nowShown ? <span data-testid="p2-guide-now" style={{ position: 'absolute', left: pct(nowX), top: big ? 4 : 3, transform: 'translateX(-50%)', padding: big ? '3px 10px' : '2px 8px', borderRadius: big ? 7 : 5, background: P2.accent, color: P2.onAccent, fontWeight: 600, letterSpacing: 0 }}>{clock(nowMs)}</span> : null}
      </div>

      <div style={{ flex: 1, minHeight: 0, position: 'relative', overflow: 'hidden' }}>
        {channels.length === 0 ? <p style={{ margin: 0, padding: `${d.gap}px 0`, fontSize: d.gridTitle, color: P2.textMuted }}>{tt('noProgramme')}</p> : null}
        {/* Nu-linjen ligger BAKOM rutorna och är nedtonad, så att den inte skär genom texten. */}
        {nowShown ? <div aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: d.channelW, right: 0 }}><span data-testid="p2-guide-nowline" style={{ position: 'absolute', top: 0, bottom: 0, left: pct(nowX), width: 2, marginLeft: -1, background: P2.nowLine }} /></div> : null}
        <div data-testid="p2-guide-rows" style={{ position: 'absolute', left: 0, right: 0, top: 0, transform: `translateY(${-first * d.rowH}px)`, transition: 'transform .18s' }}>
          {drawn.map((c, i) => {
            const index = start + i
            const key = channelKey(c)
            const raw = schedules[key]
            const list = gridProgrammes(raw)
            const playing = key === playingKey
            const rowFocused = row === index
            const at = rowFocused ? programmeAt(list, focusTime) : -1
            const number = numberOf?.(c) ?? null
            return (
              <div key={key} data-testid="p2-guide-row" data-p2-row={index} aria-current={playing ? 'true' : undefined} style={{ position: 'absolute', left: 0, right: 0, top: index * d.rowH, height: d.rowH, display: 'flex', alignItems: 'center' }}>
                <div style={{ flex: 'none', width: d.channelW, boxSizing: 'border-box', paddingRight: d.gap, display: 'flex', alignItems: 'center', gap: big ? 16 : 12, fontSize: d.chName, fontWeight: 600, color: playing ? P2.accentTextStrong : P2.text }}>
                  <span style={{ flex: 'none', width: big ? 34 : 26, textAlign: 'right', fontSize: d.gridSub, fontWeight: 400, color: P2.textFaint, fontVariantNumeric: 'tabular-nums' }}>{number ?? ''}</span>
                  <span style={ONE_LINE}>{cleanChannelName(c.name).name}</span>
                </div>
                <div style={{ flex: 1, minWidth: 0, position: 'relative', height: d.rowH - d.inset * 2 }}>
                  {list.length === 0 ? (
                    // Hämtas: tom ruta. Hämtad men tom: en ruta över hela bredden som går att välja.
                    <div data-testid="p2-guide-cell" data-p2-focused={rowFocused ? '1' : undefined} onClick={onCell ? () => onCell(index, nowMs) : undefined} onPointerEnter={onHover ? () => onHover(index, nowMs) : undefined} style={{ cursor: onCell ? 'pointer' : undefined, position: 'absolute', left: 0, right: 8 * d.scale, top: 0, bottom: 0, boxSizing: 'border-box', padding: `0 ${big ? 18 : 13}px`, borderRadius: d.cellRadius, display: 'flex', alignItems: 'center', fontSize: d.gridTitle, ...(rowFocused ? { background: P2.gridFocus, color: P2.onGridFocus, border: `2px solid ${P2.focusRingColor}` } : { background: P2.gridCell, color: P2.textMuted, border: `1px solid ${P2.gridCellLine}` }) }}>{raw ? tt('noProgramme') : ''}</div>
                  ) : list.map((p, pi) => {
                    const box = cellBox(p, from, pxPerMin, 8 * d.scale, d.scale)
                    if (!box) return null
                    const focused = pi === at
                    const live = p.start <= nowMs && nowMs < p.stop
                    const past = p.stop <= nowMs
                    const title = cleanProgrammeTitle(displayTitle(p.title) ?? p.title).title
                    const set = !live && !past && reminded(c, p)
                    const colours = focused
                      ? { background: P2.gridFocus, color: P2.onGridFocus, border: `2px solid ${P2.focusRingColor}` }
                      : live
                        ? { background: P2.gridNow, color: P2.text, border: `1px solid ${P2.gridNowLine}` }
                        : { background: P2.gridCell, color: past ? 'rgba(243, 244, 248, .55)' : P2.text, border: `1px solid ${P2.gridCellLine}` }
                    const sub = focused ? P2.onGridFocusSecondary : live ? P2.textSecondary : P2.textLabel
                    return (
                      <div key={`${p.start}-${pi}`} data-testid="p2-guide-cell" data-p2-focused={focused ? '1' : undefined} data-p2-live={live ? '1' : undefined} onClick={onCell ? () => onCell(index, live ? nowMs : p.start) : undefined} onPointerEnter={onHover ? () => onHover(index, live ? nowMs : p.start) : undefined} style={{ cursor: onCell ? 'pointer' : undefined, position: 'absolute', left: pct(box.x), width: pct(box.width), top: 0, bottom: 0, boxSizing: 'border-box', padding: box.showTime ? `0 ${big ? 18 : 13}px` : box.showTitle ? `0 ${big ? 9 : 7}px` : 0, borderRadius: d.cellRadius, overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: big ? 3 : 2, ...colours }}>
                        {box.showTitle ? <span style={{ fontSize: d.gridTitle, fontWeight: 600, ...ONE_LINE }}>{title}</span> : null}
                        {box.showTitle && box.showTime ? <span style={{ fontSize: d.gridSub, color: sub, fontVariantNumeric: 'tabular-nums', ...ONE_LINE }}>{live ? formatLeft(p.stop - nowMs, tt) : `${clock(p.start)}–${clock(p.stop)}`}{set ? ` · ${tt('reminderSet')}` : ''}</span> : null}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
