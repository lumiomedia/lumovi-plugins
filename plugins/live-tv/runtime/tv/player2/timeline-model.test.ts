import { describe, expect, it } from 'vitest'
import { formatLag, getTimeline, nextBufferAnchor, seekBy, seekTo, timelineInput, type TimelineInput } from './timeline-model'

const base: TimelineInput = { now: 1000, lag: 0, bufferStart: 400, program: { start: 0, end: 2000 }, scrubbing: false, liveToleranceS: 2 }

describe('tidslinjens modell', () => {
  it('live mitt i ett program: programskala, röd, position = live', () => {
    const tl = getTimeline(base)
    expect(tl).toMatchObject({ scale: 'program', isLive: true, seekable: true, positionPct: 50, livePct: 50, uncachedEnd: 20 })
  })
  it('15 s efter med kort cache zoomar till cachen', () => {
    const tl = getTimeline({ ...base, lag: 15, bufferStart: 900, program: { start: 0, end: 7200 } })
    expect(tl).toMatchObject({ scale: 'buffer', from: 900, to: 1000, positionPct: 85, isLive: false })
  })
  it('lång cache efter live stannar i programskalan', () => {
    expect(getTimeline({ ...base, lag: 60, bufferStart: 100 }).scale).toBe('program')
  })
  it('spolning zoomar alltid', () => {
    expect(getTimeline({ ...base, scrubbing: true }).scale).toBe('buffer')
  })
  it('utan tablå: cacheskala', () => {
    expect(getTimeline({ ...base, program: null }).scale).toBe('buffer')
  })
  it('Android inom toleransen är live', () => {
    expect(getTimeline({ ...base, lag: 5, liveToleranceS: 8 }).isLive).toBe(true)
    expect(getTimeline({ ...base, lag: 9, liveToleranceS: 8 }).isLive).toBe(false)
  })
  it('ingen cache: ej sökbar, live, programskala', () => {
    const tl = getTimeline({ ...base, now: 500, bufferStart: null })
    expect(tl).toMatchObject({ seekable: false, isLive: true, scale: 'program', livePct: 25 })
    const none = getTimeline({ ...base, now: 500, bufferStart: null, program: null })
    expect(none).toMatchObject({ seekable: false, scale: 'none', livePct: 100, positionPct: 100, uncachedEnd: 0 })
  })
  it('seekBy: bakåt 30, framåt snäpper till live, ingen cache ger null', () => {
    expect(seekBy({ now: 1000, lag: 0, bufferStart: 400 }, -30)).toBe(30)
    expect(seekBy({ now: 1000, lag: 35, bufferStart: 400 }, 30)).toBe(0)
    expect(seekBy({ now: 1000, lag: 700, bufferStart: 400 }, -30)).toBe(600)
    expect(seekBy({ now: 1000, lag: 0, bufferStart: null }, -30)).toBeNull()
  })
  it('seekTo klämmer till cachen och snäpper', () => {
    expect(seekTo({ now: 1000, bufferStart: 400 }, { from: 0, to: 2000 }, 10)).toBe(600)
    expect(seekTo({ now: 1000, bufferStart: 400 }, { from: 0, to: 2000 }, 49.8)).toBe(0)
    expect(seekTo({ now: 1000, bufferStart: null }, { from: 0, to: 2000 }, 10)).toBeNull()
  })
  it('formatLag', () => {
    expect(formatLag(15)).toBe('−0:15')
    expect(formatLag(1092)).toBe('−18:12')
    expect(formatLag(4365)).toBe('−1:12:45')
  })
  it('ankaret hoppar inte på 15 s-rapporter men följer ett fullt tak', () => {
    expect(nextBufferAnchor({ start: 100 }, { now: 1000, length: 890 })).toEqual({ start: 100 })
    expect(nextBufferAnchor({ start: 100 }, { now: 1000, length: 870 })).toEqual({ start: 130 })
    expect(nextBufferAnchor({ start: 100 }, { now: 1000, length: 950 })).toEqual({ start: 50 })
    expect(nextBufferAnchor(null, { now: 1000, length: 300 })).toEqual({ start: 700 })
  })
  it('timelineInput räknar lag och tolerans ur motorn', () => {
    const i = timelineInput({ nowMs: 1_000_000, timeshift: { range: { start: 0, end: 600 }, timePos: 570, slackS: 8 }, anchor: { start: 400 }, programme: { start: 0, stop: 2_000_000 }, scrubbing: false })
    expect(i).toEqual({ now: 1000, lag: 30, bufferStart: 400, program: { start: 0, end: 2000 }, scrubbing: false, liveToleranceS: 8 })
    const none = timelineInput({ nowMs: 1_000_000, timeshift: undefined, anchor: { start: 400 }, programme: null, scrubbing: false })
    expect(none).toMatchObject({ bufferStart: null, lag: 0, program: null, liveToleranceS: 3 })
  })
})
