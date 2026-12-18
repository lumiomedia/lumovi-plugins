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

export interface WidgetState { active: boolean; title: string; artist: string; playing: boolean; coverUrl: string | null; /** Låtens läge, 0–1 (minispelarens linje). */ progress: number; /** Appens accentfärg som #rrggbb. */ accent: string | null }

/** Linjen i widgeten flyttas högst så här ofta medan tiden tickar: varje anrop ritar om widgeten. */
export const PROGRESS_PUSH_MS = 5000

const NOTHING: WidgetState = { active: false, title: '', artist: '', playing: false, coverUrl: null, progress: 0, accent: null }

/** Appens `--accent-500` ("59 130 246") som #rrggbb; allt annat ger null och widgetens förvalda färg. */
export function accentHex(triplet: string | null | undefined): string | null {
  const parts = (triplet ?? '').trim().split(/[\s,]+/).filter(Boolean)
  if (parts.length !== 3) return null
  const n = parts.map((x) => (/^\d{1,3}$/.test(x) ? Number(x) : -1))
  if (n.some((v) => v < 0 || v > 255)) return null
  return `#${n.map((v) => v.toString(16).padStart(2, '0')).join('')}`
}

function appAccent(): string {
  try { return getComputedStyle(document.documentElement).getPropertyValue('--accent-500') } catch { return '' }
}

export function widgetStateOf(track: Track | null, playing: boolean, origin: string, more: { positionSec?: number; durationSec?: number; accent?: string } = {}): WidgetState {
  if (!track) return { ...NOTHING }
  const cover = coverFor(track, 160)
  // Bara appens egen proxy (relativ adress); en källa som ger en adress utifrån får ingen bild i widgeten.
  const coverUrl = cover && cover.startsWith('/api/music/') ? `${origin}${cover}` : null
  const total = more.durationSec || track.durationSec || 0
  const progress = total > 0 ? Math.round(Math.min(1, Math.max(0, (more.positionSec ?? 0) / total)) * 1000) / 1000 : 0
  return { active: true, title: track.title, artist: track.artist, playing, coverUrl, progress, accent: accentHex(more.accent) }
}

type Post = (state: WidgetState) => Promise<unknown>

const nativePost: Post = (state) => fetch('/api/daily-poster', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ cmd: 'musicWidgetSync', ...state }) })

export function isAndroidHost(): boolean {
  return typeof document !== 'undefined' && document.documentElement.hasAttribute('data-android')
}

/** Koppla Musik till widgeten. Returnerar avstängaren (pluginet stängs av). */
export function mountMusicWidget(post: Post = nativePost, enabled: boolean = isAndroidHost(), now: () => number = Date.now): () => void {
  if (!enabled || typeof window === 'undefined') return () => {}
  let last = ''
  let lastProgress = -1
  let lastAt = 0
  // Accentfärgen läses högst var femte sekund: getComputedStyle på <html> vid varje tidstick tvingade fram
  // en stilberäkning av hela sidan fyra gånger i sekunden medan musiken spelade (Mi Box S 2026-12-18).
  let accent = ''
  let accentAt = -Infinity
  const push = () => {
    const s = getPlayerSnapshot()
    if (now() - accentAt >= PROGRESS_PUSH_MS) { accent = appAccent(); accentAt = now() }
    const state = widgetStateOf(s.queue.current, s.playing, window.location.origin, { positionSec: s.positionSec, durationSec: s.durationSec, accent })
    // Låt, artist, spelläge, omslag och färg skickas genast. Tiden tickar hela tiden: linjen flyttas högst var femte sekund.
    const signature = JSON.stringify({ ...state, progress: 0 })
    if (signature === last) {
      if (state.progress === lastProgress || now() - lastAt < PROGRESS_PUSH_MS) return
    }
    last = signature
    lastProgress = state.progress
    lastAt = now()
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
    void post({ ...NOTHING }).catch(() => {})
  }
}
