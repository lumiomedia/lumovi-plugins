/**
 * LANDSFILTRET (Live TV-listan 2026-12-13): vilket land en grupp hör till,
 * läst ur gruppnamnet. Leverantörer skriver det på några få sätt — "Live:
 * Sweden", "SE | Sport", "|DK| Nyheder", "[NO] Barn", "Kids [FR]" — och en
 * grupp utan igenkänt land ("Live Events", "24/7") hör inte till något och
 * döljs aldrig av filtret.
 *
 * Koderna är kanoniska: GB och tre bokstäver blir sina två (UK, SE, DE …).
 */

const CODE_ALIASES: Record<string, string> = {
  GB: 'UK', UK: 'UK', SWE: 'SE', NOR: 'NO', DEN: 'DK', DNK: 'DK', FIN: 'FI', GER: 'DE', DEU: 'DE', FRA: 'FR', ESP: 'ES',
  ITA: 'IT', POR: 'PT', PRT: 'PT', POL: 'PL', TUR: 'TR', NLD: 'NL', NED: 'NL', USA: 'US', CAN: 'CA', AUS: 'AU', IRL: 'IE',
  BEL: 'BE', AUT: 'AT', SUI: 'CH', CHE: 'CH', GRE: 'GR', GRC: 'GR', ROU: 'RO', HUN: 'HU', CZE: 'CZ', BRA: 'BR', ARG: 'AR', MEX: 'MX',
}

const TWO_LETTER = new Set([
  'AL', 'AR', 'AT', 'AU', 'BA', 'BE', 'BG', 'BR', 'CA', 'CH', 'CY', 'CZ', 'DE', 'DK', 'EE', 'ES', 'FI', 'FR', 'GR', 'HR',
  'HU', 'IE', 'IL', 'IN', 'IS', 'IT', 'LT', 'LV', 'MK', 'MT', 'MX', 'NL', 'NO', 'NZ', 'PK', 'PL', 'PT', 'RO', 'RS', 'RU',
  'SE', 'SI', 'SK', 'TR', 'UA', 'US', 'ZA',
])

/** Engelska och inhemska landsnamn (gemener). Längre namn före kortare ("united kingdom" före "kingdom"). */
const NAMES: [string, string][] = [
  ['united kingdom', 'UK'], ['great britain', 'UK'], ['england', 'UK'], ['scotland', 'UK'], ['britain', 'UK'],
  ['united states', 'US'], ['usa', 'US'], ['america', 'US'],
  ['sweden', 'SE'], ['sverige', 'SE'], ['swedish', 'SE'], ['svenska', 'SE'],
  ['norway', 'NO'], ['norge', 'NO'], ['norwegian', 'NO'],
  ['denmark', 'DK'], ['danmark', 'DK'], ['danish', 'DK'],
  ['finland', 'FI'], ['suomi', 'FI'], ['finnish', 'FI'],
  ['germany', 'DE'], ['deutschland', 'DE'], ['german', 'DE'],
  ['france', 'FR'], ['french', 'FR'],
  ['spain', 'ES'], ['espana', 'ES'], ['españa', 'ES'], ['spanish', 'ES'],
  ['italy', 'IT'], ['italia', 'IT'], ['italian', 'IT'],
  ['portugal', 'PT'], ['netherlands', 'NL'], ['nederland', 'NL'], ['holland', 'NL'], ['dutch', 'NL'],
  ['belgium', 'BE'], ['belgie', 'BE'], ['austria', 'AT'], ['österreich', 'AT'], ['switzerland', 'CH'], ['schweiz', 'CH'],
  ['poland', 'PL'], ['polska', 'PL'], ['turkey', 'TR'], ['türkiye', 'TR'], ['turkiye', 'TR'],
  ['greece', 'GR'], ['romania', 'RO'], ['hungary', 'HU'], ['czech', 'CZ'], ['croatia', 'HR'], ['serbia', 'RS'],
  ['ireland', 'IE'], ['canada', 'CA'], ['australia', 'AU'], ['new zealand', 'NZ'], ['brazil', 'BR'], ['brasil', 'BR'],
  ['argentina', 'AR'], ['mexico', 'MX'], ['india', 'IN'], ['pakistan', 'PK'], ['russia', 'RU'], ['ukraine', 'UA'],
  ['iceland', 'IS'], ['ísland', 'IS'], ['estonia', 'EE'], ['latvia', 'LV'], ['lithuania', 'LT'], ['bulgaria', 'BG'],
  ['albania', 'AL'], ['israel', 'IL'], ['south africa', 'ZA'], ['slovenia', 'SI'], ['slovakia', 'SK'],
]

function canonical(code: string): string | null {
  const upper = code.toUpperCase()
  if (CODE_ALIASES[upper]) return CODE_ALIASES[upper]
  return TWO_LETTER.has(upper) ? upper : null
}

const LEAD_RE = /^\s*(?:\|([A-Za-z]{2,3})\||\[([A-Za-z]{2,3})\]|\(([A-Za-z]{2,3})\)|([A-Za-z]{2,3})\s*[:|\-–])/
const BRACKET_RE = /[[(]([A-Za-z]{2,3})[\])]\s*$/

const escapeRe = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
const NAME_RES: [RegExp, string][] = NAMES.map(([name, code]) => [new RegExp(`(?:^|[^\\p{L}])${escapeRe(name)}(?:$|[^\\p{L}])`, 'iu'), code])

export function countryOfGroup(group: string): string | null {
  const lead = LEAD_RE.exec(group)
  if (lead) {
    const code = canonical(lead[1] ?? lead[2] ?? lead[3] ?? lead[4])
    if (code) return code
  }
  const bracket = BRACKET_RE.exec(group)
  if (bracket) {
    const code = canonical(bracket[1])
    if (code) return code
  }
  for (const [re, code] of NAME_RES) if (re.test(group)) return code
  return null
}

/** Länderna i en lista med grupper, med summerat antal kanaler, flest först. */
export function countriesInGroups(groups: readonly { name: string; count: number }[]): { code: string; count: number }[] {
  const counts = new Map<string, number>()
  for (const group of groups) {
    const code = countryOfGroup(group.name)
    if (code) counts.set(code, (counts.get(code) ?? 0) + group.count)
  }
  return [...counts.entries()].map(([code, count]) => ({ code, count })).sort((a, b) => b.count - a.count || a.code.localeCompare(b.code))
}

/** Landets namn på användarens språk ("SE" → "Sweden"/"Sverige"). */
export function countryLabel(code: string, locale: string): string {
  try {
    const names = new Intl.DisplayNames([locale], { type: 'region' })
    return names.of(code === 'UK' ? 'GB' : code) ?? code
  } catch {
    return code
  }
}

/**
 * Växla ett land i filtret. Utan filter är alla länder påslagna, så att slå
 * av ett land ger "alla utom det". Blir alla påslagna igen försvinner filtret.
 */
export function toggleCountry(current: readonly string[] | undefined, code: string, all: readonly string[]): string[] | undefined {
  const on = new Set(current && current.length > 0 ? current : all)
  if (on.has(code)) on.delete(code)
  else on.add(code)
  const next = all.filter((c) => on.has(c))
  return next.length === all.length || next.length === 0 ? undefined : next
}

const LANG_COUNTRY: Record<string, string> = { sv: 'SE', nb: 'NO', nn: 'NO', no: 'NO', da: 'DK', fi: 'FI', de: 'DE', fr: 'FR', es: 'ES', it: 'IT', nl: 'NL', pl: 'PL', pt: 'PT', tr: 'TR' }

/** Landet för "Bara …": appens språk om landet finns i listan, annars landet med flest kanaler. */
export function preferredCountry(lang: string, countries: readonly { code: string }[]): string | null {
  const fromLang = LANG_COUNTRY[lang.toLowerCase().split(/[-_]/)[0]]
  if (fromLang && countries.some((c) => c.code === fromLang)) return fromLang
  return countries[0]?.code ?? null
}
