import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetForTests } from '@/lib/plugin-sdk'
import type { Reminder } from './reminders'
import type { Recording, RecordingList, ScheduleBody } from './recordings'
import { RecordRequestError } from './recordings'
import { AUTO_RECORD_DELETE_GRACE_MS, __resetAutoRecordForTests, autoRecordHereDefault, getAutoRecordHere, hasAutoRecordings, setAutoRecordHere, reconcileAutoRecordings, reconcileIfNeeded, skipAutoRecording, type AutoRecordDeps } from './auto-record'

const NOW = Date.UTC(2026, 10, 29, 12, 0)
const H = 3_600_000

function reminder(channel: string, start: number, title = 'Match'): Reminder {
  return {
    id: `${channel}@${start}`,
    channelKey: `${channel}::http://tv/${channel}`,
    channelName: channel,
    channelUrl: `http://tv/${channel}`,
    channelLogo: null,
    channelGroup: 'Sport',
    channelTvgId: null,
    title,
    start,
    stop: start + 2 * H,
    createdAt: NOW,
  }
}

function rec(over: Partial<Recording> & Pick<Recording, 'id' | 'channelKey' | 'programmeStart' | 'status'>): Recording {
  return { title: 't', channelName: 'c', playUrl: 'http://x', startAt: 0, stopAt: 1, bytes: 0, createdAt: 0, ...over } as Recording
}

function deps(recordings: Recording[], opts: { scheduleError?: unknown; listError?: unknown; enabled?: boolean } = {}) {
  const scheduled: ScheduleBody[] = []
  const deleted: string[] = []
  const d: AutoRecordDeps = {
    list: vi.fn(async (): Promise<RecordingList> => {
      if (opts.listError) throw opts.listError
      return { recordings, folder: '/rec', freeBytes: null, keepFreeBytes: 0 }
    }),
    schedule: vi.fn(async (body: ScheduleBody) => {
      if (opts.scheduleError) throw opts.scheduleError
      scheduled.push(body)
      return rec({ id: 'new', channelKey: body.channelKey, programmeStart: body.programmeStart ?? null, status: 'scheduled' })
    }),
    remove: vi.fn(async (id: string) => { deleted.push(id) }),
    margins: () => ({ startEarlyMin: 2, endLateMin: 10 }),
    enabled: () => opts.enabled !== false,
  }
  return { d, scheduled, deleted }
}

describe('reconcileAutoRecordings', () => {
  beforeEach(() => { __resetForTests(); __resetAutoRecordForTests() })
  it('schemalägger det som saknas, med källa och marginaler', async () => {
    const r = reminder('SVT1', NOW + 3 * H)
    const { d, scheduled } = deps([])
    await expect(reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: r }], { now: NOW, deps: d })).resolves.toBe('ok')
    expect(scheduled).toHaveLength(1)
    expect(scheduled[0]).toMatchObject({ channelKey: r.channelKey, programmeStart: r.start, startAt: r.start - 2 * 60_000, stopAt: r.stop + 10 * 60_000, origin: { kind: 'watch', id: 'w1' } })
  })

  it('en befintlig inspelning (manuell eller klar) på samma program ger inget nytt anrop', async () => {
    const r = reminder('SVT1', NOW + 3 * H)
    const { d, scheduled } = deps([rec({ id: 'm', channelKey: r.channelKey, programmeStart: r.start, status: 'scheduled' })])
    await reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: r }], { now: NOW, deps: d })
    expect(scheduled).toHaveLength(0)
  })

  it('två önskemål på samma program blir ett anrop', async () => {
    const r = reminder('SVT1', NOW + 3 * H)
    const { d, scheduled } = deps([])
    await reconcileAutoRecordings('sport', [{ originId: 'a', reminder: r }, { originId: 'b', reminder: r }], { now: NOW, deps: d })
    expect(scheduled).toHaveLength(1)
  })

  it('tar bort planerade bara när källan inte längre spelar in — inget annat', async () => {
    const kept = reminder('SVT1', NOW + 3 * H)
    const far = NOW + 5 * H
    const { d, deleted } = deps([
      rec({ id: 'still-wanted', channelKey: kept.channelKey, programmeStart: kept.start, startAt: kept.start, status: 'scheduled', origin: { kind: 'watch', id: 'w1' } }),
      rec({ id: 'dropped-from-guide', channelKey: 'x', programmeStart: far, startAt: far, status: 'scheduled', origin: { kind: 'watch', id: 'w1' } }),
      rec({ id: 'source-gone', channelKey: 'g', programmeStart: far, startAt: far, status: 'scheduled', origin: { kind: 'watch', id: 'w9' } }),
      rec({ id: 'too-close', channelKey: 'c', programmeStart: NOW + 60_000, startAt: NOW + AUTO_RECORD_DELETE_GRACE_MS - 1, status: 'scheduled', origin: { kind: 'watch', id: 'w9' } }),
      rec({ id: 'running', channelKey: 'y', programmeStart: NOW, status: 'recording', origin: { kind: 'watch', id: 'w9' } }),
      rec({ id: 'done', channelKey: 'z', programmeStart: NOW - 5 * H, status: 'done', origin: { kind: 'watch', id: 'w9' } }),
      rec({ id: 'manual', channelKey: 'm', programmeStart: far, startAt: far, status: 'scheduled' }),
      rec({ id: 'sport', channelKey: 's', programmeStart: far, startAt: far, status: 'scheduled', origin: { kind: 'sport', id: 's1' } }),
    ])
    await reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: kept }], { now: NOW, deps: d, activeOriginIds: ['w1'] })
    expect(deleted).toEqual(['source-gone'])
  })

  it('ett tomt tablåsvar tar inte bort något så länge bevakningen spelar in', async () => {
    const far = NOW + 5 * H
    const { d, deleted } = deps([rec({ id: 'a', channelKey: 'x', programmeStart: far, startAt: far, status: 'scheduled', origin: { kind: 'watch', id: 'w1' } })])
    await reconcileAutoRecordings('watch', [], { now: NOW, deps: d, activeOriginIds: ['w1'] })
    expect(deleted).toEqual([])
  })

  it('ett program den andra typen vill ha tas inte bort', async () => {
    const r = reminder('TV4', NOW + 5 * H)
    const sport = deps([])
    await reconcileAutoRecordings('sport', [{ originId: 'football:team:aik', reminder: r }], { now: NOW, deps: sport.d })
    const w = deps([rec({ id: 'shared', channelKey: r.channelKey, programmeStart: r.start, startAt: r.start, status: 'scheduled', origin: { kind: 'watch', id: 'w1' } })])
    await reconcileAutoRecordings('watch', [], { now: NOW, deps: w.d, activeOriginIds: [] })
    expect(w.deleted).toEqual([])
  })

  it('ett program användaren tagit bort schemaläggs inte igen', async () => {
    const r = reminder('SVT1', NOW + 3 * H)
    skipAutoRecording({ origin: { kind: 'watch', id: 'w1' }, channelKey: r.channelKey, programmeStart: r.start, stopAt: r.stop }, NOW)
    const { d, scheduled } = deps([])
    await reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: r }], { now: NOW, deps: d })
    expect(scheduled).toHaveLength(0)
  })

  it('inspelning avstängd på enheten → unavailable, värden frågas inte', async () => {
    const { d } = deps([], { enabled: false })
    await expect(reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: reminder('SVT1', NOW + 3 * H) }], { now: NOW, deps: d })).resolves.toBe('unavailable')
    expect(d.list).not.toHaveBeenCalled()
  })

  it('402 (Plus saknas) → locked, och ingenting tas bort', async () => {
    const r = reminder('SVT1', NOW + 3 * H)
    const { d, deleted } = deps(
      [rec({ id: 'gone', channelKey: 'x', programmeStart: NOW + 5 * H, status: 'scheduled', origin: { kind: 'watch', id: 'w1' } })],
      { scheduleError: new RecordRequestError('supporter_required', 402, null) },
    )
    await expect(reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: r }], { now: NOW, deps: d })).resolves.toBe('locked')
    expect(deleted).toEqual([])
  })

  it('ingen lagring hos värden (503) eller nätfel → unavailable', async () => {
    const r = reminder('SVT1', NOW + 3 * H)
    const a = deps([], { listError: new RecordRequestError('No storage location', 503, null) })
    await expect(reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: r }], { now: NOW, deps: a.d })).resolves.toBe('unavailable')
    const b = deps([], { listError: new TypeError('Failed to fetch') })
    await expect(reconcileAutoRecordings('watch', [], { now: NOW, deps: b.d })).resolves.toBe('unavailable')
  })

  it('redan passerade program schemaläggs inte', async () => {
    const past = reminder('SVT1', NOW - 3 * H)
    const { d, scheduled } = deps([])
    await reconcileAutoRecordings('watch', [{ originId: 'w1', reminder: past }], { now: NOW, deps: d })
    expect(scheduled).toHaveLength(0)
  })
})

describe('reconcileIfNeeded', () => {
  beforeEach(() => __resetForTests())
  it('inget önskat och inget inspelat här: värden frågas inte', async () => {
    const run = vi.fn(async () => 'ok' as const)
    await expect(reconcileIfNeeded('watch', [], { reconcile: run })).resolves.toBe('ok')
    expect(run).not.toHaveBeenCalled()
  })
  it('markeringen sätts efter önskemål och tas bort efter en lyckad städning', async () => {
    const run = vi.fn(async () => 'ok' as const)
    await reconcileIfNeeded('sport', [{ originId: 'a', reminder: reminder('SVT1', NOW + 3 * H) }], { reconcile: run, now: NOW })
    expect(hasAutoRecordings('sport')).toBe(true)
    expect(hasAutoRecordings('watch')).toBe(false)
    await reconcileIfNeeded('sport', [], { reconcile: run, now: NOW })
    expect(run).toHaveBeenCalledTimes(2)
    expect(hasAutoRecordings('sport')).toBe(false)
  })
  it('misslyckad städning (unavailable/locked) behåller markeringen', async () => {
    await reconcileIfNeeded('sport', [{ originId: 'a', reminder: reminder('SVT1', NOW + 3 * H) }], { reconcile: async () => 'ok', now: NOW })
    await reconcileIfNeeded('sport', [], { reconcile: async () => 'unavailable', now: NOW })
    expect(hasAutoRecordings('sport')).toBe(true)
  })
})

describe('Spela in automatiskt på den här enheten', () => {
  beforeEach(() => __resetForTests())
  it('standard: dator och Android TV på, telefon och webb av', () => {
    expect(autoRecordHereDefault({ desktop: true, android: false, androidTv: false })).toBe(true)
    expect(autoRecordHereDefault({ desktop: false, android: true, androidTv: true })).toBe(true)
    expect(autoRecordHereDefault({ desktop: false, android: true, androidTv: false })).toBe(false)
    expect(autoRecordHereDefault({ desktop: false, android: false, androidTv: false })).toBe(false)
  })
  it('eget val sparas och vinner över standarden', () => {
    setAutoRecordHere(true)
    expect(getAutoRecordHere()).toBe(true)
    setAutoRecordHere(false)
    expect(getAutoRecordHere()).toBe(false)
  })
})

