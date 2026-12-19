import { afterEach, describe, expect, it } from 'vitest'
import { _resetSourceHealthForTest, _setSourceClockForTest, _setSourceDeadlineForTest, isSourceDown, onSourceHealth, onSourceRecovered, settleSources, sourceDeadlineMs, withSourceDeadline } from '../deadline'
import type { MusicSource } from '../../model'

const never = (): Promise<never> => new Promise(() => {})
const src = (id: string): MusicSource => ({ id, kind: 'subsonic', label: id.toUpperCase(), url: `http://${id}`, user: 'u' })
const wait = (ms: number) => new Promise((r) => setTimeout(r, ms))

afterEach(() => { _setSourceDeadlineForTest(null); _resetSourceHealthForTest() })

describe('source health', () => {
  it('a source that timed out is skipped at once the next time, and comes back when it answers', async () => {
    _setSourceDeadlineForTest(20)
    await expect(withSourceDeadline(never(), 'a')).rejects.toThrow()
    expect(isSourceDown('a')).toBe(true)
    const t0 = Date.now()
    await expect(withSourceDeadline(never(), 'a')).rejects.toThrow()
    expect(Date.now() - t0).toBeLessThan(15)
    // Frågan går ändå iväg i bakgrunden: ett svar gör källan frisk igen.
    await expect(withSourceDeadline(Promise.resolve(1), 'a')).rejects.toThrow()
    await wait(0)
    expect(isSourceDown('a')).toBe(false)
    expect(await withSourceDeadline(Promise.resolve(2), 'a')).toBe(2)
  })

  it('tells listeners when a source that was down answers again, so views showing the error reload (Jerry 2026-12-19)', async () => {
    _setSourceDeadlineForTest(20)
    const heard: number[] = []
    const off = onSourceRecovered(() => heard.push(1))
    let answer!: (v: number) => void
    await expect(withSourceDeadline(new Promise<number>((r) => { answer = r }), 'a')).rejects.toThrow()
    expect(heard).toHaveLength(0)
    answer(1)
    await wait(0)
    expect(heard).toHaveLength(1)
    // Redan frisk: inget nytt besked.
    expect(await withSourceDeadline(Promise.resolve(2), 'a')).toBe(2)
    expect(heard).toHaveLength(1)
    off()
  })

  it('the first minute after start a source gets 15 s instead of 5 s (the app is busy starting, Jerry 2026-12-19)', () => {
    _setSourceClockForTest(0)
    expect(sourceDeadlineMs(10_000)).toBe(15_000)
    expect(sourceDeadlineMs(59_000)).toBe(15_000)
    expect(sourceDeadlineMs(61_000)).toBe(5000)
    _setSourceClockForTest(null)
  })

  it('without a source id nothing is remembered', async () => {
    _setSourceDeadlineForTest(20)
    await expect(withSourceDeadline(never())).rejects.toThrow()
    expect(isSourceDown('a')).toBe(false)
  })
})

describe('settleSources', () => {
  it('does not wait the whole deadline for a silent source once another has answered', async () => {
    _setSourceDeadlineForTest(400, 30)
    const t0 = Date.now()
    const out = await settleSources([src('a'), src('b')], (s) => (s.id === 'a' ? Promise.resolve([1]) : never()))
    expect(Date.now() - t0).toBeLessThan(200)
    expect(out[0]).toEqual({ ok: true, value: [1] })
    expect(out[1]!.ok).toBe(false)
    // Bara sen den här gången, inte nere: nästa fråga till b får sin fulla chans
    // (Jerry 2026-12-17: "sök funkade en gång, men inte sen").
    expect(isSourceDown('b')).toBe(false)
  })

  it('a source that misses the short grace still gets its whole time on the next question', async () => {
    _setSourceDeadlineForTest(400, 20)
    await settleSources([src('a'), src('b')], (s) => (s.id === 'a' ? Promise.resolve(1) : wait(60).then(() => 2)))
    const out = await settleSources([src('b')], () => wait(60).then(() => 3))
    expect(out).toEqual([{ ok: true, value: 3 }])
  })

  it('a slow source that answers within the grace is kept', async () => {
    _setSourceDeadlineForTest(400, 80)
    const out = await settleSources([src('a'), src('b')], (s) => (s.id === 'a' ? Promise.resolve('x') : wait(20).then(() => 'y')))
    expect(out).toEqual([{ ok: true, value: 'x' }, { ok: true, value: 'y' }])
  })

  it('a source without the method is unsupported, and a throwing one is a failure', async () => {
    const out = await settleSources([src('a'), src('b')], (s) => { if (s.id === 'a') return undefined; throw new Error('x') })
    expect(out[0]).toEqual({ ok: false, unsupported: true })
    expect(out[1]).toMatchObject({ ok: false, unsupported: false })
  })

  it('a patient question (a whole list, like all artists) keeps waiting for slow sources after the first answer', async () => {
    _setSourceDeadlineForTest(400, 30)
    // Utan tålamod klipps b efter 30 ms; ett tålmodigt anrop bär sin egen frist.
    const out = await settleSources([src('a'), src('b')], (s) => (s.id === 'a' ? Promise.resolve('x') : wait(90).then(() => 'y')), { deadlineMs: 400, graceMs: 300 })
    expect(out).toEqual([{ ok: true, value: 'x' }, { ok: true, value: 'y' }])
    expect(isSourceDown('b')).toBe(false)
  })
})

describe('source health listeners', () => {
  it('tells listeners both when a source goes down and when it answers again (cards switch to a copy on another server)', async () => {
    _setSourceDeadlineForTest(20)
    let heard = 0
    const off = onSourceHealth(() => { heard += 1 })
    let answer!: (v: number) => void
    const late = new Promise<number>((r) => { answer = r })
    await expect(withSourceDeadline(late, 'a')).rejects.toThrow()
    expect(heard).toBe(1)
    answer(1)
    await wait(0)
    expect(heard).toBe(2)
    off()
  })
})
