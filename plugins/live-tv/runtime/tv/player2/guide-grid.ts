/**
 * Guidens rutnät (omgång 2, handoffen 2026-12-28, `guide-grid.ts`). Rena
 * funktioner utan beroenden. Handoffen räknar i minuter; här är alla tider
 * millisekunder, som resten av spelaren.
 */
export interface Prog { start: number; stop: number }

const MIN = 60_000
export const WINDOW_MIN = 180
export const WINDOW_MS = WINDOW_MIN * MIN

/**
 * Var tidsfönstret börjar. Normalt strax före nu, så att nu-linjen syns.
 * Står man på något mer än 90 min fram flyttar fönstret med. Alltid jämn halvtimme.
 */
export function windowStart(now: number, focusedStart: number): number {
  const from = focusedStart > now + 90 * MIN ? focusedStart - 30 * MIN : now - 25 * MIN
  return Math.floor(from / (30 * MIN)) * (30 * MIN)
}

/** Rutans läge i px, klippt till fönstret. null = utanför. `scale` 0,75 på desktop. */
export function cellBox(p: Prog, from: number, pxPerMin: number, gap = 8, scale = 1): { x: number; width: number; showTitle: boolean; showTime: boolean } | null {
  const to = from + WINDOW_MS
  if (p.stop <= from || p.start >= to) return null
  const x = (Math.max(0, p.start - from) / MIN) * pxPerMin
  const end = (Math.min(WINDOW_MS, p.stop - from) / MIN) * pxPerMin
  const width = Math.max(6, end - x - gap)
  return { x, width, showTitle: width >= 44 * scale, showTime: width >= 130 * scale }
}

/**
 * Programmet under fokus i en kanal. Upp/ner behåller TIDEN, inte platsen i listan,
 * så att fokus hamnar rakt ovanför eller under. −1 = kanalen saknar tablå.
 */
export function programmeAt(list: readonly Prog[], time: number): number {
  const hit = list.findIndex((p) => p.start <= time && time < p.stop)
  if (hit >= 0 || list.length === 0) return hit
  if (time < list[0].start) return 0
  // En lucka i tablån: närmast föregående program.
  let last = 0
  for (let i = 0; i < list.length; i += 1) if (list[i].start <= time) last = i
  return last
}

/** Vänster/höger. Returnerar ny fokustid; samma tid om det inte finns fler program. */
export function stepProgramme(list: readonly Prog[], time: number, dir: -1 | 1, now: number): number {
  const next = list[programmeAt(list, time) + dir]
  if (!next) return time
  return next.start <= now && now < next.stop ? now : next.start
}

/** Tidsmarkeringar var 30:e minut. De närmast nu döljs, där sitter klockan. */
export function ticks(from: number, now: number): number[] {
  return [0, 30, 60, 90, 120, 150].map((m) => from + m * MIN).filter((t) => Math.abs(t - now) > 11 * MIN)
}

/** Vilken rad som ligger överst: fokus hålls inom de `visible` rader som syns. */
export function scrollFirst(prev: number, row: number, count: number, visible: number): number {
  const max = Math.max(0, count - visible)
  if (prev < 0) return Math.min(max, Math.max(0, row))
  if (row < 0) return Math.min(max, prev)
  if (row < prev) return row
  if (row > prev + visible - 1) return Math.min(max, row - visible + 1)
  return Math.min(max, prev)
}
