import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PlayerFrame } from '../player-frame'
import type { YtController, YtState } from '../../player/yt-frame'
import type { SbSegment } from '../../sponsorblock'

afterEach(() => cleanup())

function fakeController() {
  const calls: string[] = []
  let push: (s: YtState) => void = () => {}
  const factory = (deps: { onState: (s: YtState) => void }): YtController => {
    push = deps.onState
    return {
      connect: () => { calls.push('connect') },
      play: () => { calls.push('play') },
      pause: () => { calls.push('pause') },
      seek: (sec: number) => { calls.push(`seek:${Math.round(sec)}`) },
      dispose: () => { calls.push('dispose') },
    }
  }
  const state = (patch: Partial<YtState>) => act(() => push({ positionSec: 0, durationSec: 600, status: 'playing', title: 'A talk', author: 'Channel', ...patch }))
  return { calls, factory, state }
}
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const noSegments = async () => [] as SbSegment[]
const DESCRIPTION = 'Notes\n0:00 Intro\n1:00 The idea\n5:00 Questions'

describe('PlayerFrame', () => {
  it('embeds the video through the privacy host with our own controls', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    const frame = screen.getByTestId('tube-frame') as HTMLIFrameElement
    expect(frame.src).toContain('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(frame.src).toContain('controls=0')
    expect(c.calls).toContain('connect')
  })

  it('shows title, channel and time, and OK toggles play and pause', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    c.state({ positionSec: 65 })
    expect(screen.getByTestId('tube-title').textContent).toBe('A talk')
    expect(screen.getByTestId('tube-time').textContent).toBe('1:05 / 10:00')
    fireEvent.click(screen.getByTestId('tube-toggle'))
    expect(c.calls).toContain('pause')
    c.state({ positionSec: 65, status: 'paused' })
    fireEvent.click(screen.getByTestId('tube-toggle'))
    expect(c.calls).toContain('play')
  })

  it('left and right step ten seconds and never past the ends', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    c.state({ positionSec: 4 })
    const root = screen.getByTestId('tube-player')
    fireEvent.keyDown(root, { key: 'ArrowLeft' })
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    expect(c.calls).toContain('seek:0')
    expect(c.calls).toContain('seek:10')
    // Tre snabba tryck blir trettio sekunder, inte tio tre gånger.
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    expect(c.calls).toContain('seek:30')
    for (let i = 0; i < 70; i++) fireEvent.keyDown(root, { key: 'ArrowRight' })
    expect(c.calls[c.calls.length - 1]).toBe('seek:599')
  })

  it('chapters from the description mark the timeline and name where you are', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" description={DESCRIPTION} platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    c.state({ positionSec: 90 })
    expect(screen.getByTestId('tube-chapter').textContent).toBe('The idea')
    expect(screen.getAllByTestId('tube-chapter-mark')).toHaveLength(2)
  })

  it('a sponsor segment is skipped once, with a note saying so', async () => {
    const c = fakeController()
    const segments: SbSegment[] = [{ startSec: 100, endSec: 130, category: 'sponsor', uuid: 's1' }]
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={async () => segments} />)
    await flush()
    c.state({ positionSec: 101 })
    expect(c.calls.filter((x) => x === 'seek:130')).toHaveLength(1)
    expect(screen.getByTestId('tube-skipped').textContent).toContain('Sponsor')
    // Spolar man själv tillbaka in i segmentet får man titta på det.
    c.state({ positionSec: 105 })
    expect(c.calls.filter((x) => x === 'seek:130')).toHaveLength(1)
    expect(screen.getAllByTestId('tube-segment-mark')).toHaveLength(1)
  })

  it('an "ask" segment offers a skip button instead of jumping', async () => {
    const c = fakeController()
    const segments: SbSegment[] = [{ startSec: 200, endSec: 220, category: 'selfpromo', uuid: 'p1' }]
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={async () => segments} />)
    await flush()
    c.state({ positionSec: 205 })
    expect(c.calls).not.toContain('seek:220')
    fireEvent.click(screen.getByTestId('tube-skip'))
    expect(c.calls).toContain('seek:220')
  })

  it('Back closes the player, the end of the video reports it, and leaving lets go of the frame', async () => {
    const c = fakeController()
    const onClose = vi.fn()
    const onEnded = vi.fn()
    const { unmount } = render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={onClose} onEnded={onEnded} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    c.state({ positionSec: 600, status: 'ended' })
    expect(onEnded).toHaveBeenCalledTimes(1)
    fireEvent.keyDown(screen.getByTestId('tube-player'), { key: 'Escape' })
    expect(onClose).toHaveBeenCalledTimes(1)
    unmount()
    expect(c.calls).toContain('dispose')
  })
  it('tells the rest of the app a video is open, and that it closed (music pauses on that)', async () => {
    const c = fakeController()
    const seen: boolean[] = []
    const onOpen = (e: Event) => seen.push(Boolean((e as CustomEvent<{ open?: boolean }>).detail?.open))
    window.addEventListener('lumio-player-open', onOpen)
    try {
      const { unmount } = render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
      await flush()
      expect(seen).toEqual([true])
      unmount()
      expect(seen).toEqual([true, false])
    } finally { window.removeEventListener('lumio-player-open', onOpen) }
  })

  it('arrows on the player are ours alone: the app\'s focus engine never sees them', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    c.state({ positionSec: 100 })
    let leaked = 0
    const onWin = () => { leaked++ }
    window.addEventListener('keydown', onWin)
    try {
      fireEvent.keyDown(screen.getByTestId('tube-player'), { key: 'ArrowLeft' })
      fireEvent.keyDown(screen.getByTestId('tube-player'), { key: 'ArrowRight' })
      expect(leaked).toBe(0)
    } finally { window.removeEventListener('keydown', onWin) }
  })

  it('a step right after an automatic skip counts from where the skip landed', async () => {
    const c = fakeController()
    const segments: SbSegment[] = [{ startSec: 55, endSec: 120, category: 'sponsor', uuid: 's1' }]
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={async () => segments} />)
    await flush()
    c.state({ positionSec: 50 })
    const root = screen.getByTestId('tube-player')
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    c.state({ positionSec: 60 })
    expect(c.calls).toContain('seek:120')
    fireEvent.keyDown(root, { key: 'ArrowRight' })
    expect(c.calls[c.calls.length - 1]).toBe('seek:130')
  })

  it('a video that cannot be played says so, in English', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    c.state({ status: 'error', title: '', durationSec: 0 })
    expect(screen.getByRole('alert').textContent).toBe('This video can’t be played here')
  })
  it('on a phone the frame can be tapped until the video has started (consent, tap to play), then the controls are ours', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="phone" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    const frame = () => screen.getByTestId('tube-frame') as HTMLIFrameElement
    expect(frame().style.pointerEvents).toBe('auto')
    c.state({ status: 'playing', positionSec: 1 })
    expect(frame().style.pointerEvents).toBe('none')
    c.state({ status: 'paused', positionSec: 5 })
    expect(frame().style.pointerEvents).toBe('none')
  })

  it('on TV the frame never takes the pointer', async () => {
    const c = fakeController()
    render(<PlayerFrame videoId="dQw4w9WgXcQ" platform="tv" onClose={() => {}} controllerFactory={c.factory} loadSegments={noSegments} />)
    await flush()
    expect((screen.getByTestId('tube-frame') as HTMLIFrameElement).style.pointerEvents).toBe('none')
  })
})
