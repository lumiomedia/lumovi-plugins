/**
 * YOUTUBE I LUMOVIS RAM (Y1, spec §2.1 alternativ A, ägarbeslut 2026-12-13:
 * ingen extraktion — YouTubes egen inbäddade spelare, styrd utifrån).
 *
 * Spelaren är YouTubes iframe (`youtube-nocookie`, `enablejsapi=1`,
 * `controls=0`). Den styrs och avläses med IFrame Player API:ts meddelanden
 * (`postMessage`): vi säger "listening", spelaren svarar med `infoDelivery`
 * (position, längd, läge, titel), och kommandon går som `command`. Reklam och
 * mätning sköts av YouTube, som deras villkor kräver.
 */
export const YT_ORIGIN = 'https://www.youtube-nocookie.com'
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/
const YT_HOSTS = new Set(['youtube.com', 'www.youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com', 'www.youtube-nocookie.com'])
const HELLO_EVERY_MS = 250
const HELLO_ID = 'lumovi'

/** Videons id ur en länk (watch, youtu.be, shorts, embed, live) eller ett rent id. */
export function videoIdFromLink(input: string): string | null {
  const text = input.trim()
  if (VIDEO_ID.test(text)) return text
  let url: URL
  try { url = new URL(/^https?:\/\//i.test(text) ? text : `https://${text}`) } catch { return null }
  const host = url.hostname.toLowerCase()
  let id: string | null | undefined = null
  if (host === 'youtu.be') id = url.pathname.split('/').filter(Boolean)[0]
  else if (YT_HOSTS.has(host)) {
    const parts = url.pathname.split('/').filter(Boolean)
    if (parts[0] === 'watch') id = url.searchParams.get('v')
    else if (parts[0] === 'shorts' || parts[0] === 'embed' || parts[0] === 'live' || parts[0] === 'v') id = parts[1]
  }
  return id && VIDEO_ID.test(id) ? id : null
}

export function embedUrl(videoId: string, pageOrigin: string, startSec?: number): string {
  const q = new URLSearchParams({
    enablejsapi: '1',
    controls: '0',
    autoplay: '1',
    playsinline: '1',
    rel: '0',
    modestbranding: '1',
    iv_load_policy: '3',
    disablekb: '1',
    fs: '0',
  })
  // Bara en webb-origin: en sida på tauri:// eller file:// har ingen som YouTube godtar,
  // och en felaktig `origin` får spelaren att vägra svara.
  if (/^https?:\/\//.test(pageOrigin)) q.set('origin', pageOrigin)
  if (startSec && startSec > 1) q.set('start', String(Math.floor(startSec)))
  return `${YT_ORIGIN}/embed/${encodeURIComponent(videoId)}?${q.toString()}`
}

export type YtStatus = 'loading' | 'playing' | 'paused' | 'buffering' | 'ended' | 'error'
export interface YtState {
  positionSec: number
  durationSec: number
  status: YtStatus
  title: string
  author: string
}

const STATUS: Record<number, YtStatus> = { [-1]: 'loading', 0: 'ended', 1: 'playing', 2: 'paused', 3: 'buffering', 5: 'paused' }

export interface YtController {
  /** Börja lyssna och säg till spelaren att vi finns. */
  connect(): void
  play(): void
  pause(): void
  seek(sec: number): void
  dispose(): void
}

export function createYtController(deps: { frameWindow: () => Window | null; host?: Window; onState: (s: YtState) => void }): YtController {
  const host = deps.host ?? window
  let state: YtState = { positionSec: 0, durationSec: 0, status: 'loading', title: '', author: '' }
  let alive = false
  let answered = false
  let hello: ReturnType<typeof setInterval> | null = null

  const send = (message: Record<string, unknown>) => {
    if (!alive) return
    // Bara till spelarens egen origin: ingen annan sida i ramen får kommandona.
    try { deps.frameWindow()?.postMessage(JSON.stringify(message), YT_ORIGIN) } catch { /* ramen är inte laddad än */ }
  }
  const stopHello = () => { if (hello) { clearInterval(hello); hello = null } }

  const onMessage = (e: MessageEvent) => {
    if (!alive || e.origin !== YT_ORIGIN || e.source !== deps.frameWindow()) return
    let data: { event?: unknown; info?: Record<string, unknown> | null }
    try { data = typeof e.data === 'string' ? JSON.parse(e.data) : e.data } catch { return }
    if (!data || typeof data !== 'object') return
    // Borttagen, privat eller ej inbäddningsbar video: spelaren säger onError
    // (2, 5, 100, 101, 150) och ingenting mer. Utan detta stod ramen på "laddar".
    if (data.event === 'onError') {
      answered = true
      stopHello()
      state = { ...state, status: 'error' }
      deps.onState(state)
      return
    }
    if (data.event !== 'onReady' && data.event !== 'initialDelivery' && data.event !== 'infoDelivery') return
    answered = true
    stopHello()
    const info = data.info
    if (!info || typeof info !== 'object') return
    const next = { ...state }
    if (typeof info.currentTime === 'number') next.positionSec = info.currentTime
    if (typeof info.duration === 'number' && info.duration > 0) next.durationSec = info.duration
    if (typeof info.playerState === 'number' && STATUS[info.playerState]) next.status = STATUS[info.playerState]!
    const video = info.videoData as { title?: unknown; author?: unknown } | undefined
    if (video && typeof video.title === 'string' && video.title) next.title = video.title
    if (video && typeof video.author === 'string' && video.author) next.author = video.author
    state = next
    deps.onState(state)
  }

  const command = (func: string, args: unknown[] = []) => send({ event: 'command', func, args })

  return {
    connect() {
      if (alive) return
      alive = true
      host.addEventListener('message', onMessage)
      const sayHello = () => send({ event: 'listening', id: HELLO_ID, channel: 'widget' })
      sayHello()
      // Ramen kan ladda efter oss: upprepa tills spelaren svarat.
      hello = setInterval(() => { if (answered) stopHello(); else sayHello() }, HELLO_EVERY_MS)
    },
    play: () => command('playVideo'),
    pause: () => command('pauseVideo'),
    seek(sec) {
      if (!alive) return
      const to = Math.max(0, state.durationSec > 0 ? Math.min(sec, state.durationSec) : sec)
      command('seekTo', [to, true])
      // Positionen flyttas direkt: nästa rapport från spelaren kommer först om en stund.
      state = { ...state, positionSec: to }
      deps.onState(state)
    },
    dispose() {
      stopHello()
      if (alive) host.removeEventListener('message', onMessage)
      alive = false
    },
  }
}
