import { describe, expect, it } from 'vitest'
import { EMPTY_QUEUE, queueReducer, type QueueState } from '../queue'
import type { Track } from '../../model'

const t = (id: string): Track => ({ id, sourceId: 's1', title: `T${id}`, artist: 'A', album: 'B' })
const T = ['1', '2', '3', '4'].map(t)
const play = (index = 0, extra: Partial<QueueState> = {}) => ({ ...queueReducer(EMPTY_QUEUE, { type: 'playList', tracks: T, index, contextLabel: 'Kvällsljus' }), ...extra })

describe('queueReducer', () => {
  it('playList sets current and upNext', () => {
    const s = play(1)
    expect(s.current?.id).toBe('2')
    expect(s.upNext.map((x) => x.id)).toEqual(['3', '4'])
    expect(s.history.map((x) => x.id)).toEqual(['1'])
    expect(s.contextLabel).toBe('Kvällsljus')
  })

  it('jumpTo plays a waiting song now: it leaves the queue, the rest keep their order', () => {
    const s = queueReducer(play(0), { type: 'jumpTo', index: 1 })
    expect(s.current?.id).toBe('3')
    expect(s.upNext.map((x) => x.id)).toEqual(['2', '4'])
    expect(s.history.map((x) => x.id)).toEqual(['1'])
    expect(queueReducer(play(0), { type: 'jumpTo', index: 9 })).toEqual(play(0))
  })

  it('next takes first of upNext', () => {
    const s = queueReducer(play(0), { type: 'next' })
    expect(s.current?.id).toBe('2')
    expect(s.history.map((x) => x.id)).toEqual(['1'])
  })

  it('playNext jumps the line, enqueue goes last', () => {
    let s = queueReducer(play(0), { type: 'enqueue', track: t('9') })
    s = queueReducer(s, { type: 'playNext', track: t('8') })
    expect(s.upNext.map((x) => x.id)).toEqual(['8', '2', '3', '4', '9'])
  })

  it('ended with repeat one replays', () => {
    const s = queueReducer(play(0, { repeat: 'one' }), { type: 'ended' })
    expect(s.current?.id).toBe('1')
    expect(s.upNext.map((x) => x.id)).toEqual(['2', '3', '4'])
  })

  it('next with repeat one still moves on', () => {
    expect(queueReducer(play(0, { repeat: 'one' }), { type: 'next' }).current?.id).toBe('2')
  })

  it('ended at end with repeat all wraps', () => {
    const s = queueReducer(play(3, { repeat: 'all' }), { type: 'ended' })
    expect(s.current?.id).toBe('1')
    expect(s.upNext.map((x) => x.id)).toEqual(['2', '3', '4'])
    expect(s.history).toEqual([])
  })

  it('ended at end with off stops (current null)', () => {
    const s = queueReducer(play(3), { type: 'ended' })
    expect(s.current).toBeNull()
    expect(s.history.map((x) => x.id)).toEqual(['1', '2', '3', '4'])
  })

  it('prev pops history', () => {
    const s = queueReducer(play(2), { type: 'prev' })
    expect(s.current?.id).toBe('2')
    expect(s.upNext.map((x) => x.id)).toEqual(['3', '4'])
    expect(queueReducer(play(0), { type: 'prev' }).current?.id).toBe('1')
  })

  it('move and remove reorder upNext', () => {
    let s = queueReducer(play(0), { type: 'move', index: 0, delta: 1 })
    expect(s.upNext.map((x) => x.id)).toEqual(['3', '2', '4'])
    s = queueReducer(s, { type: 'move', index: 0, delta: -1 })
    expect(s.upNext.map((x) => x.id)).toEqual(['3', '2', '4'])
    s = queueReducer(s, { type: 'remove', index: 1 })
    expect(s.upNext.map((x) => x.id)).toEqual(['3', '4'])
  })

  it('shuffle keeps current, permutes upNext deterministically with injected rng', () => {
    const s = queueReducer(play(0), { type: 'toggleShuffle' }, () => 0)
    expect(s.shuffle).toBe(true)
    expect(s.current?.id).toBe('1')
    expect(s.upNext.map((x) => x.id).sort()).toEqual(['2', '3', '4'])
    expect(s.upNext.map((x) => x.id)).toEqual(['3', '4', '2'])
  })

  it('cycleRepeat goes off → all → one → off', () => {
    let s = play(0)
    const seen: string[] = []
    for (let i = 0; i < 3; i++) { s = queueReducer(s, { type: 'cycleRepeat' }); seen.push(s.repeat) }
    expect(seen).toEqual(['all', 'one', 'off'])
  })

  it('clear empties everything', () => {
    expect(queueReducer(play(1), { type: 'clear' })).toMatchObject({ current: null, upNext: [], history: [] })
  })

  it('repeat all loops the whole list, even past 200 tracks', () => {
    const tracks = Array.from({ length: 250 }, (_, i) => ({ id: String(i), sourceId: 's', title: `T${i}`, artist: 'A', album: 'B' }))
    let s = queueReducer({ ...EMPTY_QUEUE, repeat: 'all' }, { type: 'playList', tracks, index: 0 })
    for (let i = 0; i < 250; i++) s = queueReducer(s, { type: 'ended' })
    expect(s.current?.id).toBe('0')
    expect(s.upNext).toHaveLength(249)
    expect(s.upNext[248].id).toBe('249')
  })
})

describe('clearUpNext (v2 queue "Clear")', () => {
  it('empties what is waiting but keeps the song that plays and the history', async () => {
    const { queueReducer, EMPTY_QUEUE } = await import('../queue')
    const tr = (id: string) => ({ id, sourceId: 's', title: id, artist: 'a', album: 'b' })
    const s = queueReducer(EMPTY_QUEUE, { type: 'playList', tracks: [tr('1'), tr('2'), tr('3')], index: 1 })
    const out = queueReducer(s, { type: 'clearUpNext' })
    expect(out.current?.id).toBe('2')
    expect(out.upNext).toEqual([])
    expect(out.history.map((t) => t.id)).toEqual(['1'])
  })
})
