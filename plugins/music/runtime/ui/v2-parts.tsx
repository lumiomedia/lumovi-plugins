import { MUSIC_ACC_TEXT } from './accent'
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { getTvGlassMenu, type TvGlassMenuAction, type TvGlassMenuTarget } from '@/lib/plugin-sdk'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { MobileSheet } from '../../../_shared/tv-kit/mobile/mobile-sheet'
import type { Track } from '../model'
import { musicPlayer, usePlayerField } from '../player/engine'
import { loadWaveform } from '../player/waveform'
import { useMusicText } from '../music-strings'
import type { Platform } from './cover'

/** "FLAC 16/44,1", "MP3 320", "FLAC" — eller tomt när källan inte vet. */
export function formatLabel(t: Track, lang: string): string {
  const fmt = (t.suffix ?? '').toUpperCase()
  if (!fmt) return ''
  if (t.bitDepth && t.sampleRate) {
    const khz = (t.sampleRate / 1000).toLocaleString(lang, { maximumFractionDigits: 1 })
    return `${fmt} ${t.bitDepth}/${khz}`
  }
  if (t.bitRate && !/^(flac|alac|wav|aiff?|ape|wv|dsf|dff)$/i.test(fmt)) return `${fmt} ${t.bitRate}`
  return fmt
}

/** "312 MB" / "1,5 GB"; tomt utan storlek. */
export function sizeLabel(bytes: number, lang: string): string {
  if (!bytes || bytes <= 0) return ''
  if (bytes < 1e9) return `${Math.max(1, Math.round(bytes / 1e6)).toLocaleString(lang)} MB`
  return `${(bytes / 1e9).toLocaleString(lang, { maximumFractionDigits: 1 })} GB`
}

export function HeartIcon({ on, size = 22 }: { on: boolean; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" fill={on ? 'currentColor' : 'none'} stroke="currentColor" strokeWidth={1.8} strokeLinejoin="round">
      <path d="M12 20.3s-7.6-4.6-7.6-10.1A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.6 2.8c0 5.5-7.6 10.1-7.6 10.1z" />
    </svg>
  )
}

/** Rund knapp med ikon; `active` = accentton (blanda/upprepa på, hjärta fyllt). */
export function RoundButton({ children, onPress, label, testId, size, active = false, solid = false, init = false, style }: {
  children: ReactNode; onPress(el: HTMLElement | null): void; label: string; testId: string; size: number; active?: boolean; solid?: boolean; init?: boolean; style?: CSSProperties
}) {
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <div ref={ref} {...station(() => onPress(ref.current), undefined, { 'data-testid': testId, 'aria-label': label, ...(init ? { 'data-init': '' } : {}) })}
      style={{ width: size, height: size, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, position: 'relative',
        background: solid ? '#fff' : active ? TV.accMix(32) : TV.s10, color: solid ? '#000' : active ? MUSIC_ACC_TEXT : TV.text, ...style }}>
      {children}
    </div>
  )
}

/** Pill med ikon och text (Sömntimer, Övergång, Spela på). */
export function ChipButton({ icon, label, onPress, testId, active = false, platform, grow = true }: { icon?: ReactNode; label: string; onPress(el: HTMLElement | null): void; testId: string; active?: boolean; platform: Platform; grow?: boolean }) {
  const tv = platform === 'tv'
  // Telefon: chipsen delar raden med knapparna bredvid; en lång etikett
  // (fr "Minuterie de sommeil") kortas hellre än att raden bryts.
  const phone = platform === 'phone'
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <div ref={ref} {...station(() => onPress(ref.current), undefined, { 'data-testid': testId, 'aria-label': label })}
      style={{ minHeight: tv ? 56 : phone ? 44 : 40, boxSizing: 'border-box', padding: tv ? '8px 22px' : phone ? '8px 10px' : '6px 16px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: phone ? 6 : 8, cursor: 'pointer',
        ...(phone && grow ? { flex: '1 1 0px', minWidth: 0 } : {}),
        background: active ? TV.accMix(32) : TV.s10, color: active ? MUSIC_ACC_TEXT : TV.text, fontSize: tv ? 21 : phone ? 15 : 14, fontWeight: 600, lineHeight: 1.2, textAlign: 'center' }}>
      {icon}
      {phone ? <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span> : label}
    </div>
  )
}

/** Val i en glasmeny ovanför knappen (TV/skrivbord) eller ett bottenark (telefon). */
export function useChoiceMenu(platform: Platform, pushLayer: (close: () => void) => () => void) {
  const [menu, setMenu] = useState<{ title: string; element: HTMLElement | null; actions: TvGlassMenuAction[] } | null>(null)
  const cancelLabel = useMusicText().mt('cancel')
  const open = (title: string, element: HTMLElement | null, actions: TvGlassMenuAction[]) => setMenu({ title, element, actions })
  const GlassMenu = getTvGlassMenu()
  const node = menu && platform === 'phone' ? (
    <MobileSheet title={menu.title} items={menu.actions} onClose={() => setMenu(null)} pushLayer={pushLayer} cancelLabel={cancelLabel} testId="music-choice-sheet" />
  ) : menu && GlassMenu && menu.element ? (
    <GlassMenu target={{ title: menu.title, element: menu.element, actions: menu.actions } satisfies TvGlassMenuTarget} onClose={() => setMenu(null)} />
  ) : null
  return { open, node }
}

/** Markera det valda alternativet i en meny som bara har text. */
export const checked = (label: string, on: boolean) => (on ? `✓ ${label}` : label)

const EVEN = (n: number) => Array.from({ length: n }, () => 0.5)

/**
 * VÅGFORMEN (skärm 10, 13) i stället för tidslinjen. Spelad del vit (eller
 * accent i mini-spelaren), resten 22 %. Klick spolar; på TV och med fokus
 * spolar vänster/höger 10 s. TV avkodar inget (Mi Box): jämna staplar.
 */
export function Waveform({ track, bars, platform, height, accent = false, testId = 'music-waveform' }: { track: Track; bars: number; platform: Platform; height: number; accent?: boolean; testId?: string }) {
  const { mt } = useMusicText()
  const positionSec = usePlayerField((s) => s.positionSec)
  const durationSec = usePlayerField((s) => s.durationSec)
  const [peaks, setPeaks] = useState<number[] | null>(null)
  useEffect(() => {
    setPeaks(null)
    if (platform === 'tv') return
    let live = true
    void loadWaveform(track, bars).then((p) => { if (live) setPeaks(p) })
    return () => { live = false }
  }, [track.sourceId, track.id, bars, platform]) // eslint-disable-line react-hooks/exhaustive-deps
  const total = durationSec || track.durationSec || 0
  const progress = total > 0 ? Math.min(1, positionSec / total) : 0
  const values = peaks ?? EVEN(bars)
  const played = accent ? TV.acc : '#fff'
  const gap = bars > 90 ? 3 : 2
  return (
    <div
      data-testid={testId}
      data-f=""
      tabIndex={0}
      role="slider"
      aria-label={mt('seek')}
      aria-valuemin={0}
      aria-valuemax={Math.round(total)}
      aria-valuenow={Math.round(positionSec)}
      data-waveform={peaks ? 'peaks' : 'even'}
      onKeyDown={(e) => {
        if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
        e.preventDefault(); e.stopPropagation()
        musicPlayer.seek(Math.max(0, positionSec + (e.key === 'ArrowRight' ? 10 : -10)))
      }}
      onClick={(e) => {
        const r = e.currentTarget.getBoundingClientRect()
        if (r.width > 0 && total > 0) musicPlayer.seek(((e.clientX - r.left) / r.width) * total)
      }}
      style={{ height, display: 'flex', alignItems: 'center', gap, cursor: 'pointer', borderRadius: 8, width: '100%' }}
    >
      {values.map((v, i) => (
        <div key={i} style={{ flex: 1, minWidth: 1, height: `${Math.round(Math.max(0.08, v) * 100)}%`, borderRadius: 3, background: (i + 0.5) / values.length <= progress ? played : 'rgba(255,255,255,0.22)' }} />
      ))}
    </div>
  )
}
