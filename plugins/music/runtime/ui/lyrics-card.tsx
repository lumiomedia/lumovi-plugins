import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { usePlayerField } from '../player/engine'
import { clientFor, listSources } from '../sources/source-store'
import { activeLine } from '../lyrics/lrc'
import { getLyricsNudge, loadLyrics, type Lyrics } from '../lyrics/lyrics-source'
import { coverUrl, tvSize, type Platform } from './cover'
import { useAsync } from './use-async'

/** Låtens text (källans eller lrclib), samma väg som Spelas nu. */
export function useTrackLyrics(track: Track | null): Lyrics | null {
  const load = useAsync<Lyrics | null>(async () => {
    if (!track) return null
    const src = listSources().find((s) => s.id === track.sourceId)
    return loadLyrics(track, { server: async () => (src ? clientFor(src).lyrics(track.id) : null) })
  }, [track?.sourceId, track?.id])
  return load.data ?? null
}

/**
 * Raderna runt den som sjungs: `before` före och `after` efter. Bara den här
 * kroken följer positionen. Osynkad text: de första raderna, ingen markerad.
 */
export function useLyricWindow(track: Track | null, lyrics: Lyrics | null, before: number, after: number): { lines: string[]; current: number } | null {
  const positionSec = usePlayerField((s) => s.positionSec)
  if (!track || !lyrics || lyrics.kind === 'none') return null
  if (lyrics.kind === 'plain') {
    const lines = lyrics.lines.filter((l) => l.trim()).slice(0, before + after + 1)
    return lines.length ? { lines, current: -1 } : null
  }
  const all = lyrics.lines
  const idx = Math.max(0, activeLine(all, positionSec, getLyricsNudge(track)))
  const from = Math.max(0, idx - before)
  const lines = all.slice(from, idx + after + 1).map((l) => l.text || '♪')
  return { lines, current: idx - from }
}

/**
 * TEXTKORTET på albumsidan (skärm 9): suddig omslagsfärg bakom, fem rader
 * runt den aktuella, "Öppna i helskärm". Visas när låten som spelas hör till
 * sidan och har text.
 */
export function LyricsCard({ track, platform, onOpen, fill = false }: { track: Track; platform: Platform; onOpen(): void; /** Skrivbordet: kortet går hela vägen bredvid låtlistan och visar raderna som kommer (Jerry 2026-12-14). */ fill?: boolean }) {
  const { mt } = useMusicText()
  const lyrics = useTrackLyrics(track)
  const win = useLyricWindow(track, lyrics, 2, fill ? 40 : 2)
  if (!win) return null
  const tv = platform === 'tv'
  const bg = coverUrl(track.sourceId, track.coverId, tv ? 24 : 64)
  return (
    <div data-testid="music-lyrics-card" data-fill={fill ? '1' : undefined} {...station(onOpen, undefined, { 'aria-label': mt('openFullscreen') })}
      // clip-path: WebKit klipper inte det suddade bakgrundslagret med bara
      // overflow + border-radius — hörnen stack ut fyrkantiga bakom rundningen.
      style={{ position: 'relative', overflow: 'hidden', borderRadius: 20, clipPath: 'inset(0 round 20px)', border: `1px solid ${TV.lineCard}`, padding: tv ? 28 : 24, cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: tv ? 14 : 12, boxSizing: 'border-box', ...(fill ? { height: '100%' } : null) }}>
      {bg ? <div aria-hidden="true" style={{ position: 'absolute', inset: tv ? 0 : -40, backgroundImage: `url("${bg}")`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.55, ...(tv ? null : { filter: 'blur(40px) saturate(130%)' }) }} /> : null}
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(10,10,12,0.55)' }} />
      <div style={{ position: 'relative', display: 'flex', justifyContent: 'space-between', gap: 12, fontSize: tvSize(platform, 11, 11, 17), fontWeight: 700, letterSpacing: platform === 'desktop' ? '0.14em' : '0.12em' }}>
        <span>{mt('lyrics').toUpperCase()}</span>
        <span style={{ color: TV.dim, letterSpacing: 0, fontWeight: 500, overflowWrap: 'anywhere', textAlign: 'right' }}>{track.title}</span>
      </div>
      <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: tv ? 12 : 10, ...(fill ? { flex: 1, minHeight: 0, overflow: 'hidden', WebkitMaskImage: 'linear-gradient(#000 calc(100% - 48px), transparent)', maskImage: 'linear-gradient(#000 calc(100% - 48px), transparent)' } : null) }}>
        {win.lines.map((line, i) => (
          <div key={i} style={{ fontSize: tvSize(platform, 15, i === win.current ? 18 : 15, 25), fontWeight: 700, lineHeight: 1.3, color: i === win.current ? '#fff' : 'rgba(255,255,255,0.45)', overflowWrap: 'anywhere' }}>{line}</div>
        ))}
      </div>
      <div style={{ position: 'relative', fontSize: tvSize(platform, 13, 13, 19), fontWeight: 600, color: TV.text }}>{mt('openFullscreen')}</div>
    </div>
  )
}
