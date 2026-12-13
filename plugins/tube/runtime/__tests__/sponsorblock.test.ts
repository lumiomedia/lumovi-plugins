import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { DEFAULT_ACTIONS, fetchSegments, getActions, segmentToSkip, segmentUnder, setAction, sha256Hex, type SbSegment } from '../sponsorblock'

beforeEach(() => __resetScopedStorage())

describe('sha256Hex', () => {
  it('matches the known vectors', () => {
    expect(sha256Hex('')).toBe('e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855')
    expect(sha256Hex('abc')).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(sha256Hex('a'.repeat(200))).toBe('c2a908d98f5df987ade41b5fce213067efbcc21ef2240212a41e54b5e7c28ae5')
  })
})

const answer = (status: number, body: unknown) => vi.fn(async () => ({ ok: status >= 200 && status < 300, status, json: async () => body })) as unknown as typeof fetch
const seg = (category: string, start: number, end: number, extra: Record<string, unknown> = {}) => ({ segment: [start, end], category, UUID: `${category}-${start}`, actionType: 'skip', ...extra })

describe('fetchSegments', () => {
  it('asks with the first four characters of the hash, never the video id', async () => {
    const f = answer(200, [])
    await fetchSegments('dQw4w9WgXcQ', { fetch: f })
    const url = new URL((f as unknown as ReturnType<typeof vi.fn>).mock.calls[0]![0] as string)
    expect(url.origin).toBe('https://sponsor.ajay.app')
    expect(url.pathname).toBe(`/api/skipSegments/${sha256Hex('dQw4w9WgXcQ').slice(0, 4)}`)
    expect(url.href).not.toContain('dQw4w9WgXcQ')
    expect(JSON.parse(url.searchParams.get('categories')!)).toEqual(['sponsor', 'selfpromo', 'interaction', 'intro', 'outro', 'preview', 'filler', 'music_offtopic'])
  })

  it('keeps only the segments of this video, sorted, as seconds', async () => {
    const f = answer(200, [
      { videoID: 'other', segments: [seg('sponsor', 1, 2)] },
      { videoID: 'dQw4w9WgXcQ', segments: [seg('outro', 200, 212.5), seg('sponsor', 30.25, 61), seg('sponsor', 5, 6, { actionType: 'mute' }), seg('unknown_kind', 7, 9), { segment: ['x'], category: 'sponsor' }] },
    ])
    expect(await fetchSegments('dQw4w9WgXcQ', { fetch: f })).toEqual([
      { startSec: 30.25, endSec: 61, category: 'sponsor', uuid: 'sponsor-30.25' },
      { startSec: 200, endSec: 212.5, category: 'outro', uuid: 'outro-200' },
    ])
  })

  it('no segments, a miss and a network error are all "none"', async () => {
    expect(await fetchSegments('abc', { fetch: answer(404, 'Not Found') })).toEqual([])
    expect(await fetchSegments('abc', { fetch: answer(500, {}) })).toEqual([])
    expect(await fetchSegments('abc', { fetch: vi.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch })).toEqual([])
  })
})

describe('what to do with a segment', () => {
  const segments: SbSegment[] = [
    { startSec: 30, endSec: 60, category: 'sponsor', uuid: 'a' },
    { startSec: 100, endSec: 110, category: 'selfpromo', uuid: 'b' },
    { startSec: 200, endSec: 210, category: 'outro', uuid: 'c' },
  ]

  it('sponsors are skipped by default; self-promotion asks; outros are only shown', () => {
    expect(DEFAULT_ACTIONS.sponsor).toBe('skip')
    expect(DEFAULT_ACTIONS.selfpromo).toBe('ask')
    expect(DEFAULT_ACTIONS.outro).toBe('show')
    expect(getActions()).toEqual(DEFAULT_ACTIONS)
  })

  it('a choice is remembered', () => {
    setAction('sponsor', 'ask')
    setAction('filler', 'skip')
    expect(getActions().sponsor).toBe('ask')
    expect(getActions().filler).toBe('skip')
    expect(getActions().outro).toBe('show')
  })

  it('segmentToSkip: the "skip" segment the position just entered, once', () => {
    const done = new Set<string>()
    expect(segmentToSkip(segments, DEFAULT_ACTIONS, 29.9, done)).toBeNull()
    expect(segmentToSkip(segments, DEFAULT_ACTIONS, 30.2, done)?.uuid).toBe('a')
    done.add('a')
    // Seeking back into it afterwards is the viewer's choice.
    expect(segmentToSkip(segments, DEFAULT_ACTIONS, 40, done)).toBeNull()
    // "ask" and "show" are never skipped on their own.
    expect(segmentToSkip(segments, DEFAULT_ACTIONS, 105, done)).toBeNull()
    expect(segmentToSkip(segments, DEFAULT_ACTIONS, 205, done)).toBeNull()
  })

  it('a segment the position lands in the last half second of is not worth skipping', () => {
    expect(segmentToSkip(segments, DEFAULT_ACTIONS, 59.8, new Set())).toBeNull()
  })

  it('segmentUnder: the segment to offer a skip button for ("ask" and "skip"), not "show" or "off"', () => {
    expect(segmentUnder(segments, DEFAULT_ACTIONS, 105)?.uuid).toBe('b')
    expect(segmentUnder(segments, DEFAULT_ACTIONS, 40)?.uuid).toBe('a')
    expect(segmentUnder(segments, DEFAULT_ACTIONS, 205)).toBeNull()
    expect(segmentUnder(segments, { ...DEFAULT_ACTIONS, selfpromo: 'off' }, 105)).toBeNull()
    expect(segmentUnder(segments, DEFAULT_ACTIONS, 70)).toBeNull()
  })
})
