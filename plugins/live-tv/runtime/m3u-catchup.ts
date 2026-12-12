/**
 * CATCH-UP FÖR M3U-LISTOR: adressen till en avslutad sändning ur kanalens
 * `catchup`-fält (appen läser attributen `catchup`, `catchup-source`,
 * `catchup-days` ur spellistan, src-tauri/src/m3u_catchup.rs).
 *
 * Format:
 * - `default`   — `catchup-source` är hela adressen, med platshållare.
 * - `append`    — `catchup-source` läggs efter kanalens egen adress.
 * - `shift`     — `?utc={start}&lutc={nu}` efter kanalens adress.
 * - `flussonic` — `…/index.m3u8` → `…/index-{start}-{längd}.m3u8`,
 *                 `…/mpegts` → `…/timeshift_abs-{start}.ts`.
 * - `xc`        — Xtream-adress i en M3U-lista → panelens `/timeshift/`.
 * - `forced`    — "Prova repriser på alla kanaler": kanalen säger inget, så
 *                 formen gissas ur adressen (xc → flussonic → shift).
 *
 * Platshållare (båda de vanliga dialekterna):
 * - `{utc}` `{start}` `${start}` `${(b)timestamp}` — start, unix-sekunder
 * - `{utcend}` `{end}` `${end}` `${(e)timestamp}` — slut
 * - `{lutc}` `{now}` `${now}` `{timestamp}` `${timestamp}` — nu
 * - `{duration}` `${duration}` `{duration:N}` — längd i sekunder (/N)
 * - `{offset}` `${offset}` `{offset:N}` — nu − start i sekunder (/N)
 * - `{Y}{m}{d}{H}{M}{S}`, `{utc:YmdHMS}`, `{utcend:YmdHMS}` — UTC
 * - `${(b)yyyyMMddHHmmss}` `${(e)yyyyMMddHHmmss}` — lokal tid (Huawei/ZTE
 *   `playseek=` brukar stå så)
 */

export type M3uCatchupType = 'default' | 'append' | 'shift' | 'flussonic' | 'xc' | 'forced'

export interface M3uCatchup {
  type: M3uCatchupType
  source?: string
  days: number
}

const TYPES: readonly M3uCatchupType[] = ['default', 'append', 'shift', 'flussonic', 'xc', 'forced']

export function sanitizeM3uCatchup(raw: unknown): M3uCatchup | undefined {
  if (!raw || typeof raw !== 'object') return undefined
  const r = raw as Record<string, unknown>
  const type = TYPES.find((t) => t === r.type)
  const days = Number(r.days)
  if (!type || !Number.isFinite(days) || days <= 0) return undefined
  const source = typeof r.source === 'string' && r.source.trim() ? r.source.trim() : undefined
  if ((type === 'default' || type === 'append') && !source) return undefined
  return source ? { type, source, days } : { type, days }
}

const pad = (n: number) => String(n).padStart(2, '0')
const secs = (ms: number) => Math.floor(ms / 1000)

function utcFormat(ms: number, fmt: string): string {
  const d = new Date(ms)
  const map: Record<string, string> = {
    Y: String(d.getUTCFullYear()), m: pad(d.getUTCMonth() + 1), d: pad(d.getUTCDate()),
    H: pad(d.getUTCHours()), M: pad(d.getUTCMinutes()), S: pad(d.getUTCSeconds()),
  }
  return fmt.replace(/[YmdHMS]/g, (c) => map[c])
}

function localFormat(ms: number, fmt: string): string {
  if (fmt === 'timestamp') return String(secs(ms))
  const d = new Date(ms)
  return fmt
    .replace(/yyyy/g, String(d.getFullYear()))
    .replace(/MM/g, pad(d.getMonth() + 1))
    .replace(/dd/g, pad(d.getDate()))
    .replace(/HH/g, pad(d.getHours()))
    .replace(/mm/g, pad(d.getMinutes()))
    .replace(/ss/g, pad(d.getSeconds()))
}

export function fillCatchupTemplate(template: string, startMs: number, endMs: number, nowMs: number): string {
  const start = secs(startMs)
  const end = secs(endMs)
  const now = secs(nowMs)
  const duration = Math.max(0, end - start)
  const offset = Math.max(0, now - start)
  return template
    .replace(/\$\{\((b|e)\)([^}]+)\}/g, (_, which: string, fmt: string) => localFormat(which === 'b' ? startMs : endMs, fmt))
    .replace(/\{(utc|start|utcend|end):([^}]+)\}/g, (_, which: string, fmt: string) =>
      utcFormat(which === 'utc' || which === 'start' ? startMs : endMs, fmt))
    .replace(/\$?\{(duration|offset):(\d+)\}/g, (_, which: string, div: string) =>
      String(Math.floor((which === 'duration' ? duration : offset) / Math.max(1, Number(div)))))
    .replace(/\$?\{(utc|start|utcend|end|lutc|now|timestamp|duration|offset)\}/g, (_, key: string) => {
      switch (key) {
        case 'utc': case 'start': return String(start)
        case 'utcend': case 'end': return String(end)
        case 'duration': return String(duration)
        case 'offset': return String(offset)
        default: return String(now)
      }
    })
    .replace(/\{([YmdHMS])\}/g, (_, c: string) => utcFormat(startMs, c))
}

function appendQuery(url: string, query: string): string {
  const q = query.replace(/^[?&]/, '')
  if (!query.startsWith('?') && !query.startsWith('&')) return url + query
  return url + (url.includes('?') ? '&' : '?') + q
}

const FLUSSONIC_RE = /^(https?:\/\/[^/]+)\/(.*)\/([^/]*)(mpegts|\.m3u8)((?:\?.*)?)$/i
const FLUSSONIC_NAMES = new Set(['index', 'video', 'mono', 'tracks-v1a1', ''])
const XC_RE = /^(https?:\/\/[^/?#]+)\/(?:live\/)?([^/?#]+)\/([^/?#]+)\/(\d+)(?:\.(\w+))?$/i

function flussonicUrl(url: string, start: number, duration: number): string | null {
  const m = FLUSSONIC_RE.exec(url)
  if (!m) return null
  const [, origin, path, name, kind, query] = m
  if (kind.toLowerCase() === 'mpegts') return `${origin}/${path}/timeshift_abs-${start}.ts${query}`
  return `${origin}/${path}/${name}-${start}-${duration}.m3u8${query}`
}

function looksFlussonic(url: string): boolean {
  const m = FLUSSONIC_RE.exec(url)
  return Boolean(m && (m[4].toLowerCase() === 'mpegts' || FLUSSONIC_NAMES.has(m[3].toLowerCase())))
}

function xcUrl(url: string, startMs: number, durationMs: number): string | null {
  const m = XC_RE.exec(url)
  if (!m) return null
  const [, origin, user, pass, id] = m
  const d = new Date(startMs)
  const stamp = `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}:${pad(d.getHours())}-${pad(d.getMinutes())}`
  const minutes = Math.max(1, Math.round(durationMs / 60_000))
  return `${origin}/timeshift/${user}/${pass}/${minutes}/${stamp}/${id}.ts`
}

/** Adressen till sändningen `startMs`–`endMs`, eller null när formen inte går att bygga. */
export function buildM3uCatchupUrl(
  channelUrl: string,
  catchup: M3uCatchup,
  startMs: number,
  endMs: number,
  nowMs: number = Date.now(),
): string | null {
  // Kodi-stil `url|User-Agent=…`: rubrikerna hör till slutet, inte till frågan.
  const pipe = channelUrl.indexOf('|')
  const base = pipe >= 0 ? channelUrl.slice(0, pipe) : channelUrl
  const headers = pipe >= 0 ? channelUrl.slice(pipe) : ''
  const start = secs(startMs)
  const duration = Math.max(0, secs(endMs) - start)

  let type = catchup.type
  if (type === 'forced') type = XC_RE.test(base) ? 'xc' : looksFlussonic(base) ? 'flussonic' : 'shift'

  let out: string | null
  switch (type) {
    case 'default': {
      const src = catchup.source ?? ''
      out = /^https?:\/\//i.test(src) ? fillCatchupTemplate(src, startMs, endMs, nowMs) : appendQuery(base, fillCatchupTemplate(src, startMs, endMs, nowMs))
      break
    }
    case 'append':
      out = appendQuery(base, fillCatchupTemplate(catchup.source ?? '', startMs, endMs, nowMs))
      break
    case 'shift':
      out = appendQuery(base, `?utc=${start}&lutc=${secs(nowMs)}`)
      break
    case 'flussonic':
      out = flussonicUrl(base, start, duration)
      break
    case 'xc':
      out = xcUrl(base, startMs, endMs - startMs)
      break
    default:
      out = null
  }
  return out === null ? null : out + headers
}
