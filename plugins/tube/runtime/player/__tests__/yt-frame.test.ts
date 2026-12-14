import { describe, expect, it, vi } from 'vitest'
import { createYtController, embedUrl, videoIdFromLink, type YtState } from '../yt-frame'

describe('videoIdFromLink', () => {
  it('reads the id from the links people have', () => {
    const id = 'dQw4w9WgXcQ'
    for (const link of [
      `https://www.youtube.com/watch?v=${id}`, `https://youtube.com/watch?feature=share&v=${id}&t=42s`, `https://youtu.be/${id}?si=abc`,
      `https://www.youtube.com/shorts/${id}`, `https://www.youtube.com/embed/${id}`, `https://www.youtube.com/live/${id}?feature=share`,
      `https://m.youtube.com/watch?v=${id}`, `https://music.youtube.com/watch?v=${id}`, `www.youtube.com/watch?v=${id}`, `  ${id}  `,
    ]) expect(videoIdFromLink(link), link).toBe(id)
  })
  it('refuses everything else', () => {
    for (const bad of ['', 'hello world', 'https://vimeo.com/123456789', 'https://www.youtube.com/channel/UCabc', 'https://www.youtube.com/watch?v=short', 'https://evil.example/watch?v=dQw4w9WgXcQ', 'https://youtube.com.evil.example/watch?v=dQw4w9WgXcQ']) {
      expect(videoIdFromLink(bad), bad).toBeNull()
    }
  })
})

describe('embedUrl', () => {
  it('is the privacy-enhanced player, scriptable, without its own controls', () => {
    const url = new URL(embedUrl('dQw4w9WgXcQ', 'http://127.0.0.1:3011'))
    expect(url.origin + url.pathname).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ')
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ enablejsapi: '1', controls: '0', autoplay: '1', playsinline: '1', rel: '0', origin: 'http://127.0.0.1:3011' })
  })
  it('names our origin only when it is a web origin (a tauri:// or file:// page has none YouTube accepts)', () => {
    expect(new URL(embedUrl('dQw4w9WgXcQ', 'tauri://localhost')).searchParams.has('origin')).toBe(false)
    expect(new URL(embedUrl('dQw4w9WgXcQ', 'null')).searchParams.has('origin')).toBe(false)
    expect(new URL(embedUrl('dQw4w9WgXcQ', 'https://app.example')).searchParams.get('origin')).toBe('https://app.example')
  })
  it('can start at a position', () => {
    expect(new URL(embedUrl('dQw4w9WgXcQ', 'http://x', 95.7)).searchParams.get('start')).toBe('95')
  })
})

function harness() {
  const sent: Array<{ data: unknown; origin: string }> = []
  const frameWindow = { postMessage: (data: string, origin: string) => sent.push({ data: JSON.parse(data), origin }) }
  const listeners = new Set<(e: MessageEvent) => void>()
  const host = {
    addEventListener: (_: 'message', cb: (e: MessageEvent) => void) => listeners.add(cb),
    removeEventListener: (_: 'message', cb: (e: MessageEvent) => void) => listeners.delete(cb),
  }
  const from = (data: unknown, origin = 'https://www.youtube-nocookie.com', source: unknown = frameWindow) => {
    for (const l of listeners) l({ data: typeof data === 'string' ? data : JSON.stringify(data), origin, source } as unknown as MessageEvent)
  }
  const states: YtState[] = []
  const controller = createYtController({ frameWindow: () => frameWindow as unknown as Window, host: host as unknown as Window, onState: (s) => states.push(s) })
  return { sent, from, states, controller, listeners }
}

describe('the player in the frame', () => {
  it('tells the player it is listening, and keeps telling it until the player answers', () => {
    vi.useFakeTimers()
    const { sent, from, controller } = harness()
    controller.connect()
    expect(sent[0]).toEqual({ data: { event: 'listening', id: 'lumovi', channel: 'widget' }, origin: 'https://www.youtube-nocookie.com' })
    vi.advanceTimersByTime(600)
    expect(sent.length).toBeGreaterThan(1)
    from({ event: 'onReady', id: 'lumovi' })
    const after = sent.length
    vi.advanceTimersByTime(2000)
    expect(sent.length).toBe(after)
    controller.dispose()
    vi.useRealTimers()
  })

  it('reports position, length, state and title from the player', () => {
    const { from, states, controller } = harness()
    controller.connect()
    from({ event: 'infoDelivery', info: { currentTime: 12.5, duration: 212, playerState: 1, videoData: { title: 'A song', author: 'A channel', video_id: 'dQw4w9WgXcQ' } } })
    expect(states[states.length - 1]).toEqual({ positionSec: 12.5, durationSec: 212, status: 'playing', title: 'A song', author: 'A channel' })
    // Later messages carry only what changed.
    from({ event: 'infoDelivery', info: { currentTime: 13 } })
    expect(states[states.length - 1]).toMatchObject({ positionSec: 13, durationSec: 212, status: 'playing', title: 'A song' })
    from({ event: 'infoDelivery', info: { playerState: 2 } })
    expect(states[states.length - 1]!.status).toBe('paused')
    from({ event: 'infoDelivery', info: { playerState: 0 } })
    expect(states[states.length - 1]!.status).toBe('ended')
    from({ event: 'infoDelivery', info: { playerState: 3 } })
    expect(states[states.length - 1]!.status).toBe('buffering')
    controller.dispose()
  })

  it('a video that cannot be played (removed, private, embedding off) is reported as an error', () => {
    const { from, states, controller } = harness()
    controller.connect()
    from({ event: 'onError', info: 150 })
    expect(states[states.length - 1]!.status).toBe('error')
  })

  it('play, pause and seek are sent as player commands to the player only', () => {
    const { sent, controller } = harness()
    controller.connect()
    sent.length = 0
    controller.play(); controller.pause(); controller.seek(95.5)
    expect(sent.map((s) => s.data)).toEqual([
      { event: 'command', func: 'playVideo', args: [] },
      { event: 'command', func: 'pauseVideo', args: [] },
      { event: 'command', func: 'seekTo', args: [95.5, true] },
    ])
    expect(sent.every((s) => s.origin === 'https://www.youtube-nocookie.com')).toBe(true)
    controller.dispose()
  })

  it('seeking moves the reported position at once, so the timeline does not jump back', () => {
    const { from, states, controller } = harness()
    controller.connect()
    from({ event: 'infoDelivery', info: { currentTime: 10, duration: 100, playerState: 1 } })
    controller.seek(60)
    expect(states[states.length - 1]!.positionSec).toBe(60)
    controller.seek(-5)
    expect(states[states.length - 1]!.positionSec).toBe(0)
    controller.dispose()
  })

  it('ignores messages from anywhere else: another origin, another window, or not JSON', () => {
    const { from, states, controller } = harness()
    controller.connect()
    const before = states.length
    from({ event: 'infoDelivery', info: { currentTime: 99 } }, 'https://evil.example')
    from({ event: 'infoDelivery', info: { currentTime: 99 } }, 'https://www.youtube-nocookie.com', {})
    from('not json at all')
    from({ event: 'somethingElse' })
    expect(states.length).toBe(before)
    controller.dispose()
  })

  it('after dispose nothing is listened to or sent', () => {
    const { sent, from, states, controller, listeners } = harness()
    controller.connect()
    controller.dispose()
    expect(listeners.size).toBe(0)
    const sentBefore = sent.length
    const statesBefore = states.length
    controller.play()
    from({ event: 'infoDelivery', info: { currentTime: 5 } })
    expect(sent.length).toBe(sentBefore)
    expect(states.length).toBe(statesBefore)
  })
})
