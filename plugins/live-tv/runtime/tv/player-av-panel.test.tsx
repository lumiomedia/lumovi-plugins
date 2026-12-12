import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PlayerAvPanel } from './player-av-panel'
import type { LiveAv } from '../use-live-av'

function av(over: Partial<LiveAv> = {}): LiveAv {
  return {
    available: true,
    audio: [
      { id: 1, lang: 'eng', title: null, channels: 2, codec: 'aac', selected: true },
      { id: 2, lang: 'swe', title: null, channels: 6, codec: 'ac3', selected: false },
    ],
    subs: [{ id: 9, lang: 'swe', title: null, channels: null, codec: null, selected: false }],
    selectedAudio: 1,
    selectedSub: null,
    delayMs: 0,
    hasChannelChoice: false,
    chooseAudio: vi.fn(),
    chooseSub: vi.fn(),
    setDelay: vi.fn(),
    applyToAll: vi.fn(),
    ...over,
  }
}

const ps = (n: number) => n

afterEach(cleanup)

describe('PlayerAvPanel', () => {
  it('lists audio and subtitle tracks and marks the playing ones', () => {
    render(<PlayerAvPanel av={av()} onClose={() => {}} ps={ps} locale="en" />)
    expect(screen.getByRole('button', { name: /English/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen.getByRole('button', { name: /Swedish · 5\.1/ }).getAttribute('aria-pressed')).toBe('false')
    expect(screen.getByRole('button', { name: 'Off' }).getAttribute('aria-pressed')).toBe('true')
  })

  it('choosing a track calls the hook with its id', () => {
    const value = av()
    render(<PlayerAvPanel av={value} onClose={() => {}} ps={ps} locale="en" />)
    fireEvent.click(screen.getByRole('button', { name: /Swedish · 5\.1/ }))
    expect(value.chooseAudio).toHaveBeenCalledWith(2)
    fireEvent.click(screen.getAllByRole('button', { name: /Swedish/ }).at(-1)!)
    expect(value.chooseSub).toHaveBeenCalledWith(9)
  })

  it('steps audio sync by 50 ms and shows the value', () => {
    const value = av({ delayMs: 100 })
    render(<PlayerAvPanel av={value} onClose={() => {}} ps={ps} locale="en" />)
    expect(screen.getByTestId('av-delay').textContent).toBe('+100 ms')
    fireEvent.click(screen.getByRole('button', { name: 'Audio later' }))
    expect(value.setDelay).toHaveBeenCalledWith(150)
    fireEvent.click(screen.getByRole('button', { name: 'Audio earlier' }))
    expect(value.setDelay).toHaveBeenCalledWith(50)
  })

  it('offers "use for all channels" only when this channel has its own choice', () => {
    const { rerender } = render(<PlayerAvPanel av={av()} onClose={() => {}} ps={ps} locale="en" />)
    expect(screen.queryByRole('button', { name: 'Use for all channels' })).toBeNull()
    const value = av({ hasChannelChoice: true })
    rerender(<PlayerAvPanel av={value} onClose={() => {}} ps={ps} locale="en" />)
    fireEvent.click(screen.getByRole('button', { name: 'Use for all channels' }))
    expect(value.applyToAll).toHaveBeenCalled()
  })

  it('says so when the channel sends no subtitles', () => {
    render(<PlayerAvPanel av={av({ subs: [] })} onClose={() => {}} ps={ps} locale="en" />)
    expect(screen.getByText('This channel sends no subtitles.')).toBeTruthy()
  })
})
