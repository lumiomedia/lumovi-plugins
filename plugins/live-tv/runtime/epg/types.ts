export interface EpgProgramme {
  title: string
  description?: string
  /** XMLTV:s `<icon src>` när appen och källan har den (äldre appar skickar inget). */
  icon?: string
  start: number
  stop: number
  /** Genren ur tablåns `<category>` (appen 0.1.649+, `live_tv_genre.rs`); saknas annars. */
  genre?: EpgGenre
  /** Appens sportmärkning (`live_tv_sport::SportInfo`) — här räcker att den finns. */
  sport?: unknown
}

/** Appens fasta genrekoder (`live_tv_genre::Genre`), i chippradens ordning. */
export const EPG_GENRES = ['sport', 'movie', 'series', 'news', 'kids', 'documentary', 'music', 'entertainment'] as const
export type EpgGenre = (typeof EPG_GENRES)[number]

export interface EpgSourceChannel {
  id: string
  displayNames: string[]
}

export interface EpgSourceStat {
  url: string
  ok: boolean
  channelCount: number
  programmeCount: number
  channels: EpgSourceChannel[]
}

export interface EpgSourceFailure {
  url?: string
  error: string
}

export interface EpgCacheEntry {
  index: Record<string, EpgProgramme[]>
  fetchedAt: number
  sources: string[]
  requestedSources?: string[]
  sourceStats?: EpgSourceStat[]
  failures?: EpgSourceFailure[]
}

export interface NowNextLater {
  now: EpgProgramme | null
  next: EpgProgramme | null
  later: EpgProgramme | null
}

export type EpgLoadStatus = 'idle' | 'loading' | 'empty' | 'ready' | 'error'
