import { beforeEach, describe, expect, it } from 'vitest'
import { __resetForTests } from '@/lib/plugin-sdk'
import type { M3uChannel } from './live-tv-data'
import {
  NEW_FOR_MS,
  familyKey,
  getRecentlyAddedMarks,
  isNewlyAdded,
  recentlyAdded,
  recordLoadedChannels,
  streamAddress,
  updateMarks,
} from './recently-added'

const BASE = 'http://panel.example:8080/live/user/pass'
const ch = (id: number, base = BASE, ext = '.ts'): M3uChannel => ({ name: `C${id}`, group: 'G', url: `${base}/${id}${ext}`, tvgId: null })
const range = (from: number, to: number, base = BASE) => Array.from({ length: to - from + 1 }, (_, i) => ch(from + i, base))

beforeEach(() => __resetForTests())

describe('streamAddress', () => {
  it('läser id ur Xtreams live-adress och get.php-adressen', () => {
    expect(streamAddress(`${BASE}/12345.ts`)).toEqual({ family: BASE, id: 12345 })
    expect(streamAddress('http://p:80/user/pass/77')).toEqual({ family: 'http://p:80/user/pass', id: 77 })
    expect(streamAddress(`${BASE}/9.m3u8?token=x`)).toEqual({ family: BASE, id: 9 })
  })

  it('ger null när sista ledet inte är ett id', () => {
    expect(streamAddress('http://cdn/hls/svt1/index.m3u8')).toBeNull()
    expect(streamAddress('http://cdn/hls/svt1')).toBeNull()
    expect(streamAddress('http://cdn/0.ts')).toBeNull()
  })
})

describe('recentlyAdded', () => {
  it('högst id först, tio stycken', () => {
    const channels = range(1, 40)
    expect(recentlyAdded(channels, {}).map((r) => r.channel.name)).toEqual(['C40', 'C39', 'C38', 'C37', 'C36', 'C35', 'C34', 'C33', 'C32', 'C31'])
  })

  it('en liten familj (vanlig M3U med blandade adresser) ger ingen rad', () => {
    const channels = [ch(5, 'http://a/x'), ch(9, 'http://b/y'), ch(3, 'http://c/z')]
    expect(recentlyAdded(channels, {})).toEqual([])
  })

  it('två konton turas om när inget datum finns', () => {
    const other = 'http://other/live/u/p'
    const channels = [...range(1, 20), ...range(500, 520, other)]
    expect(recentlyAdded(channels, {}, 4).map((r) => r.channel.url)).toEqual([`${BASE}/20.ts`, `${other}/520.ts`, `${BASE}/19.ts`, `${other}/519.ts`])
  })

  it('kanaler med datum (sedda efter baslinjen) står först', () => {
    const other = 'http://other/live/u/p'
    const t0 = 1_000_000
    let marks = updateMarks({}, [...range(1, 20), ...range(500, 520, other)], t0)!
    marks = updateMarks(marks, [...range(1, 22)], t0 + 5000)!
    const out = recentlyAdded([...range(1, 22), ...range(500, 520, other)], marks, 4)
    expect(out.map((r) => r.channel.url)).toEqual([`${BASE}/22.ts`, `${BASE}/21.ts`, `${BASE}/20.ts`, `${other}/520.ts`])
    expect(out[0]!.addedAt).toBe(t0 + 5000)
    expect(out[2]!.addedAt).toBeNull()
    expect(out[3]!.addedAt).toBeNull()
  })
})

describe('märkena', () => {
  it('baslinje först: inget är nytt, sedan får nya id en sats med tid', () => {
    const t0 = 1_000_000
    const first = updateMarks({}, range(1, 15), t0)!
    expect(first[familyKey(BASE)]).toEqual({ max: 15, batches: [] })
    expect(updateMarks(first, range(1, 15), t0 + 1)).toBeNull()
    // En borttagen kanal sänker inte märket.
    expect(updateMarks(first, range(1, 14), t0 + 1)).toBeNull()
    const second = updateMarks(first, range(1, 18), t0 + 2)!
    expect(second[familyKey(BASE)]).toEqual({ max: 18, batches: [{ from: 15, at: t0 + 2 }] })
  })

  it('sparar varken adress eller lösenord, bara en hash', () => {
    recordLoadedChannels(range(1, 12), 1)
    const stored = JSON.stringify(getRecentlyAddedMarks())
    expect(stored).not.toContain('pass')
    expect(stored).not.toContain('panel.example')
  })

  it('Ny-märket gäller en vecka', () => {
    expect(isNewlyAdded(1000, 1000 + NEW_FOR_MS - 1)).toBe(true)
    expect(isNewlyAdded(1000, 1000 + NEW_FOR_MS)).toBe(false)
    expect(isNewlyAdded(null, 0)).toBe(false)
  })
})
