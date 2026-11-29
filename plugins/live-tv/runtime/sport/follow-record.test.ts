import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetForTests } from '@/lib/plugin-sdk'
import { getFollows, toggleFollow } from './sport-store'
import { toggleFollowRecord } from './follow-record'
import * as supporter from '../supporter'
import * as plusLock from '../tv/plus-lock'

beforeEach(() => __resetForTests())
afterEach(() => vi.restoreAllMocks())

const hammarby = { sport: 'football' as const, kind: 'team' as const, key: 'hammarby', name: 'Hammarby' }
const ctx = () => ({ tt: (k: string, v?: Record<string, string | number>) => `${k}:${v?.name ?? ''}`, locale: 'en', nav: { toast: vi.fn() } }) as never

describe('toggleFollowRecord', () => {
  it('slår på och av, med ett besked', () => {
    toggleFollow(hammarby)
    const c = ctx() as { nav: { toast: ReturnType<typeof vi.fn> } }
    toggleFollowRecord(c as never, getFollows()[0])
    expect(getFollows()[0].record).toBe(true)
    expect(c.nav.toast).toHaveBeenLastCalledWith('sportRecordOn:Hammarby')
    toggleFollowRecord(c as never, getFollows()[0])
    expect(getFollows()[0].record).toBeUndefined()
    expect(c.nav.toast).toHaveBeenLastCalledWith('sportRecordOff:Hammarby')
  })
  it('utan Plus visas låset och ingenting sparas', () => {
    vi.spyOn(supporter, 'isFeatureLocked').mockReturnValue(true)
    const shown = vi.spyOn(plusLock, 'showPlusLocked').mockImplementation(() => {})
    toggleFollow(hammarby)
    toggleFollowRecord(ctx(), getFollows()[0])
    expect(shown).toHaveBeenCalledWith('en', 'liveTvRecording')
    expect(getFollows()[0].record).toBeUndefined()
  })
  it('utan Plus går det ändå att stänga AV inspelningen', () => {
    toggleFollow(hammarby)
    toggleFollowRecord(ctx(), getFollows()[0])
    expect(getFollows()[0].record).toBe(true)
    vi.spyOn(supporter, 'isFeatureLocked').mockReturnValue(true)
    const shown = vi.spyOn(plusLock, 'showPlusLocked').mockImplementation(() => {})
    toggleFollowRecord(ctx(), getFollows()[0])
    expect(getFollows()[0].record).toBeUndefined()
    expect(shown).not.toHaveBeenCalled()
  })
})
