import { LIVE_EDGE_SLACK_S } from '../../timeshift'

/**
 * Tidslinjen för live-TV: en linje i stället för programlinje + cachelinje
 * (handoffen 2026-12-27, `timeline.ts`). Rena funktioner; alla tider är
 * sekunder på samma klocka (epoch).
 *
 * Avvikelser från handoffens fil, alla för att motorerna fungerar så:
 * - toleransen för "live" är motorns egen (mpv 3 s, HLS på Android 8 s) —
 *   med fasta 2 s hade Android alltid visats som "efter";
 * - cachen kan saknas helt (`bufferStart: null`): då går det inte att spola;
 * - cachens start förankras (`nextBufferAnchor`) så att linjen inte hoppar
 *   när Android rapporterar längden var 15:e sekund.
 */
export interface TimelineInput {
  /** Aktuell tid, dvs. live-kanten. */
  now: number
  /** Hur långt efter live tittaren ligger. 0 = live. */
  lag: number
  /** Äldsta tidpunkt i cachen. null = ingen cache (tidsförskjutning av, webbmotorn, före första rapporten). */
  bufferStart: number | null
  /** Pågående program. null när kanalen saknar tablå. */
  program: { start: number; end: number } | null
  /** true när linjen är hovrad, dras i eller har fokus. */
  scrubbing: boolean
  /** Så nära live räknas som live (motorns slack). */
  liveToleranceS: number
}

export interface Timeline {
  /** 'program' = hela programmet, 'buffer' = bara cachen, 'none' = varken tablå eller cache. */
  scale: 'program' | 'buffer' | 'none'
  from: number
  /** Visa "Live" när skalan inte är 'program'. */
  to: number
  isLive: boolean
  /** Finns det något att spola i? */
  seekable: boolean
  position: number
  /** Lägen i procent av linjens bredd, 0–100. */
  uncachedEnd: number
  positionPct: number
  livePct: number
}

/** Kortare cache än så visas zoomad så fort man ligger efter. */
export const SHORT_BUFFER_S = 600
/** Släpper man så här nära live när man spolar hoppar man till live. */
export const SNAP_TO_LIVE_S = 8
export const SEEK_STEP_S = 30

export function getTimeline(i: TimelineInput): Timeline {
  if (i.bufferStart === null) {
    if (!i.program) return { scale: 'none', from: i.now - 1, to: i.now, isLive: true, seekable: false, position: i.now, uncachedEnd: 0, positionPct: 100, livePct: 100 }
    const { start, end } = i.program
    const livePct = end <= start ? 100 : Math.max(0, Math.min(100, ((i.now - start) / (end - start)) * 100))
    return { scale: 'program', from: start, to: end, isLive: true, seekable: false, position: i.now, uncachedEnd: 0, positionPct: livePct, livePct }
  }
  const bufferStart = i.bufferStart
  const bufferLength = Math.max(0, i.now - bufferStart)
  const lag = Math.min(Math.max(0, i.lag), bufferLength)
  const isLive = lag <= i.liveToleranceS
  const position = i.now - lag

  const useBuffer = !i.program || i.scrubbing || (!isLive && bufferLength < SHORT_BUFFER_S)
  const from = useBuffer ? bufferStart : i.program!.start
  const to = useBuffer ? i.now : i.program!.end
  const pct = (t: number) => (to <= from ? 100 : Math.max(0, Math.min(100, ((t - from) / (to - from)) * 100)))

  return {
    scale: useBuffer ? 'buffer' : 'program',
    from,
    to,
    isLive,
    seekable: true,
    position,
    uncachedEnd: to <= from ? 0 : pct(bufferStart),
    positionPct: pct(position),
    livePct: pct(i.now),
  }
}

/** Ny lag efter ett hopp. Negativt delta = bakåt. null = ingen cache att spola i. */
export function seekBy(i: Pick<TimelineInput, 'now' | 'lag' | 'bufferStart'>, delta: number): number | null {
  if (i.bufferStart === null) return null
  const max = Math.max(0, i.now - i.bufferStart)
  const next = Math.max(0, Math.min(max, i.lag - delta))
  return next < SNAP_TO_LIVE_S ? 0 : next
}

/** Ny lag när man klickar eller drar på linjen. pct är 0–100 i den skala som visas. */
export function seekTo(i: Pick<TimelineInput, 'now' | 'bufferStart'>, tl: Pick<Timeline, 'from' | 'to'>, pct: number): number | null {
  if (i.bufferStart === null) return null
  const t = tl.from + ((tl.to - tl.from) * pct) / 100
  const clamped = Math.max(i.bufferStart, Math.min(i.now, t))
  const lag = i.now - clamped
  return lag < SNAP_TO_LIVE_S ? 0 : lag
}

/** 1092 → "−18:12", 4365 → "−1:12:45". Riktigt minustecken. */
export function formatLag(lag: number): string {
  const s = Math.floor(lag)
  const two = (n: number) => String(n).padStart(2, '0')
  const h = Math.floor(s / 3600)
  const m = Math.floor(s / 60) % 60
  return '−' + (h ? h + ':' + two(m) : m) + ':' + two(s % 60)
}

export interface BufferAnchor { start: number }

/** Så mycket får den beräknade starten ligga efter ankaret innan ankaret flyttas (Android rapporterar var 15:e sekund). */
const ANCHOR_SLACK_S = 20

/**
 * Cachens start som klockslag. Motorns intervall är relativt, så starten
 * räknas som nu minus längden — och står still mellan rapporterna. Den
 * flyttas när cachen är full och rullar (starten har gått mer än 20 s) eller
 * när cachen visar sig vara längre än vi trodde.
 */
export function nextBufferAnchor(prev: BufferAnchor | null, a: { now: number; length: number }): BufferAnchor {
  const computed = a.now - Math.max(0, a.length)
  if (!prev) return { start: computed }
  const drift = computed - prev.start
  return drift >= 0 && drift <= ANCHOR_SLACK_S ? prev : { start: computed }
}

/** Motorns värden → modellens indata. Programmets tider kommer i millisekunder. */
export function timelineInput(a: {
  nowMs: number
  timeshift: { range: { start: number; end: number }; timePos: number; slackS?: number } | undefined
  anchor: BufferAnchor | null
  programme: { start: number; stop: number } | null
  scrubbing: boolean
}): TimelineInput {
  const ts = a.timeshift
  return {
    now: a.nowMs / 1000,
    lag: ts ? Math.max(0, ts.range.end - ts.timePos) : 0,
    bufferStart: ts ? a.anchor?.start ?? null : null,
    program: a.programme ? { start: a.programme.start / 1000, end: a.programme.stop / 1000 } : null,
    scrubbing: a.scrubbing,
    liveToleranceS: ts?.slackS ?? LIVE_EDGE_SLACK_S,
  }
}
