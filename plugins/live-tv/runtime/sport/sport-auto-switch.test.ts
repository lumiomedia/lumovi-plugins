import { describe, expect, it, vi } from 'vitest'
import { AUTO_SWITCH_LEAD_MS, autoSwitchDue, startSportAutoSwitch } from './sport-auto-switch'
import type { Reminder } from '../reminders'

const now = Date.UTC(2026, 11, 13, 20, 0, 0)
const rem = (id: string, start: number, origin?: 'sport' | 'keyword'): Reminder => ({
  id, channelKey: id, channelName: `Ch ${id}`, channelUrl: `http://x/${id}`, channelLogo: null, channelGroup: 'Sport', channelTvgId: null,
  title: `Match ${id}`, start, stop: start + 2 * 3_600_000, ...(origin ? { origin } : {}),
} as Reminder)

describe('byt till matchen vid avspark', () => {
  it('bara sportens påminnelser, från en minut före avspark till två minuter efter', () => {
    const list = [rem('a', now + 61_000, 'sport'), rem('b', now + 30_000, 'keyword'), rem('c', now + 59_000, 'sport'), rem('d', now - 3 * 60_000, 'sport')]
    expect(autoSwitchDue(list, now, new Set())?.id).toBe('c')
    expect(autoSwitchDue(list, now, new Set(['c']))).toBeNull()
    expect(AUTO_SWITCH_LEAD_MS).toBe(60_000)
  })
  it('byter EN gång, och bara när inställningen är på och en kanal spelas', () => {
    vi.useFakeTimers()
    vi.setSystemTime(now)
    const onSwitch = vi.fn()
    let enabled = false
    let playing = true
    const reminders = [rem('m', now + 90_000, 'sport')]
    const stop = startSportAutoSwitch(onSwitch, { reminders: () => reminders, enabled: () => enabled, playerOpen: () => playing })
    vi.advanceTimersByTime(40_000) // 50 s före: avstängd
    expect(onSwitch).not.toHaveBeenCalled()
    enabled = true
    playing = false
    vi.advanceTimersByTime(5_000) // ingen kanal spelas: inget byte
    expect(onSwitch).not.toHaveBeenCalled()
    playing = true
    vi.advanceTimersByTime(5_000)
    expect(onSwitch).toHaveBeenCalledTimes(1)
    expect(onSwitch.mock.calls[0]![0].id).toBe('m')
    vi.advanceTimersByTime(30_000)
    expect(onSwitch).toHaveBeenCalledTimes(1)
    stop()
    vi.useRealTimers()
  })
})
