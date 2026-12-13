/**
 * NAMNSTÄDNING (Live TV-listan 2026-12-13). Leverantörernas kanalnamn bär
 * ofta landskod, kvalitet och stiliserade bokstäver: "SE: MAX EXTRA 5 ᴿᴬᵂ",
 * "TV4 Hits FHD SE", "UK| BBC One". Det här ger visningsnamnet — källnamnet
 * finns kvar i `originalName`, så nycklar, EPG-matchning, favoriter och
 * kvalitetsmärket fortsätter läsa det.
 *
 * Landskoder tas bara bort ur en fast lista, så "NHL: …" och liknande
 * förkortningar som råkar se ut som en kod får stå kvar.
 */

const COUNTRY_CODES = new Set([
  // ISO-koder som förekommer i listor, plus UK och de vanliga trebokstavsformerna.
  'AL', 'AR', 'AT', 'AU', 'BA', 'BE', 'BG', 'BR', 'CA', 'CH', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GB', 'GR',
  'HR', 'HU', 'IE', 'IL', 'IN', 'IR', 'IS', 'IT', 'LT', 'LV', 'MK', 'MT', 'MX', 'NL', 'NO', 'NZ', 'PK', 'PL', 'PT', 'RO',
  'RS', 'RU', 'SE', 'SI', 'SK', 'TR', 'UA', 'UK', 'US', 'ZA',
  'USA', 'CAN', 'GER', 'SWE', 'NOR', 'DEN', 'FIN', 'ESP', 'ITA', 'FRA', 'POR', 'POL', 'TUR', 'ARA', 'LAT', 'EXYU', 'NORDIC',
])

/** Småkapitäler och liknande saknar kompatibilitetsuppdelning i NFKC. */
const SMALL_CAPS: Record<string, string> = {
  'ᴀ': 'A', 'ʙ': 'B', 'ᴄ': 'C', 'ᴅ': 'D', 'ᴇ': 'E', 'ꜰ': 'F', 'ɢ': 'G', 'ʜ': 'H', 'ɪ': 'I', 'ᴊ': 'J', 'ᴋ': 'K', 'ʟ': 'L', 'ᴍ': 'M',
  'ɴ': 'N', 'ᴏ': 'O', 'ᴘ': 'P', 'ǫ': 'Q', 'ʀ': 'R', 'ꜱ': 'S', 'ᴛ': 'T', 'ᴜ': 'U', 'ᴠ': 'V', 'ᴡ': 'W', 'ʏ': 'Y', 'ᴢ': 'Z',
}

/**
 * Landskoder som också är vanliga ord eller klubbförkortningar ("BOLLNÄS IS",
 * "JÄRNA SK", "Made IN") tas inte bort SIST i namnet — bara som prefix med
 * kolon eller streck, där avsikten är tydlig.
 */
const AMBIGUOUS_SUFFIX = new Set(['IS', 'IT', 'IN', 'AT', 'BE', 'AL', 'SK', 'SI', 'MT', 'IL', 'IR', 'PK'])

const QUALITY_RE = /^(?:FHD|UHD|HD|SD|4K|8K|HEVC|H\.?26[45]|1080[PI]?|720P|50FPS|60FPS)$/i
const PREFIX_RE = /^\s*(?:\|([A-Za-z]{2,6})\||\[([A-Za-z]{2,6})\]|([A-Za-z]{2,6})\s*[:|])\s*/
const BRACKET_TAIL_RE = /\s*(?:\([^()]*\)|\[[^[\]]*\])$/
const LAST_TOKEN_RE = /(?:\s*\|)?\s+(\S+)$/

function plainLetters(name: string): string {
  return name.normalize('NFKC').replace(/[ᴀʙᴄᴅᴇꜰɢʜɪᴊᴋʟᴍɴᴏᴘǫʀꜱᴛᴜᴠᴡʏᴢ]/g, (c) => SMALL_CAPS[c] ?? c)
}

const isCountry = (code: string | undefined): boolean => !!code && COUNTRY_CODES.has(code.toUpperCase())
const isSuffixCountry = (token: string): boolean =>
  token === token.toUpperCase() && COUNTRY_CODES.has(token) && !AMBIGUOUS_SUFFIX.has(token)
const isNoise = (token: string): boolean => QUALITY_RE.test(token) || isSuffixCountry(token)
const trimEdges = (value: string): string => value.replace(/\s+/g, ' ').replace(/^[\s|\-–]+|[\s|\-–]+$/g, '')

/**
 * Svansen skalas token för token: landskod och kvalitet bort, parenteser och
 * en ensam variantbokstav efter en borttagen token ("TV4 FHD SE B") sparas.
 * Bara svansen — mitt i ett evenemangsnamn ("| 8K EXCLUSIVE |") rörs inget.
 */
function stripTail(name: string): string {
  let body = name
  let kept = ''
  for (;;) {
    const bracket = BRACKET_TAIL_RE.exec(body)
    if (bracket && bracket.index > 0) {
      kept = bracket[0] + kept
      body = trimEdges(body.slice(0, bracket.index))
      continue
    }
    const last = LAST_TOKEN_RE.exec(body)
    if (!last) break
    const token = last[1]
    if (isNoise(token)) {
      body = trimEdges(body.slice(0, last.index))
      continue
    }
    if (/^[A-Z0-9]$/.test(token)) {
      const before = body.slice(0, last.index)
      const prev = LAST_TOKEN_RE.exec(before)
      if (prev && isNoise(prev[1])) {
        kept = ` ${token}${kept}`
        body = trimEdges(before)
        continue
      }
    }
    break
  }
  return trimEdges(body + kept)
}

export function tidyChannelName(name: string): string {
  let out = trimEdges(plainLetters(name))
  const prefix = PREFIX_RE.exec(out)
  if (prefix && isCountry(prefix[1] ?? prefix[2] ?? prefix[3])) out = trimEdges(out.slice(prefix[0].length))
  out = stripTail(out)
  // Ensam kvar: bara brus ("SE: FHD") — då är originalet bättre än tomt.
  if (!out || isNoise(out)) return name
  return out
}
