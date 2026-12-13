import { isAndroidTauriEnv, nativeSetNowPlaying, onHostMediaKey } from '@/lib/plugin-sdk'
import type { Track } from '../model'
import type { QueueState } from './queue'

/** Det kontrollerna behöver av motorn — inskickat, så att ingen importcykel uppstår. */
export interface MediaControlsDeps {
  toggle(): void
  pause(): void
  next(): void
  prev(): void
  seek(sec: number): void
  getSnapshot(): { queue: QueueState; playing: boolean }
  onChanged(cb: () => void): () => void
  coverFor(track: Track | null, size: number): string | null
  /** En video är öppen: då hör fjärrens och systemets knappar till den. */
  videoOpen(): boolean
}

type MediaKeyAction = 'playpause' | 'play' | 'pause' | 'stop' | 'rewind' | 'fastforward' | 'next' | 'previous'

/**
 * Systemets mediakontroller:
 * - `navigator.mediaSession` (låsskärm, macOS Spelas nu, tangentbordets
 *   medietangenter i webbvyn),
 * - värdens medietangenter via `onHostMediaKey` (Android TV-fjärrens
 *   knappar) — bara registrerad medan något ligger i kön, så att knappen
 *   annars går vidare till appens egna spelare,
 * - Androids notistitel via `nativeSetNowPlaying`.
 */
export function installMediaControls(player: MediaControlsDeps): () => void {
  const getPlayerSnapshot = player.getSnapshot
  const onPlayerChanged = player.onChanged
  const coverFor = player.coverFor
  if (typeof window === 'undefined') return () => {}
  const offs: Array<() => void> = []

  const onKey = (action: string) => {
    if (!getPlayerSnapshot().queue.current || player.videoOpen()) return
    switch (action as MediaKeyAction) {
      case 'playpause': player.toggle(); break
      case 'play': if (!getPlayerSnapshot().playing) player.toggle(); break
      case 'pause': case 'stop': player.pause(); break
      case 'next': case 'fastforward': player.next(); break
      case 'previous': case 'rewind': player.prev(); break
    }
  }
  let offKeys: (() => void) | null = null
  const syncKeys = () => {
    const queued = !!getPlayerSnapshot().queue.current
    if (queued && !offKeys) offKeys = onHostMediaKey(onKey)
    else if (!queued && offKeys) { offKeys(); offKeys = null }
  }
  syncKeys()
  offs.push(onPlayerChanged(syncKeys))
  offs.push(() => { offKeys?.(); offKeys = null })

  const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined
  if (session) {
    const handlers: Array<[MediaSessionAction, MediaSessionActionHandler]> = [
      ['play', () => { if (!getPlayerSnapshot().playing && !player.videoOpen()) player.toggle() }],
      ['pause', () => player.pause()],
      ['nexttrack', () => player.next()],
      ['previoustrack', () => player.prev()],
      ['seekto', (d) => { if (typeof d.seekTime === 'number') player.seek(d.seekTime) }],
    ]
    for (const [action, handler] of handlers) {
      try { session.setActionHandler(action, handler) } catch { /* stöds inte här */ }
    }
    offs.push(() => { for (const [action] of handlers) { try { session.setActionHandler(action, null) } catch { /* */ } } })
  }

  let lastId: string | null = null
  offs.push(onPlayerChanged(() => {
    const { queue, playing } = getPlayerSnapshot()
    const t = queue.current
    if (session) {
      try { session.playbackState = t ? (playing ? 'playing' : 'paused') : 'none' } catch { /* */ }
    }
    const id = t ? `${t.sourceId}:${t.id}` : null
    if (id === lastId) return
    lastId = id
    if (session && typeof MediaMetadata !== 'undefined') {
      const art = coverFor(t, 512)
      session.metadata = t ? new MediaMetadata({ title: t.title, artist: t.artist, album: t.album, artwork: art ? [{ src: art, sizes: '512x512' }] : [] }) : null
    }
    if (t && isAndroidTauriEnv) void nativeSetNowPlaying(t.title, t.artist).catch(() => {})
  }))

  return () => { for (const off of offs) off() }
}
