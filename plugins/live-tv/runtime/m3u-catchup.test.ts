import { describe, expect, it } from 'vitest'
import { buildM3uCatchupUrl, sanitizeM3uCatchup } from './m3u-catchup'

// 2026-09-02 18:00:00 UTC → 1788372000
const START = Date.UTC(2026, 8, 2, 18, 0, 0)
const END = START + 2 * 3_600_000
const NOW = START + 3 * 3_600_000
const s = (ms: number) => String(Math.floor(ms / 1000))
const build = (url: string, type: string, source?: string) =>
  buildM3uCatchupUrl(url, { type: type as never, source, days: 7 }, START, END, NOW)

function local(ms: number): string {
  const d = new Date(ms)
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}`
}

describe('buildM3uCatchupUrl', () => {
  it('default: fills the catchup-source template', () => {
    expect(build('http://h/live.ts', 'default', 'http://h/arc?utc={utc}&lutc={lutc}&d={duration}')).toBe(
      `http://h/arc?utc=${s(START)}&lutc=${s(NOW)}&d=7200`,
    )
  })

  it('append: adds the template to the channel url, joining with & when the url has a query', () => {
    expect(build('http://h/c.m3u8', 'append', '?start=${start}&end=${end}')).toBe(`http://h/c.m3u8?start=${s(START)}&end=${s(END)}`)
    expect(build('http://h/c.m3u8?token=1', 'append', '?start={start}')).toBe(`http://h/c.m3u8?token=1&start=${s(START)}`)
  })

  it('shift: utc and lutc in the query', () => {
    expect(build('http://h/c.m3u8', 'shift')).toBe(`http://h/c.m3u8?utc=${s(START)}&lutc=${s(NOW)}`)
    expect(build('http://h/c.m3u8?a=1', 'shift')).toBe(`http://h/c.m3u8?a=1&utc=${s(START)}&lutc=${s(NOW)}`)
  })

  it('flussonic: hls gets name-start-duration, mpegts gets timeshift_abs', () => {
    expect(build('http://f.tv/ch1/index.m3u8?token=x', 'flussonic')).toBe(`http://f.tv/ch1/index-${s(START)}-7200.m3u8?token=x`)
    expect(build('http://f.tv/ch1/mpegts', 'flussonic')).toBe(`http://f.tv/ch1/timeshift_abs-${s(START)}.ts`)
    expect(build('http://f.tv/plain.ts', 'flussonic')).toBeNull()
  })

  it('xc: Xtream timeshift path from an M3U channel url', () => {
    const d = new Date(START)
    const p = (n: number) => String(n).padStart(2, '0')
    const stamp = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}:${p(d.getHours())}-${p(d.getMinutes())}`
    expect(build('http://x.tv:8080/live/u/p/123.ts', 'xc')).toBe(`http://x.tv:8080/timeshift/u/p/120/${stamp}/123.ts`)
    expect(build('http://x.tv:8080/u/p/123', 'xc')).toBe(`http://x.tv:8080/timeshift/u/p/120/${stamp}/123.ts`)
    expect(build('http://x.tv/other/path.m3u8', 'xc')).toBeNull()
  })

  it('Huawei/ZTE playseek in local time, both template styles', () => {
    expect(build('http://z/c.m3u8', 'append', '?playseek=${(b)yyyyMMddHHmmss}-${(e)yyyyMMddHHmmss}')).toBe(
      `http://z/c.m3u8?playseek=${local(START)}-${local(END)}`,
    )
    expect(build('http://z/c.m3u8', 'append', '?playseek={utc:YmdHMS}-{utcend:YmdHMS}')).toBe(
      'http://z/c.m3u8?playseek=20260902180000-20260902200000',
    )
  })

  it('offset and divided duration placeholders', () => {
    expect(build('http://h/c', 'append', '?o={offset:60}&m={duration:60}')).toBe('http://h/c?o=180&m=120')
  })

  it('keeps kodi-style |headers at the end', () => {
    expect(build('http://h/c.m3u8|User-Agent=VLC', 'shift')).toBe(`http://h/c.m3u8?utc=${s(START)}&lutc=${s(NOW)}|User-Agent=VLC`)
  })

  it('forced: picks xc, flussonic or shift from the url', () => {
    expect(build('http://x.tv/live/u/p/9.ts', 'forced')).toContain('/timeshift/u/p/120/')
    expect(build('http://f.tv/ch1/index.m3u8', 'forced')).toBe(`http://f.tv/ch1/index-${s(START)}-7200.m3u8`)
    expect(build('http://h/any/stream.m3u8', 'forced')).toBe(`http://h/any/stream.m3u8?utc=${s(START)}&lutc=${s(NOW)}`)
  })
})

describe('sanitizeM3uCatchup', () => {
  it('accepts known types with days, rejects the rest', () => {
    expect(sanitizeM3uCatchup({ type: 'shift', days: 3 })).toEqual({ type: 'shift', days: 3 })
    expect(sanitizeM3uCatchup({ type: 'append', source: '?a={utc}', days: 2 })).toEqual({ type: 'append', source: '?a={utc}', days: 2 })
    expect(sanitizeM3uCatchup({ type: 'append', days: 2 })).toBeUndefined()
    expect(sanitizeM3uCatchup({ type: 'vod', days: 2 })).toBeUndefined()
    expect(sanitizeM3uCatchup({ type: 'shift', days: 0 })).toBeUndefined()
    expect(sanitizeM3uCatchup(null)).toBeUndefined()
  })
})
