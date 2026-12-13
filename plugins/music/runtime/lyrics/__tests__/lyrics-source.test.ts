import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import type { Track } from '../../model'
import { getLyricsNudge, isOnlineLyricsOn, loadLyrics, setLyricsNudge, setOnlineLyrics, _resetLyricsForTest, type ServerLyrics } from '../lyrics-source'

const track: Track = { id: 't1', sourceId: 'src-1', title: 'Yellow', artist: 'Coldplay', album: 'Parachutes', durationSec: 267 }
const json = (status: number, body: unknown) => ({ ok: status >= 200 && status < 300, status, json: async () => body }) as unknown as Response

let fetched: string[] = []
const lrclib = (body: unknown, status = 200) => vi.fn(async (url: string) => { fetched.push(String(url)); return json(status, body) }) as unknown as typeof fetch

beforeEach(() => { __resetScopedStorage(); _resetLyricsForTest(); fetched = [] })
afterEach(() => vi.restoreAllMocks())

describe('loadLyrics: server first, then LRCLIB, then plain text', () => {
  it("the server's synced lyrics win and nothing goes online", async () => {
    const server = async (): Promise<ServerLyrics> => ({ synced: [{ timeSec: 1, text: 'a' }], plain: null })
    const fetch = lrclib({})
    expect(await loadLyrics(track, { server, fetch })).toEqual({ kind: 'synced', lines: [{ timeSec: 1, text: 'a' }], source: 'server' })
    expect(fetched).toEqual([])
  })

  it('no synced text on the server: LRCLIB is asked with title, artist, album and length', async () => {
    const fetch = lrclib({ syncedLyrics: '[00:33.80] Look at the stars', plainLyrics: 'Look at the stars' })
    const got = await loadLyrics(track, { server: async () => null, fetch })
    expect(got).toEqual({ kind: 'synced', lines: [{ timeSec: 33.8, text: 'Look at the stars' }], source: 'lrclib' })
    const url = new URL(fetched[0]!)
    expect(url.origin + url.pathname).toBe('https://lrclib.net/api/get')
    expect(Object.fromEntries(url.searchParams)).toEqual({ track_name: 'Yellow', artist_name: 'Coldplay', album_name: 'Parachutes', duration: '267' })
  })

  it('LRCLIB only has plain text: that is shown, unsynced', async () => {
    const got = await loadLyrics(track, { server: async () => null, fetch: lrclib({ syncedLyrics: null, plainLyrics: 'one\ntwo' }) })
    expect(got).toEqual({ kind: 'plain', lines: ['one', 'two'], source: 'lrclib' })
  })

  it("the server's plain text is kept when LRCLIB has nothing", async () => {
    const server = async (): Promise<ServerLyrics> => ({ synced: null, plain: ['own', 'words'] })
    expect(await loadLyrics(track, { server, fetch: lrclib({ message: 'not found' }, 404) })).toEqual({ kind: 'plain', lines: ['own', 'words'], source: 'server' })
  })

  it('an instrumental, a miss and a network error all mean no lyrics, never an exception', async () => {
    expect(await loadLyrics(track, { server: async () => null, fetch: lrclib({ instrumental: true, syncedLyrics: null, plainLyrics: null }) })).toEqual({ kind: 'none' })
    _resetLyricsForTest()
    expect(await loadLyrics(track, { server: async () => null, fetch: lrclib({}, 404) })).toEqual({ kind: 'none' })
    _resetLyricsForTest()
    const broken = vi.fn(async () => { throw new Error('offline') }) as unknown as typeof fetch
    expect(await loadLyrics(track, { server: async () => { throw new Error('boom') }, fetch: broken })).toEqual({ kind: 'none' })
  })

  it('with online lyrics off nothing leaves the device', async () => {
    setOnlineLyrics(false)
    expect(isOnlineLyricsOn()).toBe(false)
    const fetch = lrclib({ syncedLyrics: '[00:01.00]x' })
    expect(await loadLyrics(track, { server: async () => null, fetch })).toEqual({ kind: 'none' })
    expect(fetched).toEqual([])
  })

  it('in incognito nothing is looked up online either, and the miss is not remembered', async () => {
    const g = globalThis as unknown as { __lumioIncognitoSession?: { on: boolean; since: number | null } }
    g.__lumioIncognitoSession = { on: true, since: 1 }
    const fetch = lrclib({ syncedLyrics: '[00:01.00]x' })
    try {
      expect(await loadLyrics(track, { server: async () => null, fetch })).toEqual({ kind: 'none' })
      expect(fetched).toEqual([])
    } finally {
      g.__lumioIncognitoSession = { on: false, since: null }
    }
    // Back out of incognito: the same track is looked up now.
    expect((await loadLyrics(track, { server: async () => null, fetch })).kind).toBe('synced')
  })

  it('a track without a title or artist is never looked up online', async () => {
    const fetch = lrclib({ syncedLyrics: '[00:01.00]x' })
    expect(await loadLyrics({ ...track, artist: '' }, { server: async () => null, fetch })).toEqual({ kind: 'none' })
    expect(fetched).toEqual([])
  })

  it('found lyrics are remembered: the second time nothing is fetched, also after a restart', async () => {
    const fetch = lrclib({ syncedLyrics: '[00:01.00]x' })
    const first = await loadLyrics(track, { server: async () => null, fetch })
    expect(await loadLyrics(track, { server: async () => { throw new Error('not asked') }, fetch })).toEqual(first)
    _resetLyricsForTest({ keepStorage: true })
    expect(await loadLyrics(track, { server: async () => { throw new Error('not asked') }, fetch })).toEqual(first)
    expect(fetched.length).toBe(1)
  })

  it('a miss is only remembered until the app restarts', async () => {
    const miss = lrclib({}, 404)
    await loadLyrics(track, { server: async () => null, fetch: miss })
    await loadLyrics(track, { server: async () => null, fetch: miss })
    expect(fetched.length).toBe(1)
    _resetLyricsForTest({ keepStorage: true })
    await loadLyrics(track, { server: async () => null, fetch: miss })
    expect(fetched.length).toBe(2)
  })

  it('the same track on another source is its own entry', async () => {
    const fetch = lrclib({ syncedLyrics: '[00:01.00]x' })
    await loadLyrics(track, { server: async () => null, fetch })
    await loadLyrics({ ...track, sourceId: 'src-2' }, { server: async () => null, fetch })
    expect(fetched.length).toBe(2)
  })
})

describe('the listener\'s own timing per track', () => {
  it('is 0 until set, is stored per source and track, and 0 clears it', () => {
    expect(getLyricsNudge(track)).toBe(0)
    setLyricsNudge(track, 0.5)
    expect(getLyricsNudge(track)).toBe(0.5)
    expect(getLyricsNudge({ ...track, id: 't2' })).toBe(0)
    setLyricsNudge(track, 0)
    expect(getLyricsNudge(track)).toBe(0)
  })
  it('is kept within ±10 s', () => {
    setLyricsNudge(track, 99)
    expect(getLyricsNudge(track)).toBe(10)
    setLyricsNudge(track, -99)
    expect(getLyricsNudge(track)).toBe(-10)
  })
})
