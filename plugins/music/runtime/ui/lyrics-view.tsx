import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { usePlayerField } from '../player/engine'
import { listSources, clientFor } from '../sources/source-store'
import { activeLine } from '../lyrics/lrc'
import { getLyricsNudge, loadLyrics, setLyricsNudge, type Lyrics } from '../lyrics/lyrics-source'
import { tvSize, type Platform } from './cover'
import { useAsync } from './use-async'

const NUDGE_STEP_SEC = 0.5

/**
 * Låttexten i Spelas nu (skärm 11). Synkad text: raden som sjungs är stor och
 * fet, övriga dämpade, och listan glider så att den står mitt i rutan.
 * Osynkad text visas som den är. Bara den här komponenten följer positionen —
 * resten av Spelas nu ritas inte om fyra gånger i sekunden (Mi Box).
 */
export function LyricsView({ track, platform }: { track: Track; platform: Platform }) {
  const { mt } = useMusicText()
  const load = useAsync<Lyrics>(() => {
    const src = listSources().find((s) => s.id === track.sourceId)
    return loadLyrics(track, { server: async () => (src ? clientFor(src).lyrics(track.id) : null) })
  }, [track.sourceId, track.id])
  const lyrics = load.data
  const phone = platform === 'phone'
  const note = (text: string) => <div data-testid="music-lyrics" style={{ color: TV.dim, fontSize: tvSize(platform, 15, 14, 23), padding: phone ? 8 : 16 }}>{text}</div>

  if (!lyrics) return note(mt('lyricsLoading'))
  if (lyrics.kind === 'none') return note(mt('lyricsNone'))
  const source = lyrics.source === 'server' ? mt('lyricsFromServer') : mt('lyricsFromLrclib')
  if (lyrics.kind === 'plain') return <PlainLyrics lines={lyrics.lines} platform={platform} source={source} />
  return <SyncedLyrics key={`${track.sourceId}:${track.id}`} track={track} lines={lyrics.lines} platform={platform} source={source} />
}

function SyncedLyrics({ track, lines, platform, source }: { track: Track; lines: Extract<Lyrics, { kind: 'synced' }>['lines']; platform: Platform; source: string }) {
  const { mt } = useMusicText()
  const positionSec = usePlayerField((s) => s.positionSec)
  const [nudge, setNudge] = useState(() => getLyricsNudge(track))
  const index = activeLine(lines, positionSec, nudge)
  const boxRef = useRef<HTMLDivElement | null>(null)
  const listRef = useRef<HTMLDivElement | null>(null)
  const [shift, setShift] = useState(0)
  // Den sjungna raden mitt i rutan. Transform, inte scrollTop: billig på TV
  // och ingen fokusflytt.
  useLayoutEffect(() => {
    const box = boxRef.current
    const row = listRef.current?.children[Math.max(0, index)] as HTMLElement | undefined
    if (!box || !row) return
    setShift(Math.round(box.clientHeight / 2 - (row.offsetTop + row.offsetHeight / 2)))
  }, [index, lines])
  // Rutan kan byta höjd (kön öppnas, fönstret ändras).
  useEffect(() => {
    const box = boxRef.current
    if (!box || typeof ResizeObserver === 'undefined') return
    const observer = new ResizeObserver(() => {
      const row = listRef.current?.children[Math.max(0, index)] as HTMLElement | undefined
      if (row) setShift(Math.round(box.clientHeight / 2 - (row.offsetTop + row.offsetHeight / 2)))
    })
    observer.observe(box)
    return () => observer.disconnect()
  }, [index])

  const move = (delta: number) => {
    const next = Math.round((nudge + delta) * 10) / 10
    setLyricsNudge(track, next)
    setNudge(getLyricsNudge(track))
  }
  const big = tvSize(platform, 22, 26, 40)
  const small = tvSize(platform, 17, 18, 28)
  const tv = platform === 'tv'
  const step = (label: string, testId: string, delta: number) => (
    <div {...station(() => move(delta), undefined, { 'data-testid': testId })}
      style={{ minHeight: tv ? 56 : 40, padding: tv ? '8px 26px' : '6px 14px', borderRadius: 999, background: TV.s10, fontSize: tvSize(platform, 13, 14, 21), fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>
      {label}
    </div>
  )
  const shown = `${nudge > 0 ? '+' : ''}${nudge.toFixed(1)}`

  return (
    <div data-testid="music-lyrics" style={{ display: 'flex', flexDirection: 'column', gap: tv ? 16 : 10, minHeight: 0, height: '100%', width: '100%' }}>
      <div ref={boxRef} style={{ flex: 1, minHeight: 0, overflow: 'hidden', position: 'relative', WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 18%, #000 82%, transparent 100%)', maskImage: 'linear-gradient(180deg, transparent 0%, #000 18%, #000 82%, transparent 100%)' }}>
        <div ref={listRef} style={{ display: 'flex', flexDirection: 'column', gap: tv ? 18 : 12, transform: `translateY(${shift}px)`, transition: 'transform 320ms ease' }}>
          {lines.map((line, i) => {
            const on = i === index
            return (
              <div
                key={i}
                {...(on ? { 'data-lyric-active': '' } : {})}
                style={{ fontSize: on ? big : small, fontWeight: on ? 700 : 500, opacity: on ? 1 : 0.45, lineHeight: 1.2, overflowWrap: 'anywhere', minHeight: small, transition: 'opacity 200ms ease' }}
              >
                {line.text || '♪'}
              </div>
            )
          })}
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', gap: tv ? 12 : 8, flexWrap: 'wrap' }}>
        {step(mt('lyricsEarlier'), 'music-lyrics-earlier', -NUDGE_STEP_SEC)}
        {step(mt('lyricsLater'), 'music-lyrics-later', NUDGE_STEP_SEC)}
        <span data-testid="music-lyrics-timing" style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.dim, fontVariantNumeric: 'tabular-nums' }}>{mt('lyricsTiming', { value: shown })}</span>
        <span style={{ marginLeft: 'auto', fontSize: tvSize(platform, 12, 12, 19), color: TV.dim }}>{source}</span>
      </div>
    </div>
  )
}

function PlainLyrics({ lines, platform, source }: { lines: string[]; platform: Platform; source: string }) {
  const tv = platform === 'tv'
  const boxRef = useRef<HTMLDivElement | null>(null)
  // TV: rutan är en station — Upp/Ned rullar texten, fokus står kvar.
  const onKeyDown = (e: { key: string; preventDefault(): void; stopPropagation(): void }) => {
    if (e.key !== 'ArrowUp' && e.key !== 'ArrowDown') return
    const box = boxRef.current
    if (!box) return
    const max = box.scrollHeight - box.clientHeight
    const next = Math.max(0, Math.min(max, box.scrollTop + (e.key === 'ArrowDown' ? 160 : -160)))
    // Vid kanten släpps tangenten, så fokus kan lämna rutan.
    if (next === box.scrollTop) return
    e.preventDefault()
    e.stopPropagation()
    box.scrollTop = next
  }
  return (
    <div data-testid="music-lyrics" style={{ display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0, height: '100%', width: '100%' }}>
      <div ref={boxRef} {...(tv ? { 'data-f': '', tabIndex: 0, onKeyDown } : null)} style={{ flex: 1, minHeight: 0, overflowY: 'auto', borderRadius: 12, display: 'flex', flexDirection: 'column', gap: tv ? 12 : 8, paddingRight: 8 }}>
        {lines.map((line, i) => (
          // flexShrink 0: i en rullande flexkolumn kläms raderna annars ihop till minHeight, och en
          // rad som bryts på två hamnar ovanpå nästa (Jerry 2026-12-16: "ligger det text på text här?").
          <div key={i} data-lyric-line="" style={{ flexShrink: 0, fontSize: tvSize(platform, 17, 18, 28), lineHeight: 1.3, overflowWrap: 'anywhere', minHeight: tvSize(platform, 12, 14, 18) }}>{line}</div>
        ))}
      </div>
      <span style={{ alignSelf: 'flex-end', fontSize: tvSize(platform, 12, 12, 19), color: TV.dim }}>{source}</span>
    </div>
  )
}
