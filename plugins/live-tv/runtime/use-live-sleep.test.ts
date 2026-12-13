import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook } from '@testing-library/react'
import { getLiveSleep, setLiveSleep } from './live-sleep-timer'
import { useLiveSleep } from './use-live-sleep'

const MIN = 60_000

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(0); setLiveSleep(null) })
afterEach(() => { cleanup(); vi.useRealTimers(); setLiveSleep(null) })

describe('useLiveSleep (2026-12-13)', () => {
  it('stegar läget och visar minuter kvar', () => {
    const onDue = vi.fn()
    const { result } = renderHook(() => useLiveSleep({ programmeStop: null, onDue }))
    expect(result.current.mode).toBe('off')
    expect(result.current.remainingMin).toBeNull()
    act(() => result.current.onCycle())
    expect(result.current.mode).toBe(15)
    expect(result.current.remainingMin).toBe(15)
    act(() => { vi.advanceTimersByTime(5 * MIN) })
    expect(result.current.remainingMin).toBe(10)
  })

  it('stänger spelaren när tiden gått ut, och slår av sig', () => {
    const onDue = vi.fn()
    const { result } = renderHook(() => useLiveSleep({ programmeStop: null, onDue }))
    act(() => result.current.onCycle())
    act(() => { vi.advanceTimersByTime(15 * MIN - 1000) })
    expect(onDue).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onDue).toHaveBeenCalledTimes(1)
    expect(getLiveSleep()).toBeNull()
    expect(result.current.mode).toBe('off')
  })

  it('programslutet erbjuds när tablån vet när programmet slutar', () => {
    const onDue = vi.fn()
    const { result } = renderHook(() => useLiveSleep({ programmeStop: 42 * MIN, onDue }))
    for (let i = 0; i < 6; i++) act(() => result.current.onCycle())
    expect(result.current.mode).toBe('programme')
    expect(result.current.remainingMin).toBe(42)
    act(() => { vi.advanceTimersByTime(42 * MIN) })
    expect(onDue).toHaveBeenCalledTimes(1)
  })

  it('timern överlever att spelaren monteras om (kanalbyte)', () => {
    const first = renderHook(() => useLiveSleep({ programmeStop: null, onDue: vi.fn() }))
    act(() => first.result.current.onCycle())
    first.unmount()
    const onDue = vi.fn()
    const second = renderHook(() => useLiveSleep({ programmeStop: null, onDue }))
    expect(second.result.current.mode).toBe(15)
    act(() => { vi.advanceTimersByTime(15 * MIN) })
    expect(onDue).toHaveBeenCalledTimes(1)
  })

  it('en timer som gick ut medan ingen spelare var öppen stänger inte nästa kanal (granskning)', () => {
    vi.setSystemTime(60 * MIN)
    setLiveSleep({ mode: 30, dueAt: 30 * MIN })
    const onDue = vi.fn()
    const { result } = renderHook(() => useLiveSleep({ programmeStop: null, onDue }))
    act(() => { vi.advanceTimersByTime(1000) })
    expect(onDue).not.toHaveBeenCalled()
    expect(result.current.mode).toBe('off')
    expect(getLiveSleep()).toBeNull()
  })
})
