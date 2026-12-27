import { qualityFromName } from '../../live-tv-model'

/**
 * Städning av namn som kommer rakt från källorna (handoffen 2026-12-27, "Data
 * som behöver städas"). Rena funktioner. Regeln för alla: går namnet inte att
 * tolka lämnas originalet tillbaka — hellre det än en gissning.
 * Upphöjda märken (ᴸᶦᵛᵉ) tas som förut av `displayTitle`.
 */

/** "A - B" med mellanslag runt strecket: två lag. */
const TEAMS = /^(.+?)\s+-\s+(.+)$/

/** `Premier League : Coventry - Chelsea` → titel + typ; `Pl-studion: Coventry - Chelsea` → bara lagen. */
export function cleanProgrammeTitle(title: string): { title: string; kind: string | null } {
  const colon = title.indexOf(':')
  if (colon <= 0) return { title, kind: null }
  const head = title.slice(0, colon)
  const teams = TEAMS.exec(title.slice(colon + 1).trim())
  if (!teams) return { title, kind: null }
  // " : " med luft före kolonet är källornas sätt att skriva ligan. Utan luften stryks bara
  // studioprogram ("Pl-studion:"): "Mission: Impossible - Fallout" är en titel, inte en match.
  const league = /\s$/.test(head)
  if (!league && !/studio/i.test(head)) return { title, kind: null }
  const kind = league ? head.trim() : null
  return { title: `${teams[1].trim()} – ${teams[2].trim()}`, kind: kind || null }
}

/** VERSALER → Versaler, utom korta förkortningar (BK, IF, FC). */
function teamCase(name: string): string {
  return name.trim().split(/\s+/).map((word) => {
    if (word !== word.toUpperCase() || word === word.toLowerCase()) return word
    if (word.length <= 3) return word
    return word.charAt(0) + word.slice(1).toLowerCase()
  }).join(' ')
}

/** `NEXT | AVESTA BK VS BJÖRBO IF | Sun 27 Dec 14:25 CET (SE) | 8K EXCL…` → titel + klockslag. null = inte en händelsekanal. */
export function cleanEventChannel(name: string): { title: string; time: string | null } | null {
  const parts = name.split('|').map((p) => p.trim())
  if (parts.length < 3 || !/^(NEXT|LIVE|NOW)$/i.test(parts[0])) return null
  const teams = parts[1].split(/\s+VS\.?\s+/i)
  const title = teams.length === 2 ? `${teamCase(teams[0])} – ${teamCase(teams[1])}` : teamCase(parts[1])
  if (!title) return null
  const time = /\b(\d{1,2}:\d{2})\b/.exec(parts[2])?.[1] ?? null
  return { title, time }
}

const QUALITY_WORD = /\s+(4K|UHD|FHD|HD|SD)\b/gi
/** Landsmärken som källorna hänger på kanalnamn. En lista, inte "två versaler": "Nova TV" och "Disney XD" är namn. */
const COUNTRY_TAG = /\s+(SE|NO|DK|FI|IS|UK|GB|IE|US|CA|DE|AT|CH|NL|BE|FR|ES|PT|IT|PL|CZ|SK|HU|RO|BG|GR|TR|HR|RS|SI|EE|LV|LT|IN|AU|NZ|BR|MX|AR)$/

/** `V Sport Premium FHD SE` → namn + kvalitet. Landsmärket tas bara med kvalitetsordet: "CNN US" ska stå kvar. */
export function cleanChannelName(name: string): { name: string; quality: string | null } {
  const quality = qualityFromName(name)
  const withoutQuality = name.replace(QUALITY_WORD, '')
  if (withoutQuality === name) return { name, quality }
  const cleaned = withoutQuality.replace(COUNTRY_TAG, '').trim()
  return { name: cleaned || name, quality }
}

/** `S2026 E166 Omgång 17. Från … (27/12-26).` → avsnittet för sig, beskrivningen utan datum. */
export function splitEpisode(description: string): { episode: string | null; description: string } {
  const head = /^S(\d+)\s*E(\d+)\s+/.exec(description)
  // Sändningens datum och tid först i texten ("2026-12-27 21:00 Nyheter …") säger tablåraden redan.
  const stamp = /^\d{4}-\d{2}-\d{2}(\s+\d{1,2}:\d{2})?\s+/
  if (!head) return { episode: null, description: description.replace(stamp, '') }
  const rest = description.slice(head[0].length).replace(stamp, '').replace(/\s*\(\d{1,2}\/\d{1,2}-\d{2,4}\)\.?\s*$/, '').trim()
  return { episode: `S${head[1]} E${head[2]}`, description: rest }
}
