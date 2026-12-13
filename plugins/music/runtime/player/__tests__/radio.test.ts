import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import type { Track } from '../../model'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../engine'
import { queueReducer, EMPTY_QUEUE } from '../queue'
import { mountRadioRefill, startRadio, RADIO_REFILL_AT } from '../radio'
import { fakeClient, track } from '../../ui/__tests__/fake-client'
import { useFakeAudio } from '../../ui/__tests__/player-fixture'

const ids = (list: Track[]) => list.map((t) => t.id)
const flush = () => new Promise((r) => setTimeout(r, 0))

describe('the queue knows when it is a radio', () => {
  const radio = queueReducer(EMPTY_QUEUE, { type: 'playList', tracks: [track('1'), track('2')], index: 0, radio: true })
  it('a radio list marks the queue; an ordinary list and clearing it take the mark off', () => {
    expect(radio.radio).toBe(true)
    expect(queueReducer(radio, { type: 'playList', tracks: [track('9')], index: 0 }).radio).toBeFalsy()
    expect(queueReducer(radio, { type: 'clear' }).radio).toBeFalsy()
  })
  it('more radio songs go last, without songs that are already playing, queued or played', () => {
    const played = queueReducer(radio, { type: 'next' })
    const more = queueReducer(played, { type: 'appendRadio', tracks: [track('1'), track('2'), track('3'), track('3'), track('4')] })
    expect(ids(more.upNext)).toEqual(['3', '4'])
  })
  it('the same id on another source is another song', () => {
    const more = queueReducer(radio, { type: 'appendRadio', tracks: [track('1', { sourceId: 'src-2' })] })
    expect(more.upNext.map((t) => `${t.sourceId}:${t.id}`)).toEqual(['src-1:2', 'src-2:1'])
  })
  it('nothing is appended to a queue that is not a radio', () => {
    const plain = queueReducer(EMPTY_QUEUE, { type: 'playList', tracks: [track('1')], index: 0 })
    expect(queueReducer(plain, { type: 'appendRadio', tracks: [track('5')] }).upNext).toEqual([])
  })
})

describe('a source that is removed takes its songs out of the queue', () => {
  const a = (id: string) => track(id)
  const b = (id: string) => track(id, { sourceId: 'src-2' })
  it('its songs leave what is waiting and what has been played', () => {
    const q = queueReducer({ ...EMPTY_QUEUE, current: a('1'), upNext: [b('2'), a('3')], history: [b('0')] }, { type: 'dropSources', keep: ['src-1'] })
    expect(q.current?.id).toBe('1')
    expect(ids(q.upNext)).toEqual(['3'])
    expect(q.history).toEqual([])
  })
  it('the song that is playing gives way to the next one that still has a source', () => {
    const q = queueReducer({ ...EMPTY_QUEUE, current: b('1'), upNext: [b('2'), a('3'), a('4')], history: [] }, { type: 'dropSources', keep: ['src-1'] })
    expect(q.current?.id).toBe('3')
    expect(ids(q.upNext)).toEqual(['4'])
  })
  it('nothing left: the queue is empty, so the mini player goes away', () => {
    const q = queueReducer({ ...EMPTY_QUEUE, current: b('1'), upNext: [b('2')], history: [b('0')], contextLabel: 'X', radio: true }, { type: 'dropSources', keep: [] })
    expect(q.current).toBeNull()
    expect(q.upNext).toEqual([])
    expect(q.radio).toBeFalsy()
    expect(q.contextLabel).toBeUndefined()
  })
  it('a queue without songs from removed sources is left exactly as it is', () => {
    const before = { ...EMPTY_QUEUE, current: a('1'), upNext: [a('2')], history: [a('0')] }
    expect(queueReducer(before, { type: 'dropSources', keep: ['src-1', 'src-9'] })).toBe(before)
  })
})

describe('radio', () => {
  let stop: () => void = () => {}
  beforeEach(() => {
    __resetScopedStorage()
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    useFakeAudio()
  })
  afterEach(() => { stop(); stop = () => {}; _setClientFactoryForTest(null); _resetPlayerForTest(); vi.restoreAllMocks() })

  it('starts with the seed song, followed by songs like it', async () => {
    const similar = vi.fn(async () => [track('2'), track('1'), track('3')])
    _setClientFactoryForTest(() => fakeClient({ similar }))
    expect(await startRadio(track('1'), 'Radio: Song 1')).toBe(true)
    const q = getPlayerSnapshot().queue
    expect(q.current?.id).toBe('1')
    expect(ids(q.upNext)).toEqual(['2', '3'])
    expect(q.radio).toBe(true)
    expect(q.contextLabel).toBe('Radio: Song 1')
    expect(similar).toHaveBeenCalledWith('1', expect.any(Number))
  })

  it("falls back to the artist's top songs, then to random songs", async () => {
    const top = vi.fn(async () => [track('7')])
    _setClientFactoryForTest(() => fakeClient({ similar: async () => [], topSongs: top }))
    await startRadio(track('1'), 'Radio')
    expect(ids(getPlayerSnapshot().queue.upNext)).toEqual(['7'])
    expect(top).toHaveBeenCalledWith('Lina Holm', expect.any(Number))
    _resetPlayerForTest()
    _setClientFactoryForTest(() => fakeClient({ similar: async () => [], topSongs: async () => [], randomSongs: async () => [track('8')] }))
    await startRadio(track('1'), 'Radio')
    expect(ids(getPlayerSnapshot().queue.upNext)).toEqual(['8'])
  })

  it('a server with nothing to offer: the song is not started as a one-song radio', async () => {
    _setClientFactoryForTest(() => fakeClient())
    expect(await startRadio(track('1'), 'Radio')).toBe(false)
    expect(getPlayerSnapshot().queue.current).toBeNull()
  })

  it(`the queue is topped up when ${RADIO_REFILL_AT} or fewer songs remain, from the last song in it`, async () => {
    const similar = vi.fn(async (id: string) => (id === '1' ? [track('2'), track('3'), track('4'), track('5')] : [track('6'), track('7')]))
    _setClientFactoryForTest(() => fakeClient({ similar }))
    stop = mountRadioRefill()
    await startRadio(track('1'), 'Radio')
    await flush()
    // Four songs wait: nothing fetched yet.
    expect(similar).toHaveBeenCalledTimes(1)
    musicPlayer.next()
    await flush(); await flush()
    expect(similar).toHaveBeenLastCalledWith('5', expect.any(Number))
    expect(ids(getPlayerSnapshot().queue.upNext)).toEqual(['3', '4', '5', '6', '7'])
  })

  it('a top-up that brings nothing new is not asked for again and again', async () => {
    const similar = vi.fn(async () => [track('2')])
    _setClientFactoryForTest(() => fakeClient({ similar }))
    stop = mountRadioRefill()
    await startRadio(track('1'), 'Radio')
    await flush(); await flush(); await flush()
    // One call to start, one top-up that only returned what is already queued.
    expect(similar).toHaveBeenCalledTimes(2)
  })

  it('removing the source of what is playing stops it and clears the mini player', async () => {
    const { removeSource } = await import('../../sources/source-store')
    _setClientFactoryForTest(() => fakeClient())
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
    removeSource('src-1')
    await flush()
    expect(getPlayerSnapshot().queue.current).toBeNull()
    expect(getPlayerSnapshot().playing).toBe(false)
  })

  it('an ordinary album is never topped up', async () => {
    const similar = vi.fn(async () => [track('9')])
    _setClientFactoryForTest(() => fakeClient({ similar }))
    stop = mountRadioRefill()
    musicPlayer.play([track('1'), track('2')], 0)
    await flush(); await flush()
    expect(similar).not.toHaveBeenCalled()
  })
})
