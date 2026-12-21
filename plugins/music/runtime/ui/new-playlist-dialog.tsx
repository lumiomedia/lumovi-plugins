import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useTvTextGate } from '../../../_shared/tv-kit/tv-text-gate'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { createLocalPlaylist } from '../playlists/local-playlists'
import { tvSize, type Platform } from './cover'
import { showMusicToast } from './toast'
import { MUSIC_GLASS } from './glass-menu'

/**
 * NAMNET PÅ EN NY SPELLISTA (Jerry 2026-12-17: "fick ej välja namn, vill
 * kunna sätta namn"). "Ny spellista" i Lägg-i-spellista-listan öppnar en ruta
 * med namnfältet ifyllt med låtens eller albumets namn; Spara skapar listan
 * med låtarna, Avbryt (eller Bakåt) stänger utan att skapa något.
 */
export function useNewPlaylistDialog(platform: Platform) {
  const [pending, setPending] = useState<{ songs: Track[]; name: string } | null>(null)
  const ask = (songs: Track[], name: string) => setPending({ songs, name })
  const node = pending && typeof document !== 'undefined'
    ? createPortal(<NameDialog platform={platform} initial={pending.name} onCancel={() => setPending(null)} onSave={(name) => {
        const title = name.trim()
        if (!title) return
        if (createLocalPlaylist(title, pending.songs)) showMusicToast(`${title} ✓`)
        setPending(null)
      }} />, document.body)
    : null
  return { ask, node }
}

function NameDialog({ platform, initial, onSave, onCancel }: { platform: Platform; initial: string; onSave(name: string): void; onCancel(): void }) {
  const { mt } = useMusicText()
  const tv = platform === 'tv'
  const gate = useTvTextGate(tv)
  const [name, setName] = useState(initial)
  const ref = useRef<HTMLInputElement | null>(null)
  useEffect(() => {
    const el = (gate.ref as { current: HTMLInputElement | null }).current ?? ref.current
    el?.focus({ preventScroll: true })
    if (!tv) el?.select()
  }, []) // eslint-disable-line react-hooks/exhaustive-deps
  const pill = (label: string, testId: string, run: () => void, accent = false) => (
    <div {...station(run, undefined, { 'data-testid': testId })}
      style={{ minHeight: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', padding: tv ? '0 26px' : '0 18px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', cursor: 'pointer', fontWeight: 600, fontSize: tvSize(platform, 15, 14, 21), background: accent ? '#fff' : TV.s12, color: accent ? '#000' : TV.text }}>{label}</div>
  )
  return (
    <div data-testid="music-new-playlist-dialog" data-panel-root="" role="dialog" aria-label={mt('newPlaylistFrom')}
      onKeyDown={(e) => { if (e.key === 'Escape' || e.key === 'GoBack' || e.key === 'BrowserBack') { e.preventDefault(); e.stopPropagation(); onCancel() } }}
      style={{ position: 'fixed', inset: 0, zIndex: 120, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'rgba(0,0,0,0.35)' }}>
      <div data-testid="music-new-playlist-box" style={{ width: tv ? 640 : 420, maxWidth: 'calc(100vw - 32px)', boxSizing: 'border-box', padding: tv ? 32 : 22, borderRadius: 22, ...MUSIC_GLASS, display: 'flex', flexDirection: 'column', gap: tv ? 20 : 14, color: TV.text, fontFamily: TV.font }}>
        <div style={{ fontSize: tvSize(platform, 18, 17, 26), fontWeight: 700 }}>{mt('newPlaylistFrom')}</div>
        <input data-testid="music-new-playlist-name" data-f="" data-init="" {...gate} ref={(el) => { ref.current = el; (gate.ref as { current: HTMLInputElement | null }).current = el }} aria-label={mt('playlistName')} value={name}
          onChange={(e) => setName(e.target.value)}
          onKeyDown={(e) => { gate.onKeyDown?.(e); if (!tv && e.key === 'Enter') onSave(name) }}
          style={{ height: tvSize(platform, 44, 40, 64), boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: '0 18px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit', outline: 'none' }} />
        <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end' }}>
          {pill(mt('cancel'), 'music-new-playlist-cancel', onCancel)}
          {pill(mt('save'), 'music-new-playlist-save', () => onSave(name), true)}
        </div>
      </div>
    </div>
  )
}
