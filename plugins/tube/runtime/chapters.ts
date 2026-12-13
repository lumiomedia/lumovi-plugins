/**
 * KAPITEL UR BESKRIVNINGEN (Y1, spec §2.3). YouTubes API lämnar inte ut
 * kapitlen; de står som tidsstämplar i videons beskrivning, och YouTube själv
 * gör kapitel av dem med samma regler som här: minst tre stämplar, den första
 * 0:00, stigande ordning och minst 10 sekunder per kapitel.
 */
export interface Chapter {
  startSec: number
  title: string
}

const MIN_CHAPTERS = 3
const MIN_LENGTH_SEC = 10

const TIME = String.raw`(?:(\d{1,2}):)?(\d{1,2}):(\d{2})`
// "0:00 Titel", "[0:00] Titel", "(0:00) - Titel", "0:00: Titel", "0:00 | Titel"
const LEADING = new RegExp(String.raw`^\s*[[(]?${TIME}[\])]?\s*(?:[-–—:|]\s*)?(.*)$`)
// "Titel - 0:00", "Titel 0:00", "Titel (0:00)"
const TRAILING = new RegExp(String.raw`^(.*?)\s*(?:[-–—:|]\s*)?[[(]?${TIME}[\])]?\s*$`)

const seconds = (h: string | undefined, m: string, s: string) => Number(h ?? 0) * 3600 + Number(m) * 60 + Number(s)

function parseLine(line: string): Chapter | null {
  const lead = LEADING.exec(line)
  if (lead) {
    const title = lead[4]!.trim()
    return title ? { startSec: seconds(lead[1], lead[2]!, lead[3]!), title } : null
  }
  const trail = TRAILING.exec(line)
  if (trail) {
    const title = trail[1]!.trim()
    // En stämpel sist i en mening ("vi ses 10:30 varje dag.") är inte ett kapitel:
    // titeln får inte sluta som löpande text gör.
    return title && !/[.,;!?]$/.test(title) ? { startSec: seconds(trail[2], trail[3]!, trail[4]!), title } : null
  }
  return null
}

function valid(run: Chapter[]): boolean {
  if (run.length < MIN_CHAPTERS || run[0]!.startSec !== 0) return false
  for (let i = 1; i < run.length; i++) if (run[i]!.startSec - run[i - 1]!.startSec < MIN_LENGTH_SEC) return false
  return true
}

/**
 * Kapitlen i en beskrivning, eller en tom lista. Den första följden av
 * stämplade rader som håller reglerna används. `durationSec` (när den är
 * känd) tar bort stämplar bortom videons slut.
 */
export function parseChapters(description: string, durationSec?: number): Chapter[] {
  const runs: Chapter[][] = []
  let run: Chapter[] = []
  for (const raw of description.split(/\r?\n/)) {
    if (raw.trim() === '') continue
    const c = parseLine(raw)
    // En rad med bara en stämpel (ingen titel) bryter inte listan.
    if (!c) {
      if (/^\s*[[(]?(?:\d{1,2}:)?\d{1,2}:\d{2}[\])]?\s*$/.test(raw)) continue
      if (run.length > 0) { runs.push(run); run = [] }
      continue
    }
    // En ny lista börjar om på 0:00.
    if (run.length > 0 && c.startSec === 0) { runs.push(run); run = [] }
    run.push(c)
  }
  if (run.length > 0) runs.push(run)
  for (const candidate of runs) {
    const trimmed = durationSec && durationSec > 0 ? candidate.filter((c) => c.startSec < durationSec) : candidate
    if (valid(trimmed)) return trimmed
  }
  return []
}

/** Kapitlet som pågår vid `positionSec`; -1 utan kapitel. */
export function chapterAt(chapters: Chapter[], positionSec: number): number {
  let found = -1
  for (let i = 0; i < chapters.length; i++) {
    if (chapters[i]!.startSec <= positionSec) found = i
    else break
  }
  return found
}
