'use client'

import { useEffect, useRef, useState } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock, progressOf } from '../../live-tv-ui'
import type { EpgProgramme } from '../../epg/types'
import { displayTitle } from '../../display-title'
import { useTvText } from '../tv-strings'
import { P2, glassSurface } from './tokens'
import { P2Icon } from './icons'
import { cleanChannelName, cleanProgrammeTitle, splitEpisode } from './title-clean'
import { programmeAt, windowStart } from './guide-grid'
import { formatLeft, gridProgrammes, guideAction, type GuideAction, type GuideCategory } from './guide-grid-sheet'
import type { TvStringKey } from '../tv-strings'

const MIN = 60_000
/** Telefonens fönster är sex timmar och flyttar inte: man sveper i stället. */
export const TOUCH_WINDOW_MIN = 360
const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const TWO_LINES = { display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' } as const
const BARE = { border: 0, padding: 0, font: 'inherit', cursor: 'pointer' } as const
const ACTION_TEXT: Record<GuideAction, TvStringKey> = { watch: 'watchNow', watching: 'playerWatchingNow', remind: 'remindMe', reminded: 'reminderSet', shown: 'playerAlreadyShown' }

/** Guidens mått på telefon (telefonens handoff). */
export const TOUCH_DIMS = {
  phone: { padX: 16, pxPerMin: 3, cellH: 50, cellRadius: 11, title: 14, sub: 12, nameH: 26, rowGap: 10, catH: 40, axisH: 34, tick: 13 },
  phoneLandscape: { padX: 56, pxPerMin: 3.6, cellH: 42, cellRadius: 11, title: 14, sub: 12, nameH: 24, rowGap: 8, catH: 36, axisH: 30, tick: 13 },
} as const
export type TouchSurface = keyof typeof TOUCH_DIMS
/** Så många rader hämtas tablå för: det som syns på en telefon plus marginal. */
export const TOUCH_VISIBLE = 6

/**
 * Guiden på telefon (omgång 2, telefonens handoff): samma tidslinje som på TV,
 * anpassad för fingret. Kanalnamnet står OVANFÖR sin rad så att programmen får
 * hela bredden; man sveper fritt åt sidan (sex timmar) och neråt medan
 * tidsaxeln ligger kvar överst och kanalnamnet till vänster. Texten i en ruta
 * följer med när rutans början är utanför skärmen.
 *
 * Ett tryck VÄLJER ett program och visar det i kortet; knappen i kortet gör
 * resten — två tryck för att byta kanal, så att man inte byter av misstag när
 * man sveper. Stående ligger kortet nederst, liggande överst.
 */
export function GuideTouch({ surface, channels, categories, category, playingKey, schedules, reminded, numberOf, nowMs, locale, selected, onSelect, onCategory, onAction, onClose, onFirst, dropdown = false }: {
  surface: TouchSurface
  channels: readonly M3uChannel[]
  categories: readonly GuideCategory[]
  category: number
  playingKey: string
  /** Saknad nyckel = hämtas. */
  schedules: Record<string, EpgProgramme[]>
  reminded(channel: M3uChannel, programme: EpgProgramme): boolean
  numberOf?(channel: M3uChannel): number | null
  nowMs: number
  locale: string
  selected: { row: number; time: number }
  onSelect(row: number, time: number): void
  onCategory(index: number): void
  /** Knappen i kortet. */
  onAction(): void
  onClose(): void
  /** Raden överst efter en rullning: tablå hämtas för den och de närmaste. */
  onFirst(first: number): void
  /** Kategorierna som dropdown i stället för chiprad (telefonens inställning `phoneGroupFilter`). */
  dropdown?: boolean
}) {
  const [menu, setMenu] = useState(false)
  /** Kortets beskrivning är utfälld. */
  const [expanded, setExpanded] = useState(false)
  const { tt } = useTvText()
  const d = TOUCH_DIMS[surface]
  const landscape = surface === 'phoneLandscape'
  const rowH = d.nameH + d.cellH + d.rowGap
  const width = TOUCH_WINDOW_MIN * d.pxPerMin
  const from = windowStart(nowMs, nowMs)
  const to = from + TOUCH_WINDOW_MIN * MIN
  const x = (ms: number) => ((Math.max(from, Math.min(to, ms)) - from) / MIN) * d.pxPerMin
  const clock = (ms: number) => formatClock(ms, locale)

  // Bara raderna runt det som syns ritas: listan kan vara tiotusentals kanaler.
  const scroller = useRef<HTMLDivElement | null>(null)
  const [first, setFirst] = useState(0)
  const onScroll = () => {
    const next = Math.max(0, Math.floor((scroller.current?.scrollTop ?? 0) / rowH))
    if (next !== first) { setFirst(next); onFirst(next) }
  }
  // Öppnar på det valda programmets kanal (den som spelas), inte överst i listan.
  // Ny kategori: tillbaka till toppen.
  const opened = useRef(false)
  useEffect(() => {
    const row = opened.current ? 0 : Math.max(0, selected.row)
    opened.current = true
    if (scroller.current) scroller.current.scrollTop = row * rowH
    setFirst(row)
    onFirst(row)
  }, [category]) // eslint-disable-line react-hooks/exhaustive-deps
  const start = Math.max(0, first - 2)
  const drawn = channels.slice(start, first + TOUCH_VISIBLE + 4)

  const selChannel = channels[selected.row] ?? null
  const selList = gridProgrammes(selChannel ? schedules[channelKey(selChannel)] : undefined)
  const selProgramme = selList[programmeAt(selList, selected.time)] ?? null
  const selNow = !!selProgramme && selProgramme.start <= nowMs && nowMs < selProgramme.stop
  const cleaned = selProgramme ? cleanProgrammeTitle(displayTitle(selProgramme.title) ?? selProgramme.title) : null
  const split = selProgramme ? splitEpisode(selProgramme.description ?? '') : null
  const selName = selChannel ? cleanChannelName(selChannel.name).name : ''
  const selNumber = selChannel ? numberOf?.(selChannel) ?? null : null
  const action = selChannel ? guideAction({ programme: selProgramme, playing: channelKey(selChannel) === playingKey, reminded: selProgramme ? reminded(selChannel, selProgramme) : false, nowMs }) : null

  const close = <button type="button" aria-label={tt('playerClosePanel')} onClick={onClose} style={{ ...BARE, flex: 'none', width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button>
  const button = action ? (
    <button type="button" data-testid="p2-guide-action" data-p2-action={action} disabled={action === 'shown'} onClick={onAction} style={{ ...BARE, flex: 'none', height: 44, padding: '0 16px', borderRadius: 999, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap', ...(action === 'shown' ? { background: P2.card, color: P2.textMuted, cursor: 'default' } : action === 'reminded' ? { background: P2.selectedStrong, color: P2.accentTextStrong, boxShadow: `inset 0 0 0 1px ${P2.selectedLine}` } : { background: P2.accent, color: P2.onAccentButton }) }}>{tt(ACTION_TEXT[action])}</button>
  ) : null
  const detailText = selChannel ? (
    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 3 }}>
      <span style={{ display: 'flex', gap: 6, fontSize: 13, color: P2.textSecondary, whiteSpace: 'nowrap' }}>
        {selNumber !== null ? <span style={{ color: P2.accentText, fontWeight: 600 }}>{selNumber}</span> : null}
        {cleaned ? <span style={ONE_LINE}>{selName}</span> : null}
      </span>
      <span data-testid="p2-guide-title" role="heading" aria-level={2} style={{ fontSize: landscape ? 18 : 16, lineHeight: 1.2, fontWeight: 600, ...ONE_LINE }}>{cleaned?.title ?? selName}</span>
      {selProgramme ? <span style={{ fontSize: 13, color: P2.textSecondary, fontVariantNumeric: 'tabular-nums', ...ONE_LINE }}>{clock(selProgramme.start)}–{clock(selProgramme.stop)} · {selNow ? formatLeft(selProgramme.stop - nowMs, tt) : tt('minutesShort', { min: Math.round((selProgramme.stop - selProgramme.start) / MIN) })}</span> : null}
    </div>
  ) : null
  /*
    Dropdownen ritas INNE i guiden och inte med appens kategorimeny: den är en portal på <body>,
    och medan video spelas gömmer appen allt på sidan utom spelaren.
  */
  const cats = dropdown ? (
    <div style={{ flex: 1, minWidth: 0, display: 'flex' }}>
      <button type="button" data-testid="p2-guide-category-button" aria-haspopup="listbox" aria-expanded={menu} onClick={() => setMenu((v) => !v)} style={{ ...BARE, minWidth: 0, maxWidth: '100%', height: Math.max(44, d.catH), padding: '0 14px 0 16px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 8, fontSize: 14, fontWeight: 600, background: 'rgba(252, 252, 255, .2)', boxShadow: `inset 0 0 0 1px ${P2.cardLine}`, color: P2.text }}>
        <span style={ONE_LINE}>{categories[category]?.label ?? ''}</span>
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flex: 'none', transform: menu ? 'rotate(180deg)' : undefined }}><path d="M5 9l7 7 7-7" /></svg>
      </button>
    </div>
  ) : (
    <div role="tablist" style={{ flex: 1, minWidth: 0, display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none' }}>
      {categories.map((c, i) => (
        <button key={c.id} type="button" role="tab" aria-selected={i === category} data-p2-guide-category={i} onClick={() => onCategory(i)} style={{ ...BARE, flex: 'none', height: d.catH, padding: '0 16px', borderRadius: 999, fontSize: 14, fontWeight: i === category ? 600 : 400, whiteSpace: 'nowrap', background: i === category ? 'rgba(252, 252, 255, .2)' : P2.card, boxShadow: `inset 0 0 0 1px ${P2.cardLine}`, color: i === category ? P2.text : P2.textSecondary }}>{c.label}</button>
      ))}
    </div>
  )

  return (
    <section data-testid="p2-guide" data-p2-keep="" aria-label={tt('playerGuide')} style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', color: P2.text }}>
      {landscape && selChannel ? (
        <div data-testid="p2-guide-head" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 14, padding: `12px ${d.padX}px 8px` }}>{detailText}{button}{close}</div>
      ) : null}
      <div style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 8, padding: landscape ? `0 ${d.padX}px 8px` : `10px 6px 8px ${d.padX}px` }}>{cats}{landscape ? null : close}</div>

      {dropdown && menu ? (
        <>
          <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setMenu(false)} style={{ ...BARE, position: 'absolute', inset: 0, width: '100%', height: '100%', background: 'transparent', zIndex: 7 }} />
          <div role="listbox" data-testid="p2-guide-category-menu" style={{ position: 'absolute', left: d.padX, top: landscape ? 104 : 58, zIndex: 8, minWidth: 220, maxWidth: `calc(100% - ${d.padX * 2}px)`, maxHeight: landscape ? 'calc(100% - 116px)' : '60%', overflowY: 'auto', scrollbarWidth: 'none', boxSizing: 'border-box', padding: 8, borderRadius: 22, display: 'flex', flexDirection: 'column', gap: 4, ...glassSurface('phone') }}>
            {categories.map((c, i) => (
              <button key={c.id} type="button" role="option" aria-selected={i === category} data-p2-guide-category={i} onClick={() => { setMenu(false); onCategory(i) }} style={{ ...BARE, flex: 'none', minHeight: 44, padding: '0 14px', borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 14, textAlign: 'left', fontSize: 15, fontWeight: i === category ? 600 : 400, background: i === category ? 'rgba(252, 252, 255, .14)' : 'transparent', color: P2.text }}>
                <span style={ONE_LINE}>{c.label}</span>
                {i === category ? <span style={{ flex: 'none', display: 'grid', color: P2.accent }}><P2Icon name="check" size={20} /></span> : null}
              </button>
            ))}
          </div>
        </>
      ) : null}
      {/* EN rullyta åt båda håll: tidsaxeln fastnar överst, kanalnamnen till vänster. */}
      <div ref={scroller} data-testid="p2-guide-scroll" onScroll={onScroll} style={{ flex: 1, minHeight: 0, overflow: 'auto', scrollbarWidth: 'none', overscrollBehavior: 'contain' }}>
        <div style={{ position: 'relative', width: width + d.padX * 2, minWidth: '100%' }}>
          <div data-testid="p2-guide-axis" style={{ position: 'sticky', top: 0, zIndex: 3, height: d.axisH, background: landscape ? 'rgba(18, 20, 28, .86)' : P2.phoneBg, fontSize: d.tick, color: P2.textLabel, fontVariantNumeric: 'tabular-nums' }}>
            {Array.from({ length: TOUCH_WINDOW_MIN / 30 }, (_, i) => from + i * 30 * MIN).filter((t) => { const gap = x(t) - x(nowMs); return gap > 34 || gap < -76 }).map((t) => <span key={t} style={{ position: 'absolute', left: d.padX + x(t), top: (d.axisH - 18) / 2 }}>{clock(t)}</span>)}
            <span data-testid="p2-guide-now" style={{ position: 'absolute', left: d.padX + x(nowMs), top: (d.axisH - 24) / 2, transform: 'translateX(-50%)', padding: '2px 8px', borderRadius: 6, background: P2.accent, color: P2.onAccent, fontWeight: 600 }}>{clock(nowMs)}</span>
          </div>
          <div style={{ position: 'relative', height: Math.max(1, channels.length) * rowH + (landscape ? 12 : 110) }}>
            {channels.length === 0 ? <p style={{ margin: 0, padding: `16px ${d.padX}px`, fontSize: 15, color: P2.textMuted }}>{tt('noProgramme')}</p> : null}
            <span aria-hidden="true" style={{ position: 'absolute', top: 0, bottom: 0, left: d.padX + x(nowMs), width: 2, marginLeft: -1, background: P2.nowLine }} />
            {drawn.map((c, i) => {
              const index = start + i
              const key = channelKey(c)
              const raw = schedules[key]
              const list = gridProgrammes(raw)
              const playing = key === playingKey
              const rowSelected = selected.row === index
              const at = rowSelected ? programmeAt(list, selected.time) : -1
              const number = numberOf?.(c) ?? null
              return (
                <div key={key} data-testid="p2-guide-row" data-p2-row={index} aria-current={playing ? 'true' : undefined} style={{ position: 'absolute', left: 0, right: 0, top: index * rowH, height: rowH }}>
                  {/* Kanalnamnet ligger kvar till vänster medan raden sveps. */}
                  <div style={{ position: 'sticky', left: d.padX, width: 'fit-content', maxWidth: '80vw', height: d.nameH, display: 'flex', alignItems: 'center', gap: 6, fontSize: 14, fontWeight: 600, color: playing ? P2.accentTextStrong : P2.text, whiteSpace: 'nowrap' }}>
                    {number !== null ? <span style={{ fontWeight: 400, color: P2.textFaint }}>{number}</span> : null}
                    <span style={ONE_LINE}>{cleanChannelName(c.name).name}</span>
                  </div>
                  <div style={{ position: 'absolute', left: d.padX, top: d.nameH, width, height: d.cellH }}>
                    {list.length === 0 ? (
                      <button type="button" data-testid="p2-guide-cell" data-p2-selected={rowSelected ? '1' : undefined} onClick={() => onSelect(index, nowMs)} style={{ ...BARE, position: 'absolute', left: 0, width: '100%', top: 0, bottom: 0, boxSizing: 'border-box', padding: '0 12px', borderRadius: d.cellRadius, textAlign: 'left', fontSize: d.title, ...(rowSelected ? { background: P2.gridFocus, color: P2.onGridFocus, boxShadow: `inset 0 0 0 2px ${P2.focusRingColor}` } : { background: P2.gridCell, color: P2.textMuted, boxShadow: `inset 0 0 0 1px ${P2.gridCellLine}` }) }}>
                        <span style={{ position: 'sticky', left: d.padX + 12 }}>{raw ? tt('noProgramme') : ''}</span>
                      </button>
                    ) : list.map((p, pi) => {
                      if (p.stop <= from || p.start >= to) return null
                      const left = x(p.start)
                      const w = Math.max(6, x(p.stop) - left - 6)
                      const sel = pi === at
                      const live = p.start <= nowMs && nowMs < p.stop
                      const past = p.stop <= nowMs
                      const set = !live && !past && reminded(c, p)
                      // För smal för text (ett program på några minuter): ett nedtonat streck i stället
                      // för ett tomt kort, så att raden inte blir en rad av tomma rutor.
                      const stub = w < 56
                      if (stub && !sel) return <button key={`${p.start}-${pi}`} type="button" data-testid="p2-guide-cell" data-p2-stub="" aria-label={cleanProgrammeTitle(displayTitle(p.title) ?? p.title).title} onClick={() => onSelect(index, live ? nowMs : p.start)} style={{ ...BARE, position: 'absolute', left, width: w, top: 0, bottom: 0, background: 'transparent' }}><span style={{ display: 'block', height: '56%', margin: '22% 0', borderRadius: 6, background: live ? P2.gridNow : 'rgba(252, 252, 255, .05)' }} /></button>
                      const colours = sel
                        ? { background: P2.gridFocus, color: P2.onGridFocus, boxShadow: `inset 0 0 0 2px ${P2.focusRingColor}` }
                        : live
                          ? { background: P2.gridNow, color: P2.text, boxShadow: `inset 0 0 0 1px ${P2.gridNowLine}` }
                          : { background: P2.gridCell, color: past ? 'rgba(243, 244, 248, .55)' : P2.text, boxShadow: `inset 0 0 0 1px ${P2.gridCellLine}` }
                      return (
                        <button key={`${p.start}-${pi}`} type="button" data-testid="p2-guide-cell" data-p2-selected={sel ? '1' : undefined} data-p2-live={live ? '1' : undefined} onClick={() => onSelect(index, live ? nowMs : p.start)} style={{ ...BARE, position: 'absolute', left, width: w, top: 0, bottom: 0, boxSizing: 'border-box', borderRadius: d.cellRadius, textAlign: 'left', display: 'flex', alignItems: 'center', ...colours }}>
                          {/* Titel och tid i SAMMA block som följer med när rutans början är utanför skärmen. */}
                          {!stub ? (
                            <span style={{ position: 'sticky', left: d.padX, minWidth: 0, maxWidth: '100%', boxSizing: 'border-box', padding: '0 12px', display: 'flex', flexDirection: 'column', gap: 1 }}>
                              <span style={{ fontSize: d.title, fontWeight: 600, ...ONE_LINE }}>{cleanProgrammeTitle(displayTitle(p.title) ?? p.title).title}</span>
                              {w >= 96 ? <span style={{ fontSize: d.sub, color: sel ? P2.onGridFocusSecondary : live ? P2.textSecondary : P2.textLabel, fontVariantNumeric: 'tabular-nums', ...ONE_LINE }}>{live ? formatLeft(p.stop - nowMs, tt) : `${clock(p.start)}–${clock(p.stop)}`}{set ? ` · ${tt('reminderSet')}` : ''}</span> : null}
                            </span>
                          ) : null}
                        </button>
                      )
                    })}
                  </div>
                </div>
              )
            })}
          </div>
        </div>
      </div>

      {!landscape && selChannel ? (
        // Kortet är lågt så att raderna syns: beskrivningen fälls ut med ett tryck på texten
        // (Jerry 2026-12-28: "denna tar upp mycket av platsen").
        <div data-testid="p2-guide-detail" style={{ position: 'absolute', left: 10, right: 10, bottom: 10, zIndex: 4, borderRadius: 18, overflow: 'hidden', display: 'flex', flexDirection: 'column', ...glassSurface('phone') }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, padding: '10px 10px 10px 14px' }}>
            <div role="button" aria-expanded={split?.description ? expanded : undefined} data-testid="p2-guide-detail-text" onClick={split?.description ? () => setExpanded((v) => !v) : undefined} style={{ flex: 1, minWidth: 0, display: 'flex', cursor: split?.description ? 'pointer' : undefined }}>{detailText}</div>
            {button}
          </div>
          {expanded && split?.description ? <span data-p2-desc="" style={{ padding: '0 14px 12px', fontSize: 14, lineHeight: 1.4, color: P2.textSecondary, ...TWO_LINES }}>{split.description}</span> : null}
          {selNow && selProgramme ? <span style={{ height: 3, background: P2.progressRail }}><span style={{ display: 'block', height: '100%', width: `${Math.round(progressOf(selProgramme.start, selProgramme.stop, nowMs) * 100)}%`, background: P2.progress }} /></span> : null}
        </div>
      ) : null}
    </section>
  )
}
