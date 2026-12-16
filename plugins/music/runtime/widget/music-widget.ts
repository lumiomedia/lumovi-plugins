import type { Track } from '../model'
import { coverFor, getPlayerSnapshot, musicPlayer, onPlayerChanged } from '../player/engine'

/**
 * HEMSKÄRMSWIDGETEN PÅ ANDROID (Jerry 2026-12-16: "widget på start som är
 * exakt som minispelaren, med x"). Widgeten är inbyggd Android-kod i appen
 * (src-tauri/android-player/…/musicwidget); den här filen är Musiks halva:
 *
 *  - läget UT: låt, artist, spelar/pausad och omslagets adress skickas till
 *    appen varje gång något av dem ändras, genom samma brygga som appens
 *    andra widgetar (POST /api/daily-poster, kommando `musicWidgetSync`);
 *  - knapparna IN: appen skickar händelsen 'lumio-music-widget' med
 *    'prev' | 'toggle' | 'next' | 'close' i webbvyn.
 *
 * Bara på Android (`<html data-android>`): på datorn finns ingen widget, och
 * anropet hade bara varit brus. Omslaget lämnas som en adress till appens
 * egen lokala musikproxy — inga inloggningsuppgifter lämnar webbvyn.
 */
export const MUSIC_WIDGET_EVENT = 'lumio-music-widget'

export interface WidgetState { active: boolean; title: string; artist: string; playing: boolean; coverUrl: string | null }

export function widgetStateOf(track: Track | null, playing: boolean, origin: string): WidgetState {
  if (!track) return { active: false, title: '', artist: '', playing: false, coverUrl: null }
  const cover = coverFor(track, 160)
  // Bara appens egen proxy (relativ adress); en källa som ger en adress utifrån får ingen bild i widgeten.
  const coverUrl = cover && cover.startsWith('/api/music/') ? `${origin}${cover}` : null
  return { active: true, title: track.title, artist: track.artist, playing, coverUrl }
}

type Post = (state: WidgetState) => Promise<unknown>

const nativePost: Post = (state) => fetch('/api/daily-poster', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'musicWidgetSync', ...state }) })

export function isAndroidHost(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute('data-android')
}

/** Koppla Musik till widgeten. Returnerar avstängaren (pluginet stängs av). */
export function mountMusicWidget(post: Post = nativePost, enabled: boolean = isAndroidHost()): () => void {
  if (!enabled || typeof window === 'undefined') return () => {}
  let last = ''
  const push = () => {
    const s = getPlayerSnapshot()
    const state = widgetStateOf(s.queue.current, s.playing, window.location.origin)
    const signature = JSON.stringify(state)
    if (signature === last) return
    last = signature
    // En äldre app utan widgeten svarar med ett fel: då finns ingen widget att rita.
    void post(state).catch(() => {})
  }
  const onButton = (e: Event) => {
    const action = (e as CustomEvent<unknown>).detail
    if (action === 'prev') musicPlayer.prev()
    else if (action === 'next') musicPlayer.next()
    else if (action === 'toggle') musicPlayer.toggle()
    else if (action === 'close') musicPlayer.stop()
  }
  window.addEventListener(MUSIC_WIDGET_EVENT, onButton)
  const off = onPlayerChanged(push)
  push()
  return () => {
    off()
    window.removeEventListener(MUSIC_WIDGET_EVENT, onButton)
    // Pluginet stängs av: widgeten ska inte stå kvar med en låt som inte längre finns.
    void post({ active: false, title: '', artist: '', playing: false, coverUrl: null }).catch(() => {})
  }
}
