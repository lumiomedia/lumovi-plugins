import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { getLyricsNudge, _resetLyricsForTest, setOnlineLyrics } from '../../lyrics/lyrics-source'
import { LyricsView } from '../lyrics-view'
import { LyricsCard } from '../lyrics-card'
import { NowPlaying } from '../now-playing'
import { fakeClient, track } from './fake-client'
import { useFakeAudio, type FakeAudio } from './player-fixture'

const SYNCED = { synced: [{ timeSec: 2, text: 'First line' }, { timeSec: 6, text: 'Second line' }, { timeSec: 10, text: 'Third line' }], plain: null }
let audio: FakeAudio

const at = (sec: number) => act(() => { audio.currentTime = sec; audio.dispatchEvent(new Event('timeupdate')) })
const start = async (lyrics: unknown) => {
  _setClientFactoryForTest(() => fakeClient({ lyrics: async () => lyrics as never }))
  musicPlayer.play([track('1')], 0)
  await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
}

beforeEach(() => {
  __resetScopedStorage()
  _resetLyricsForTest()
  // Never LRCLIB from a test.
  setOnlineLyrics(false)
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  audio = useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest(); __setTvModeForTests(false) })

describe('LyricsView', () => {
  it('synced lyrics: the line being sung is marked, and follows the song', async () => {
    await start(SYNCED)
    render(<LyricsView track={track('1')} platform="desktop" />)
    await screen.findByText('First line')
    expect(document.querySelector('[data-lyric-active]')).toBeNull()
    await at(6.5)
    expect(document.querySelector('[data-lyric-active]')!.textContent).toBe('Second line')
    await at(11)
    expect(document.querySelector('[data-lyric-active]')!.textContent).toBe('Third line')
  })

  it('on TV the sung line is large and bold, the others dimmed and smaller', async () => {
    __setTvModeForTests(true)
    await start(SYNCED)
    render(<LyricsView track={track('1')} platform="tv" />)
    await screen.findByText('First line')
    await at(6.5)
    const active = screen.getByText('Second line')
    expect(active.style.fontSize).toBe('40px')
    expect(active.style.fontWeight).toBe('700')
    expect(screen.getByText('First line').style.fontSize).toBe('28px')
    expect(Number(screen.getByText('First line').style.opacity)).toBeLessThan(1)
  })

  it('the listener can move the lyrics earlier or later, and the track remembers it', async () => {
    await start(SYNCED)
    render(<LyricsView track={track('1')} platform="desktop" />)
    await screen.findByText('First line')
    await at(6.2)
    expect(document.querySelector('[data-lyric-active]')!.textContent).toBe('Second line')
    fireEvent.click(screen.getByTestId('music-lyrics-later'))
    // +0.5 s: at 6.2 the second line (6.0) has not started yet.
    expect(document.querySelector('[data-lyric-active]')!.textContent).toBe('First line')
    expect(getLyricsNudge(track('1'))).toBe(0.5)
    expect(screen.getByTestId('music-lyrics-timing').textContent).toContain('+0.5')
    fireEvent.click(screen.getByTestId('music-lyrics-earlier'))
    expect(getLyricsNudge(track('1'))).toBe(0)
  })

  it('plain lyrics are shown as text, with no timing controls', async () => {
    await start({ synced: null, plain: ['one', '', 'two'] })
    render(<LyricsView track={track('1')} platform="desktop" />)
    await screen.findByText('one')
    expect(screen.getByText('two')).toBeTruthy()
    expect(screen.queryByTestId('music-lyrics-later')).toBeNull()
    expect(document.querySelector('[data-lyric-active]')).toBeNull()
  })

  it('plain lines keep their own height in the scrolling list, so a line that wraps never lands on the next one', async () => {
    await start({ synced: null, plain: ['A long line that will wrap on a narrow panel', 'Next line'] })
    render(<LyricsView track={track('1')} platform="desktop" />)
    await screen.findByText('Next line')
    const lines = [...document.querySelectorAll<HTMLElement>('[data-lyric-line]')]
    expect(lines).toHaveLength(2)
    for (const l of lines) expect(l.style.flexShrink).toBe('0')
  })

  it('says so when there are no lyrics', async () => {
    await start(null)
    render(<LyricsView track={track('1')} platform="desktop" />)
    expect(await screen.findByText('No lyrics found')).toBeTruthy()
  })
})

describe('lyrics in Now Playing', () => {
  it('the Lyrics button switches the view on and off, and with "Last used" the choice is remembered', async () => {
    const { setNpStartMode } = await import('../np-start-mode')
    setNpStartMode('last')
    await start(SYNCED)
    const view = render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} />)
    expect(screen.queryByTestId('music-lyrics')).toBeNull()
    fireEvent.click(screen.getByTestId('music-np-lyrics'))
    expect(await screen.findByTestId('music-lyrics')).toBeTruthy()
    await screen.findByText('First line')
    view.unmount()
    render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} />)
    expect(await screen.findByTestId('music-lyrics')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-np-lyrics'))
    expect(screen.queryByTestId('music-lyrics')).toBeNull()
  })
})

describe('the lyrics card on the album page', () => {
  const LONG = { synced: Array.from({ length: 30 }, (_, i) => ({ timeSec: 2 + i * 4, text: `Line ${i + 1}` })), plain: null }

  it('has no "Open in full screen" line: the action row has the full screen button (Jerry 2026-12-18)', async () => {
    await start(LONG)
    render(<LyricsCard track={track('1')} platform="tv" onOpen={() => {}} fill />)
    const card = await screen.findByTestId('music-lyrics-card')
    await waitFor(() => expect(card.textContent).toContain('Line 1'))
    expect(card.textContent).not.toContain('Open in full screen')
  })

  it('desktop: runs the full height beside the track list, with the lines that follow', async () => {
    await start(LONG)
    render(<LyricsCard track={track('1')} platform="desktop" onOpen={() => {}} fill />)
    const card = await screen.findByTestId('music-lyrics-card')
    await waitFor(() => expect(card.textContent).toContain('Line 20'))
    expect(card.getAttribute('data-fill')).toBe('1')
    // WebKit klipper inte ett suddat barn med overflow + border-radius; clip-path gör det.
    expect(card.style.clipPath).toContain('round')
  })

  it('without fill it stays the short five-line card', async () => {
    await start(LONG)
    render(<LyricsCard track={track('1')} platform="tv" onOpen={() => {}} />)
    const card = await screen.findByTestId('music-lyrics-card')
    await waitFor(() => expect(card.textContent).toContain('Line 3'))
    expect(card.textContent).not.toContain('Line 4')
  })
})
