import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { fakeClient, track } from '../../ui/__tests__/fake-client'
import { _resetPlayerForTest, getPlayerSnapshot, musicPlayer } from '../../player/engine'
import { useFakeAudio } from '../../ui/__tests__/player-fixture'
import {
  _emitHostFrameForTest, _resetPartyForTest, _setPartyIoForTest, closeParty, decide, getPartyState, openParty, resumeParty, setAutoApprove,
} from '../party-controller'

type Call = { url: string; method: string; body: unknown }
let calls: Call[] = []
let streams: Array<{ url: string; closed: boolean }> = []

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const guest = { id: 'p1', name: 'Sam', color: '#3CD6A3' }
const frame = (over: Record<string, unknown> = {}) => ({ code: 'FEST', status: 'open', title: null, guests: [guest], searches: [], pending: [], ...over })

beforeEach(() => {
  __resetScopedStorage()
  _resetPartyForTest()
  _resetPlayerForTest()
  useFakeAudio()
  calls = []
  streams = []
  _setPartyIoForTest({
    fetch: (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : null })
      if (url === '/api/party/room' && init.method === 'POST') return json(200, { ok: true, code: 'FEST', listening: true })
      if (url === '/api/party/state') return json(200, { open: true, code: 'FEST', title: null })
      return json(200, { ok: true })
    }) as typeof fetch,
    connect: (url) => { const s = { url, closed: false }; streams.push(s); return () => { s.closed = true } },
  })
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
})
afterEach(() => { _setClientFactoryForTest(null); _setPartyIoForTest(null) })

const flush = () => new Promise((r) => setTimeout(r, 0))

describe('festens kontroll på TV:n', () => {
  it('öppnar rummet och håller TV:ns ström öppen tills festen stängs', async () => {
    await openParty('Fredag')
    expect(calls[0]).toMatchObject({ url: '/api/party/room', method: 'POST', body: { title: 'Fredag' } })
    expect(getPartyState()).toMatchObject({ open: true, code: 'FEST' })
    expect(streams).toHaveLength(1)
    expect(streams[0].url).toBe('/api/party/events')
    await closeParty()
    expect(calls.at(-1)).toMatchObject({ url: '/api/party/room?code=FEST', method: 'DELETE' })
    expect(streams[0].closed).toBe(true)
    expect(getPartyState().open).toBe(false)
  })

  it('en gästs sökning besvaras med källans låtar, med låtnyckeln kvar på TV:n', async () => {
    const search = vi.fn(async () => ({ albums: [], tracks: [track('1', { title: 'Dancing Queen' }), track('2', { title: 'Waterloo' })] }))
    _setClientFactoryForTest(() => fakeClient({ search }))
    await openParty()
    _emitHostFrameForTest(frame({ searches: [{ requestId: 's1', by: guest, query: 'abba' }] }))
    await vi.waitFor(() => expect(calls.some((c) => c.url === '/api/party/answer')).toBe(true))
    expect(search).toHaveBeenCalledWith('abba', 20)
    const answer = calls.find((c) => c.url === '/api/party/answer')!.body as { requestId: string; items: Array<Record<string, unknown>> }
    expect(answer.requestId).toBe('s1')
    expect(answer.items[0]).toEqual({ key: 'src-1:1', title: 'Dancing Queen', artist: 'Lina Holm', album: 'Kvällsljus', durationSec: 198 })
    // Samma sökning i nästa ram besvaras inte igen.
    _emitHostFrameForTest(frame({ searches: [{ requestId: 's1', by: guest, query: 'abba' }] }))
    await flush()
    expect(calls.filter((c) => c.url === '/api/party/answer')).toHaveLength(1)
  })

  it('godkänt förslag läggs sist i kön och märks med gästens namn', async () => {
    _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async () => ({ albums: [], tracks: [track('1', { title: 'Dancing Queen' })] })) }))
    await openParty()
    musicPlayer.play([track('9', { title: 'SOS' })], 0)
    _emitHostFrameForTest(frame({ searches: [{ requestId: 's1', by: guest, query: 'abba' }] }))
    await vi.waitFor(() => expect(calls.some((c) => c.url === '/api/party/answer')).toBe(true))
    await decide({ id: 'q1', by: guest, item: { key: 'src-1:1', title: 'Dancing Queen', artist: 'Lina Holm' } }, true)
    expect(getPlayerSnapshot().queue.upNext.map((t) => t.title)).toEqual(['Dancing Queen'])
    expect(calls.find((c) => c.url === '/api/party/decide')?.body).toEqual({ id: 'q1', accept: true })
    await vi.waitFor(() => {
      const playing = calls.filter((c) => c.url === '/api/party/playing').at(-1)?.body as { now: { title: string }; queue: Array<{ title: string; addedBy: string | null }> } | undefined
      expect(playing?.now.title).toBe('SOS')
      expect(playing?.queue[0]).toEqual({ title: 'Dancing Queen', artist: 'Lina Holm', addedBy: 'Sam' })
    })
  })

  it('en låt TV:n inte känner igen (efter omladdning) nekas i stället för att spelas', async () => {
    await openParty()
    await decide({ id: 'q7', by: guest, item: { key: 'src-1:404', title: 'Okänd', artist: 'X' } }, true)
    expect(calls.find((c) => c.url === '/api/party/decide')?.body).toEqual({ id: 'q7', accept: false })
    expect(getPlayerSnapshot().queue.current).toBeNull()
  })

  it('autogodkänn tar förslag direkt', async () => {
    _setClientFactoryForTest(() => fakeClient({ search: vi.fn(async () => ({ albums: [], tracks: [track('1', { title: 'Dancing Queen' })] })) }))
    await openParty()
    setAutoApprove(true)
    _emitHostFrameForTest(frame({ searches: [{ requestId: 's1', by: guest, query: 'abba' }] }))
    await vi.waitFor(() => expect(calls.some((c) => c.url === '/api/party/answer')).toBe(true))
    _emitHostFrameForTest(frame({ pending: [{ id: 'q1', by: guest, item: { key: 'src-1:1', title: 'Dancing Queen', artist: 'Lina Holm' } }] }))
    await vi.waitFor(() => expect(calls.find((c) => c.url === '/api/party/decide')?.body).toEqual({ id: 'q1', accept: true }))
    expect(getPlayerSnapshot().queue.current?.title).toBe('Dancing Queen')
  })

  it('en öppen fest efter omladdning tas upp igen', async () => {
    await resumeParty()
    expect(getPartyState()).toMatchObject({ open: true, code: 'FEST' })
    expect(streams).toHaveLength(1)
  })

  it('slutramen stänger festen på TV:n', async () => {
    await openParty()
    _emitHostFrameForTest(frame({ status: 'ended' }))
    expect(getPartyState().open).toBe(false)
    expect(streams[0].closed).toBe(true)
  })
})
