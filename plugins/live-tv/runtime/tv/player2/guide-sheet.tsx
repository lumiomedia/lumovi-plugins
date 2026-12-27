'use client'

import { useMemo } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock, progressOf } from '../../live-tv-ui'
import { startOfLocalDay } from '../../live-tv-model'
import { sliceSchedule } from '../../epg/lookup'
import type { EpgProgramme } from '../../epg/types'
import { useSchedules } from '../../hooks/useSchedules'
import { displayTitle } from '../../display-title'
import { favouriteRowChannels } from '../player-chrome-parts'
import type { LiveTvPlayerTvProps } from '../tv-player-types'
import { useTvText } from '../tv-strings'
import { P2, P2_FOCUS_RING, glassSurface } from './tokens'
import { P2Icon } from './icons'
import { cleanChannelName, cleanProgrammeTitle, splitEpisode } from './title-clean'

const DAY_MS = 86_400_000
/** Så många kanaler får plats i tablåns kanalrad. */
const GUIDE_CHANNELS = 8
/** Radens höjd plus mellanrum: så långt rullar listan per rad. */
const ROW_STEP = 124
const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const

/** Kanalerna i tablåns kanalrad: den som spelas först, sedan favoriterna och grannarna. */
export function guideChannels(channel: M3uChannel, tv: Pick<LiveTvPlayerTvProps, 'neighbours' | 'pinnedKeys'>): M3uChannel[] {
  const key = channelKey(channel)
  return [channel, ...favouriteRowChannels(channel, tv).filter((c) => channelKey(c) !== key)].slice(0, GUIDE_CHANNELS)
}

/** Dagens program från det pågående och framåt. */
export function guideRows(programmes: readonly EpgProgramme[], nowMs: number): EpgProgramme[] {
  // Två EPG-källor för samma kanal ger samma program två gånger: ett per starttid och titel räcker.
  const seen = new Set<string>()
  return programmes.filter((p) => {
    if (p.stop <= nowMs) return false
    const key = `${p.start}|${p.title}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

/** Dagens tablå för EN kanal — samma cache som guiden. `null` = inget hämtas (tablån är stängd). */
export function useGuideRows(channel: M3uChannel | null, nowMs: number): { rows: EpgProgramme[]; loading: boolean } {
  const dayStart = startOfLocalDay(nowMs)
  const list = useMemo(() => (channel ? [channel] : []), [channel])
  const { schedules, loading } = useSchedules(list, dayStart, dayStart + DAY_MS)
  const key = channel ? channelKey(channel) : null
  // Minutklockan räcker: raderna byts när ett program tar slut.
  const minute = Math.floor(nowMs / 60_000)
  const rows = useMemo(() => (key ? guideRows(sliceSchedule(schedules[key] ?? [], dayStart, dayStart + DAY_MS), minute * 60_000) : []), [schedules, key, dayStart, minute])
  return { rows, loading }
}

/**
 * Tablån (handoffen, tv-07): ark underifrån i full bredd. Överst Today och
 * kanalerna — att välja en kanal här byter bara tablå, inte det som spelas.
 * Fem rader syns; listan rullar när fokus går förbi rad fyra. Vitt = fokus,
 * mörkblått = pågående program. Mått ur TV.dc.html.
 */
export function GuideSheet({ channels, guideChannel, row, playingKey, rows, loading, reminded, nowMs, locale, timeZone, onRow, onChannel }: {
  channels: M3uChannel[]
  guideChannel: number
  /** −1 = kanalraden. */
  row: number
  playingKey: string
  rows: EpgProgramme[]
  loading: boolean
  reminded(programme: EpgProgramme): boolean
  nowMs: number
  locale: string
  /** Bara för tester: fast tidszon. */
  timeZone?: string
  /** Pekarklick på ett program eller en kanal. */
  onRow?(row: number): void
  onChannel?(index: number): void
}) {
  const { tt } = useTvText()
  const clock = (ms: number) => (timeZone ? new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit', hour12: false, timeZone }).format(ms) : formatClock(ms, locale))
  const shown = channels[guideChannel]
  const otherChannel = shown ? channelKey(shown) !== playingKey : false
  const shift = Math.max(0, row - 3) * ROW_STEP

  return (
    <section data-testid="p2-guide" aria-label={tt('playerGuide')} style={{ pointerEvents: 'auto', position: 'absolute', left: 0, right: 0, bottom: 0, height: 750, boxSizing: 'border-box', padding: '26px 72px 0', borderRadius: '36px 36px 0 0', overflow: 'hidden', color: P2.text, ...glassSurface('tv'), borderBottom: 0 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4, height: 68, marginBottom: 18, whiteSpace: 'nowrap' }}>
        <div role="heading" aria-level={2} style={{ margin: '0 22px 0 24px', fontSize: 36, fontWeight: 600 }}>{tt('playerToday')}</div>
        {channels.map((c, i) => {
          const selected = i === guideChannel
          const focused = selected && row < 0
          return (
            <div key={channelKey(c)} data-p2-guide-channel={i} aria-current={selected ? 'true' : undefined} onClick={onChannel ? () => onChannel(i) : undefined} style={{ cursor: onChannel ? 'pointer' : undefined, flex: 'none', maxWidth: 230, height: 64, padding: '0 19px', boxSizing: 'border-box', borderRadius: 16, display: 'flex', alignItems: 'center', fontSize: 25, fontWeight: 600, boxShadow: focused ? P2_FOCUS_RING : undefined, background: focused ? P2.focus : selected ? P2.selected : 'transparent', color: focused ? P2.onFocus : selected ? P2.text : P2.textMutedTv }}>
              <span style={ONE_LINE}>{cleanChannelName(c.name).name}</span>
            </div>
          )
        })}
      </div>
      <div style={{ height: 610, overflow: 'hidden' }}>
        {rows.length === 0 && !loading ? <p style={{ margin: 0, padding: '30px 24px', fontSize: 30, color: P2.textMutedTv }}>{tt('playerNoGuideForChannel')}</p> : null}
        <div data-testid="p2-guide-list" style={{ display: 'flex', flexDirection: 'column', gap: 4, transform: `translateY(${shift ? -shift : 0}px)`, transition: 'transform .2s' }}>
          {rows.map((p, i) => {
            const focused = row === i
            const current = p.start <= nowMs && p.stop > nowMs
            const sub = focused ? P2.onFocusSecondary : P2.textMutedTv
            const cleaned = cleanProgrammeTitle(displayTitle(p.title) ?? p.title)
            const split = splitEpisode(p.description ?? '')
            const kindLine = [cleaned.kind, split.episode].filter(Boolean).join(' · ')
            const isReminded = !current && reminded(p)
            return (
              <div key={`${p.start}-${i}`} data-testid="p2-guide-row" aria-current={current ? 'true' : undefined} onClick={onRow ? () => onRow(i) : undefined} style={{ cursor: onRow ? 'pointer' : undefined, position: 'relative', flex: 'none', display: 'flex', alignItems: 'center', gap: 32, height: 120, padding: '0 28px 0 24px', boxSizing: 'border-box', borderRadius: 18, overflow: 'hidden', boxShadow: focused ? P2_FOCUS_RING : undefined, background: focused ? P2.focus : current ? P2.selected : 'transparent', color: focused ? P2.onFocus : P2.text }}>
                <span style={{ flex: 'none', width: 124, display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <span style={{ fontSize: 33, fontWeight: 600 }}>{clock(p.start)}</span>
                  <span style={{ fontSize: 25, color: sub }}>{clock(p.stop)}</span>
                </span>
                <span style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                  <span style={{ display: 'flex', alignItems: 'baseline', gap: 20, whiteSpace: 'nowrap', minWidth: 0 }}>
                    <span style={{ fontSize: 33, fontWeight: 600, ...ONE_LINE }}>{cleaned.title}</span>
                    {kindLine ? <span style={{ flex: 'none', fontSize: 25, color: sub }}>{kindLine}</span> : null}
                  </span>
                  {split.description ? <span data-p2-desc="" style={{ fontSize: 26, color: sub, ...ONE_LINE }}>{split.description}</span> : null}
                </span>
                <span style={{ flex: 'none', fontSize: 26, fontWeight: 600, color: sub, whiteSpace: 'nowrap' }}>
                  {current ? tt('playerMinLeft', { n: Math.max(0, Math.ceil((p.stop - nowMs) / 60_000)) }) : tt('minutesShort', { min: Math.round((p.stop - p.start) / 60_000) })}
                </span>
                {current && otherChannel ? <span style={{ flex: 'none', fontSize: 28, fontWeight: 600, whiteSpace: 'nowrap' }}>{tt('playerWatchChannel')}</span> : null}
                {!current ? (
                  <span style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 14, fontSize: 26, fontWeight: 600, whiteSpace: 'nowrap', color: isReminded && !focused ? P2.selectedText : undefined }}>
                    {isReminded ? tt('reminderSet') : focused ? tt('remindMe') : null}
                    <P2Icon name={isReminded ? 'check' : 'bell'} size={38} />
                  </span>
                ) : null}
                {current ? (
                  <span data-p2-progress="" aria-hidden="true" style={{ position: 'absolute', left: 0, right: 0, bottom: 0, height: 7, background: 'rgba(127,140,165,.35)' }}>
                    <span style={{ display: 'block', height: 7, width: `${Math.round(progressOf(p.start, p.stop, nowMs) * 100)}%`, background: focused ? P2.progressOnFocus : P2.progress }} />
                  </span>
                ) : null}
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}
