import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  LIVE_SLEEP_MODES, armLiveSleep, getLiveSleep, liveSleepDue, liveSleepRemainingMin, nextLiveSleepMode, onLiveSleepChanged, setLiveSleep,
} from './live-sleep-timer'

const MIN = 60_000

beforeEach(() => setLiveSleep(null))

describe('sömntimern i Live TV (2026-12-13)', () => {
  it('lägena i tur och ordning; programslutet hoppas över utan tablå', () => {
    expect(LIVE_SLEEP_MODES).toEqual(['off', 15, 30, 60, 90, 120, 'programme'])
    expect(nextLiveSleepMode('off', true)).toBe(15)
    expect(nextLiveSleepMode(120, true)).toBe('programme')
    expect(nextLiveSleepMode(120, false)).toBe('off')
    expect(nextLiveSleepMode('programme', true)).toBe('off')
  })

  it('minutläge: förfaller på väggklockan', () => {
    const s = armLiveSleep(30, 1000, null)!
    expect(s.dueAt).toBe(1000 + 30 * MIN)
    expect(liveSleepDue(s, 1000 + 29 * MIN)).toBe(false)
    expect(liveSleepDue(s, 1000 + 30 * MIN)).toBe(true)
    expect(liveSleepRemainingMin(s, 1000 + 10 * MIN)).toBe(20)
  })

  it('programslutet: tiden låses när timern sätts — ett kanalbyte flyttar den inte', () => {
    const s = armLiveSleep('programme', 1000, 1000 + 42 * MIN)!
    expect(s.dueAt).toBe(1000 + 42 * MIN)
    expect(liveSleepRemainingMin(s, 1000 + 0.5 * MIN)).toBe(42)
  })

  it('av, eller programslut utan tablå, ger ingen timer', () => {
    expect(armLiveSleep('off', 1000, null)).toBeNull()
    expect(armLiveSleep('programme', 1000, null)).toBeNull()
    expect(armLiveSleep('programme', 1000, 500)).toBeNull()
  })

  it('tillståndet delas mellan spelare och meddelar ändringar', () => {
    const listener = vi.fn()
    const off = onLiveSleepChanged(listener)
    setLiveSleep(armLiveSleep(15, 0, null))
    expect(getLiveSleep()?.mode).toBe(15)
    expect(listener).toHaveBeenCalledTimes(1)
    off()
    setLiveSleep(null)
    expect(listener).toHaveBeenCalledTimes(1)
  })
})
