import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { TubePage } from '../tube-page'
import { listRecents, rememberVideo } from '../../recents'
import { getActions } from '../../sponsorblock'
import type { YtController, YtState } from '../../player/yt-frame'

const props = { pageId: 'tube', onNavigate: () => {}, onOpenDetails: () => {} }
let push: (s: YtState) => void = () => {}
const factory = (deps: { onState: (s: YtState) => void }): YtController => {
  push = deps.onState
  return { connect() {}, play() {}, pause() {}, seek() {}, dispose() {} }
}
const test = { controllerFactory: factory, loadSegments: async () => [] }
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => { __resetScopedStorage(); __setTvModeForTests(false) })
afterEach(() => { cleanup(); __setTvModeForTests(false) })

describe('TubePage', () => {
  it('a pasted link opens the player on that video', async () => {
    render(<TubePage {...props} {...test} />)
    fireEvent.change(screen.getByTestId('tube-link'), { target: { value: 'https://youtu.be/dQw4w9WgXcQ?t=5' } })
    fireEvent.click(screen.getByTestId('tube-open'))
    await flush()
    expect((screen.getByTestId('tube-frame') as HTMLIFrameElement).src).toContain('/embed/dQw4w9WgXcQ')
  })

  it('something that is not a YouTube link says so, in English, and opens nothing', () => {
    render(<TubePage {...props} {...test} />)
    fireEvent.change(screen.getByTestId('tube-link'), { target: { value: 'https://example.com/video' } })
    fireEvent.click(screen.getByTestId('tube-open'))
    expect(screen.getByRole('alert').textContent).toBe('That doesn’t look like a YouTube link')
    expect(screen.queryByTestId('tube-frame')).toBeNull()
  })

  it('closing the player remembers the video with its title and where you were', async () => {
    render(<TubePage {...props} {...test} />)
    fireEvent.change(screen.getByTestId('tube-link'), { target: { value: 'dQw4w9WgXcQ' } })
    fireEvent.click(screen.getByTestId('tube-open'))
    await flush()
    act(() => push({ positionSec: 42, durationSec: 600, status: 'playing', title: 'A talk', author: 'Channel' }))
    fireEvent.click(screen.getByTestId('tube-close'))
    expect(screen.queryByTestId('tube-frame')).toBeNull()
    expect(listRecents()[0]).toMatchObject({ id: 'dQw4w9WgXcQ', title: 'A talk', positionSec: 42 })
    expect(screen.getByTestId('tube-recent-dQw4w9WgXcQ').textContent).toContain('A talk')
  })

  it('a recent video resumes where it stopped', async () => {
    rememberVideo({ id: 'dQw4w9WgXcQ', title: 'A talk', author: 'Channel', positionSec: 120, durationSec: 600 }, 1)
    render(<TubePage {...props} {...test} />)
    fireEvent.click(screen.getByTestId('tube-recent-dQw4w9WgXcQ'))
    await flush()
    expect((screen.getByTestId('tube-frame') as HTMLIFrameElement).src).toContain('start=120')
  })

  it('SponsorBlock: each category steps through its choices, and the source is credited', () => {
    render(<TubePage {...props} {...test} />)
    expect(getActions().sponsor).toBe('skip')
    fireEvent.click(screen.getByTestId('tube-sb-sponsor'))
    expect(getActions().sponsor).toBe('ask')
    expect(screen.getByTestId('tube-sb-sponsor').textContent).toContain('Ask')
    expect(screen.getByTestId('tube-sb-credit').textContent).toContain('SponsorBlock')
  })

  it('on TV the link field opens the keyboard on OK, not on focus, and text follows the TV scale', () => {
    __setTvModeForTests(true)
    render(<TubePage {...props} {...test} />)
    const field = screen.getByTestId('tube-link') as HTMLInputElement
    expect(field.readOnly).toBe(true)
    expect(field.getAttribute('inputmode')).toBe('none')
    expect(field.style.fontSize).toBe('23px')
    expect(field.style.height).toBe('72px')
    expect(screen.getByTestId('tube-open').style.height).toBe('56px')
  })
  it('leaving the page while a video plays still remembers it', async () => {
    const { unmount } = render(<TubePage {...props} {...test} />)
    fireEvent.change(screen.getByTestId('tube-link'), { target: { value: 'dQw4w9WgXcQ' } })
    fireEvent.click(screen.getByTestId('tube-open'))
    await flush()
    act(() => push({ positionSec: 77, durationSec: 600, status: 'playing', title: 'A talk', author: 'Channel' }))
    unmount()
    expect(listRecents()[0]).toMatchObject({ id: 'dQw4w9WgXcQ', positionSec: 77 })
  })

  it('a video that could not be played is not remembered', async () => {
    render(<TubePage {...props} {...test} />)
    fireEvent.change(screen.getByTestId('tube-link'), { target: { value: 'dQw4w9WgXcQ' } })
    fireEvent.click(screen.getByTestId('tube-open'))
    await flush()
    act(() => push({ positionSec: 0, durationSec: 0, status: 'error', title: '', author: '' }))
    fireEvent.click(screen.getByTestId('tube-close'))
    expect(listRecents()).toEqual([])
  })

  it('backing out before the video has started keeps the place you had', async () => {
    rememberVideo({ id: 'dQw4w9WgXcQ', title: 'A talk', author: 'Channel', positionSec: 1800, durationSec: 3600 }, 1)
    render(<TubePage {...props} {...test} />)
    fireEvent.click(screen.getByTestId('tube-recent-dQw4w9WgXcQ'))
    await flush()
    act(() => push({ positionSec: 0, durationSec: 3600, status: 'buffering', title: 'A talk', author: 'Channel' }))
    fireEvent.click(screen.getByTestId('tube-close'))
    expect(listRecents()[0]!.positionSec).toBe(1800)
  })
  it('Enter in the link field plays, on desktop', async () => {
    render(<TubePage {...props} {...test} />)
    fireEvent.change(screen.getByTestId('tube-link'), { target: { value: 'https://youtu.be/dQw4w9WgXcQ' } })
    fireEvent.keyDown(screen.getByTestId('tube-link'), { key: 'Enter' })
    await flush()
    expect(screen.getByTestId('tube-frame')).toBeTruthy()
  })
})
