'use client'

/*
  En kanals tablå som lista: telefonens spelare (stående och liggande). TV och desktop
  har rutnätet i `guide-grid-sheet.tsx` (omgång 2, 2026-12-28); arket som låg här är borta.
*/

import { useMemo } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { startOfLocalDay } from '../../live-tv-model'
import { sliceSchedule } from '../../epg/lookup'
import type { EpgProgramme } from '../../epg/types'
import { useSchedules } from '../../hooks/useSchedules'
import { favouriteRowChannels } from '../player-chrome-parts'
import type { LiveTvPlayerTvProps } from '../tv-player-types'

const DAY_MS = 86_400_000
/** Så många kanaler får plats i tablåns kanalrad. */
const GUIDE_CHANNELS = 8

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
