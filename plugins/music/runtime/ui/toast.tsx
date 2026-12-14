import { useSyncExternalStore } from 'react'
import { TV } from '../../../_shared/tv-kit/tv-ui'

/** Glaspill överst i mitten, 2,2 s (handoffen: "Toast"). En åt gången. */
const SHOW_MS = 2200
let current: { id: number; text: string } | null = null
let seq = 0
let timer: ReturnType<typeof setTimeout> | null = null
const listeners = new Set<() => void>()
const notify = () => { for (const l of listeners) l() }

export function showMusicToast(text: string): void {
  current = { id: ++seq, text }
  if (timer) clearTimeout(timer)
  timer = setTimeout(() => { current = null; timer = null; notify() }, SHOW_MS)
  notify()
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb) } }
const read = () => current

export function MusicToast({ tv = false }: { tv?: boolean }) {
  const toast = useSyncExternalStore(subscribe, read, read)
  if (!toast) return null
  return (
    <div role="status" data-testid="music-toast" key={toast.id} style={{
      position: 'fixed', top: tv ? 40 : 24, left: '50%', transform: 'translateX(-50%)', zIndex: 90,
      background: TV.glass, border: `1px solid ${TV.lineStrong}`, borderRadius: 999, padding: tv ? '14px 28px' : '10px 22px',
      fontSize: tv ? 21 : 16, fontWeight: 600, color: TV.text, boxShadow: '0 24px 64px rgba(0,0,0,0.55)', animation: 'lumio-music-fade 160ms ease-out', pointerEvents: 'none',
    }}>
      {toast.text}
    </div>
  )
}
