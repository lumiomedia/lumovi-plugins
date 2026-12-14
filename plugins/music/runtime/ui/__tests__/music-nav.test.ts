import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { _resetMusicNavForTest, getMusicNav, isMusicSection, onMusicQueueRequest, requestMusicQueue, setMusicFrom, setMusicSection, useMusicNav } from '../music-nav'

afterEach(() => _resetMusicNavForTest())

describe('music navigation store', () => {
  it('starts on home with no origin', () => {
    expect(getMusicNav()).toEqual({ section: 'home', from: null, seq: 0 })
  })

  it('changing section bumps seq, and so does picking the same section again', () => {
    setMusicSection('albums')
    expect(getMusicNav().section).toBe('albums')
    expect(getMusicNav().seq).toBe(1)
    setMusicSection('albums')
    expect(getMusicNav().seq).toBe(2)
  })

  it('remembers where the page was opened from', () => {
    setMusicFrom('live-tv-browse')
    expect(getMusicNav().from).toBe('live-tv-browse')
    setMusicFrom(null)
    expect(getMusicNav().from).toBeNull()
  })

  it('the hook re-renders on change', () => {
    const { result } = renderHook(() => useMusicNav())
    act(() => setMusicSection('stats'))
    expect(result.current.section).toBe('stats')
  })

  it('queue requests reach listeners until they unsubscribe', () => {
    const cb = vi.fn()
    const off = onMusicQueueRequest(cb)
    requestMusicQueue()
    off()
    requestMusicQueue()
    expect(cb).toHaveBeenCalledTimes(1)
  })

  it('knows which strings are sections', () => {
    expect(isMusicSection('songs')).toBe(true)
    expect(isMusicSection('queue')).toBe(false)
    expect(isMusicSection(undefined)).toBe(false)
  })
})
