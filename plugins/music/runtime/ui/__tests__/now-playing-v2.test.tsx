import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { isFavoriteTrack } from '../../library/favorites'
import { recordPlay } from '../../library/play-stats'
import { NowPlaying } from '../now-playing'
import { QueuePanel } from '../queue-panel'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const song = track('1', { suffix: 'flac', bitDepth: 16, sampleRate: 44100, playCount: 3 })

beforeEach(async () => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

const open = async (props: Partial<Parameters<typeof NowPlaying>[0]> = {}, own: string[] = []) => {
  musicPlayer.play([song, track('2')], 0, 'Kvällsljus')
  for (const id of own) musicPlayer.dispatch({ type: 'enqueue', track: track(id) })
  await flush()
  return render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} {...props} />)
}

// Kön visar bara det man själv lagt till (Jerry 2026-12-19), så köa en låt först.
const queueOwn = (...ids: string[]) => act(() => { for (const id of ids) musicPlayer.dispatch({ type: 'enqueue', track: track(id) }) })

describe('now playing v2', () => {
  it('TV queue: Cover/Split/Lyrics close the queue and switch the view (Jerry 2026-12-18: "gör inget här")', async () => {
    const onCloseQueue = vi.fn()
    await open({ platform: 'tv', queueOpen: true, onCloseQueue, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    fireEvent.click(screen.getByTestId('music-np-mode-split'))
    expect(onCloseQueue).toHaveBeenCalled()
    expect(screen.getByTestId('music-np-mode-split').getAttribute('aria-checked')).toBe('true')
  })

  it('TV: a view picked from the queue — Back on the remote returns to the queue (Jerry 2026-12-18)', async () => {
    const onOpenQueue = vi.fn()
    const layers: Array<() => void> = []
    const pushLayer = (close: () => void) => { layers.push(close); return () => { const i = layers.indexOf(close); if (i >= 0) layers.splice(i, 1) } }
    await open({ platform: 'tv', queueOpen: true, onOpenQueue, onCloseQueue: () => {}, pushLayer, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    const before = layers.length
    fireEvent.click(screen.getByTestId('music-np-mode-cover'))
    expect(layers.length).toBe(before + 1)
    act(() => { layers[layers.length - 1]() })
    expect(onOpenQueue).toHaveBeenCalled()
  })

  it('TV queue inside Now Playing has no Done button (Jerry 2026-12-18: "ta bort done knappen")', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    queueOwn('9')
    expect(screen.queryByTestId('music-queue-done')).toBeNull()
    expect(screen.getByTestId('music-queue-clear')).toBeTruthy()
  })

  it('TV queue: down from Clear goes to the player, and up from the player goes back to Clear, not into the list (Jerry 2026-12-18)', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    queueOwn('9')
    const clear = screen.getByTestId('music-queue-clear')
    expect(clear.getAttribute('data-f-down')).toBe('[data-testid="music-np-toggle"]')
    // ◂ från Rensa går till låtarna (Jerry 2026-12-18).
    expect(clear.getAttribute('data-f-left')).toBe('[data-testid^="music-queue-row-"]')
    act(() => { clear.focus() })
    const toggle = screen.getByTestId('music-np-toggle')
    act(() => { toggle.focus() })
    expect(toggle.getAttribute('data-f-up')).toBe('[data-testid="music-queue-clear"]')
    // Från lägesknapparna: tillbaka dit (Jerry 2026-12-18: "inte cover (eller där man var)").
    act(() => { screen.getByTestId('music-np-mode-cover').focus() })
    act(() => { toggle.focus() })
    expect(toggle.getAttribute('data-f-up')).toBe('[data-testid="music-np-mode-cover"]')
    // Kommer man från listan: ▴ från knapparna når tidslinjen, och ▴ därifrån går till lägesmenyn uppe
    // till höger, inte till närmaste låt (Jerry 2026-12-19).
    act(() => { screen.getByTestId('music-queue-row-0').focus() })
    act(() => { toggle.focus() })
    expect(toggle.hasAttribute('data-f-up')).toBe(false)
    expect(screen.getByTestId('music-np-timeline').getAttribute('data-f-up')).toBe('[data-testid="music-np-mode-cover"]')
  })

  it('TV: a view picked from the queue has a back arrow before Cover and no close arrow; the arrow opens the queue again (Jerry 2026-12-19)', async () => {
    const onOpenQueue = vi.fn()
    const { rerender } = await open({ platform: 'tv', queueOpen: true, onOpenQueue, onCloseQueue: () => {}, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> }, ['9'])
    expect(screen.queryByTestId('music-np-back-to-queue')).toBeNull()
    fireEvent.click(screen.getByTestId('music-np-mode-split'))
    rerender(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={onOpenQueue} onCloseQueue={() => {}} queueOpen={false} />)
    const back = screen.getByTestId('music-np-back-to-queue')
    expect(screen.queryByTestId('music-np-close')).toBeNull()
    expect(back.compareDocumentPosition(screen.getByTestId('music-np-mode-cover')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(back.getAttribute('aria-label')).toBe('Back')
    fireEvent.click(back)
    expect(onOpenQueue).toHaveBeenCalled()
  })

  it('TV: Now Playing opened normally keeps its close arrow and has no back arrow', async () => {
    await open({ platform: 'tv' })
    expect(screen.getByTestId('music-np-close')).toBeTruthy()
    expect(screen.queryByTestId('music-np-back-to-queue')).toBeNull()
  })

  it('TV queue: left/right along the player row stays in the row, never into the list behind it (Jerry 2026-12-18: "höger från transition hoppar upp")', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    const transition = screen.getByTestId('music-np-transition')
    act(() => { transition.focus() })
    expect(transition.getAttribute('data-f-right')).toBe('[data-testid="music-np-shuffle"]')
    expect(transition.getAttribute('data-f-left')).toBe('[data-testid="music-np-sleep"]')
    const shuffle = screen.getByTestId('music-np-shuffle')
    act(() => { shuffle.focus() })
    expect(shuffle.getAttribute('data-f-left')).toBe('[data-testid="music-np-transition"]')
    // Tidslinjen ovanför är inte med i raden.
    expect(screen.getByTestId('music-np-timeline').hasAttribute('data-f-right')).toBe(false)
  })

  it('TV: the queue inside Now Playing is not its own focus area, and down from Cover/Split reaches the queue (Jerry 2026-12-18: "når ej cover/split menyn")', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    expect(screen.getByTestId('music-queue').hasAttribute('data-panel-root')).toBe(false)
    // ▾ från Cover/Split går till spelaren (Jerry 2026-12-18: "når playern från cover neråt").
    expect(screen.getByTestId('music-np-mode-cover').getAttribute('data-f-down')).toBe('[data-testid="music-np-toggle"]')
  })

  it('TV queue: no close arrow or Playing from; Queue, Clear and Cover/Split share the top row; the cover sits at the top (Jerry 2026-12-18)', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    queueOwn('9')
    expect(screen.queryByTestId('music-np-close')).toBeNull()
    expect(screen.queryByText('PLAYING FROM')).toBeNull()
    const head = screen.getByTestId('music-np-mode-cover').closest('[data-np-head]') as HTMLElement
    expect(head.style.position).toBe('absolute')
    const queueHead = screen.getByTestId('music-queue-clear').parentElement as HTMLElement
    // happy-dom tappar var() i stilen; märket visar att raden lämnar plats åt lägesknapparna.
    expect(queueHead.hasAttribute('data-np-head-room')).toBe(true)
    const row = screen.getByTestId('music-np-queue-column').parentElement as HTMLElement
    expect(row.style.alignItems).toBe('flex-start')
  })

  it('TV queue: the cover is the same size as the home hero cover (320) (Jerry 2026-12-18)', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    const col = screen.getByTestId('music-np-queue-column').previousElementSibling as HTMLElement
    const cover = col.firstElementChild as HTMLElement
    expect(cover.style.width).toBe('320px')
  })

  it('TV: opening the queue puts focus on the first song (Jerry 2026-12-18)', async () => {
    await open({ platform: 'tv', queueOpen: true, children: <QueuePanel platform="tv" docked onClose={() => {}} pushLayer={() => () => {}} /> }, ['9'])
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect((document.activeElement as HTMLElement).getAttribute("data-testid")).toBe("music-queue-row-0")
  })

  it('on the TV the background is a colour wash, never the sharp cover (no blur there)', async () => {
    await open({ platform: 'tv' })
    for (const glow of document.querySelectorAll<HTMLElement>('[data-music-np-glow]')) expect(glow.style.backgroundImage).toBe('')
    expect(document.querySelectorAll('[data-music-np-glow]').length).toBe(1)
  })

  it('on the desktop the background is the blurred cover', async () => {
    await open()
    const glow = document.querySelector<HTMLElement>('[data-music-np-glow]')!
    expect(glow.style.backgroundImage).toContain('url(')
    expect(glow.style.filter).toContain('blur(')
  })

  it('shows the format and how many times the song was played', async () => {
    recordPlay(song); recordPlay(song); recordPlay(song); recordPlay(song)
    await open()
    expect(screen.getByTestId('music-np-format').textContent).toBe('FLAC 16/44.1')
    expect(screen.getByTestId('music-np-plays').textContent).toBe('Played 4 times')
  })

  it('the heart saves the song', async () => {
    await open()
    fireEvent.click(screen.getByTestId('music-np-heart'))
    await flush()
    expect(isFavoriteTrack(song)).toBe(true)
  })

  it('the mode switcher changes the view and, with "Last used", is remembered', async () => {
    const { setNpStartMode } = await import('../np-start-mode')
    setNpStartMode('last')
    const view = await open()
    fireEvent.click(screen.getByTestId('music-np-mode-lyrics'))
    expect(screen.getByTestId('music-np-mode-lyrics').getAttribute('aria-checked')).toBe('true')
    view.unmount()
    render(<NowPlaying platform="desktop" onClose={() => {}} onOpenQueue={() => {}} />)
    expect(screen.getByTestId('music-np-mode-lyrics').getAttribute('aria-checked')).toBe('true')
  })

  it('the sleep timer menu starts a timer and the chip says how long is left', async () => {
    await open()
    fireEvent.click(screen.getByTestId('music-np-sleep'))
    fireEvent.click(await screen.findByText('30 min'))
    expect(getPlayerSnapshot().sleep.mode).toBe('30')
    expect(screen.getByTestId('music-np-sleep').textContent).toContain('30 min left')
  })

  it('the transition menu marks the current choice and changes it', async () => {
    await open()
    fireEvent.click(screen.getByTestId('music-np-transition'))
    expect((await screen.findByTestId('music-glass-menu')).querySelector('[aria-selected="true"]')!.textContent).toBe('None')
    fireEvent.click(screen.getByText('Smart mix'))
    expect(getPlayerSnapshot().transition).toBe('smart')
    expect(screen.getByTestId('music-np-transition').textContent).toContain('Smart mix')
  })

  it('… offers Go to the album and Start party mode', async () => {
    const onGoToAlbum = vi.fn(); const onStartParty = vi.fn()
    await open({ onGoToAlbum, onStartParty })
    fireEvent.click(screen.getByTestId('music-np-more'))
    fireEvent.click(await screen.findByText('Go to the album'))
    expect(onGoToAlbum).toHaveBeenCalledWith(expect.objectContaining({ id: '1' }))
    fireEvent.click(screen.getByTestId('music-np-more'))
    fireEvent.click(await screen.findByText('Start party mode'))
    expect(onStartParty).toHaveBeenCalled()
  })
})

describe('queue v2', () => {
  it('lists only songs added by hand; Clear empties them and the album keeps playing (Jerry 2026-12-19)', async () => {
    const { QueuePanel } = await import('../queue-panel')
    musicPlayer.play([track('1'), track('2'), track('3')], 0, 'Kvällsljus')
    await flush()
    render(<QueuePanel platform="desktop" page onClose={() => {}} pushLayer={() => () => {}} />)
    expect(screen.getByTestId('music-queue-empty')).toBeTruthy()
    queueOwn('9')
    expect(screen.getByTestId('music-queue-row-0').textContent).toContain(track('9').title)
    fireEvent.click(screen.getByTestId('music-queue-clear'))
    await flush()
    expect(getPlayerSnapshot().queue.upNext.map((t) => t.id)).toEqual(['2', '3'])
    expect(getPlayerSnapshot().queue.current?.id).toBe('1')
  })
})

describe('now playing with the queue docked (desktop)', () => {
  it('cover, title, timeline and controls stack in a left column; the queue is a column beside it, not over it', async () => {
    const { QueuePanel } = await import('../queue-panel')
    await open({ queueOpen: true, children: <QueuePanel platform="desktop" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    const left = screen.getByTestId('music-np-docked-left')
    const side = screen.getByTestId('music-np-side')
    expect(left.contains(screen.getByTestId('music-np-timeline'))).toBe(true)
    expect(left.contains(screen.getByTestId('music-np-toggle'))).toBe(true)
    expect(side.contains(screen.getByTestId('music-queue'))).toBe(true)
    expect(screen.getByTestId('music-queue').style.position).not.toBe('fixed')
  })

  it('the side column has Queue and Lyrics tabs', async () => {
    const { QueuePanel } = await import('../queue-panel')
    await open({ queueOpen: true, children: <QueuePanel platform="desktop" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    fireEvent.click(screen.getByTestId('music-np-tab-lyrics'))
    expect(screen.queryByTestId('music-queue')).toBeNull()
    expect(screen.getByTestId('music-np-side').querySelector('[data-testid="music-lyrics"]')).not.toBeNull()
    fireEvent.click(screen.getByTestId('music-np-tab-queue'))
    expect(screen.getByTestId('music-queue')).toBeTruthy()
  })

  it('the timeline is a thin line, not a waveform, and still seeks', async () => {
    const { QueuePanel } = await import('../queue-panel')
    await open({ queueOpen: true, children: <QueuePanel platform="desktop" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    const line = screen.getByTestId('music-np-timeline')
    expect(line.getAttribute('data-timeline')).toBe('line')
    expect(document.querySelector('[data-waveform]')).toBeNull()
    fireEvent.keyDown(line, { key: 'ArrowRight' })
    expect(getPlayerSnapshot().positionSec).toBeGreaterThanOrEqual(0)
  })

  it('heart, sleep timer, transition and … sit together in one tool row under the controls', async () => {
    const { QueuePanel } = await import('../queue-panel')
    await open({ queueOpen: true, children: <QueuePanel platform="desktop" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    const tools = screen.getByTestId('music-np-tools')
    for (const id of ['music-np-heart', 'music-np-sleep', 'music-np-transition', 'music-np-more']) expect(tools.contains(screen.getByTestId(id))).toBe(true)
    fireEvent.click(screen.getByTestId('music-np-sleep'))
    fireEvent.click(await screen.findByText('30 min'))
    expect(screen.getByTestId('music-np-sleep').textContent).toContain('30 min')
  })

  it('the queue shows artist — album on each row', async () => {
    const { QueuePanel } = await import('../queue-panel')
    await open({ queueOpen: true, children: <QueuePanel platform="desktop" docked onClose={() => {}} pushLayer={() => () => {}} /> })
    queueOwn('2')
    const t2 = track('2')
    expect(screen.getByTestId('music-queue-row-0').textContent).toContain([t2.artist, t2.album].filter(Boolean).join(' — '))
  })
})

describe('no waveform anywhere in Now playing', () => {
  for (const platform of ['desktop', 'tv', 'phone'] as const) {
    it(`${platform}: the timeline is a line`, async () => {
      await open({ platform })
      expect(screen.getByTestId('music-np-timeline').getAttribute('data-timeline')).toBe('line')
      expect(document.querySelector('[data-waveform]')).toBeNull()
    })
  }
})

describe('mini player v2', () => {
  it('desktop: heart, shuffle, lyrics and queue in the bar', async () => {
    const { MiniPlayer } = await import('../mini-player')
    musicPlayer.play([song, track('2')], 0)
    await flush()
    const onOpenLyrics = vi.fn(); const onOpenQueue = vi.fn()
    render(<MiniPlayer platform="desktop" onOpen={() => {}} onOpenLyrics={onOpenLyrics} onOpenQueue={onOpenQueue} />)
    fireEvent.click(screen.getByTestId('music-mini-heart'))
    expect(isFavoriteTrack(song)).toBe(true)
    fireEvent.click(screen.getByTestId('music-mini-shuffle'))
    expect(getPlayerSnapshot().queue.shuffle).toBe(true)
    fireEvent.click(screen.getByTestId('music-mini-lyrics'))
    fireEvent.click(screen.getByTestId('music-mini-queue'))
    expect(onOpenLyrics).toHaveBeenCalled()
    expect(onOpenQueue).toHaveBeenCalled()
    expect(screen.getByTestId('music-mini').textContent).toContain('FLAC 16/44.1')
  })

  it('desktop: the bar is anchored to the bottom, edge to edge, square corners', async () => {
    const { MiniPlayer } = await import('../mini-player')
    musicPlayer.play([song], 0)
    await flush()
    render(<MiniPlayer platform="desktop" onOpen={() => {}} />)
    const bar = screen.getByTestId('music-mini')
    expect(bar.style.position).toBe('sticky')
    expect(bar.style.bottom).toBe('0px')
    // Längst ner även när sidan är kort (laddar, fel): auto ovanför i sidans flexkolumn (Jerry 2026-12-19: "hamnar i mitten").
    expect(bar.style.marginTop).toBe('auto')
    expect(bar.style.marginBottom).toBe('0px')
    expect(bar.style.marginLeft).toBe('0px')
    expect(bar.style.borderRadius).toBe('0px')
  })
})
