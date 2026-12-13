/** En tidsatt textrad. Tom text är en paus i sången. */
export interface LyricLine {
  timeSec: number
  text: string
}

const STAMP = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g
const OFFSET = /\[offset:\s*([+-]?\d+)\s*\]/i
const WORD_STAMP = /<\d{1,3}:\d{1,2}(?:[.:]\d{1,3})?>/g

function fraction(digits: string | undefined): number {
  if (!digits) return 0
  return Number(digits) / 10 ** digits.length
}

/**
 * LRC → rader i tidsordning. Tål hundradelar och tusendelar, kolon före
 * bråkdelen, flera stämplar på en rad (refränger) och ordstämplar (tas bort).
 * `[offset:ms]` flyttar alla rader; positivt värde = texten kommer tidigare,
 * som i LRC-formatets beskrivning. Taggar och rader utan stämpel hoppas över.
 */
export function parseLrc(text: string): LyricLine[] {
  const offsetMatch = OFFSET.exec(text)
  const offsetSec = offsetMatch ? Number(offsetMatch[1]) / 1000 : 0
  const out: LyricLine[] = []
  for (const raw of text.split(/\r?\n/)) {
    const stamps: number[] = []
    let end = 0
    STAMP.lastIndex = 0
    for (let m = STAMP.exec(raw); m; m = STAMP.exec(raw)) {
      // Bara stämplar i radens början räknas; en hake mitt i texten är text.
      if (raw.slice(end, m.index).trim() !== '') break
      stamps.push(Number(m[1]) * 60 + Number(m[2]) + fraction(m[3]))
      end = m.index + m[0].length
    }
    if (stamps.length === 0) continue
    const line = raw.slice(end).replace(WORD_STAMP, '').replace(/\s+/g, ' ').trim()
    for (const t of stamps) out.push({ timeSec: Math.max(0, Math.round((t - offsetSec) * 1000) / 1000), text: line })
  }
  return out.sort((a, b) => a.timeSec - b.timeSec)
}

/** Osynkad text: en rad per rad, tomma rader kvar som styckebrytningar (inte sist). */
export function plainLines(text: string): string[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim())
  while (lines.length > 0 && lines[lines.length - 1] === '') lines.pop()
  return lines
}

/**
 * Raden som sjungs nu: den sista som har börjat. `nudgeSec` är lyssnarens
 * egen justering per låt (positivt = texten kommer senare). -1 före första raden.
 */
export function activeLine(lines: LyricLine[], positionSec: number, nudgeSec = 0): number {
  const at = positionSec - nudgeSec
  let lo = 0
  let hi = lines.length - 1
  let found = -1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    if (lines[mid]!.timeSec <= at) { found = mid; lo = mid + 1 } else hi = mid - 1
  }
  return found
}
