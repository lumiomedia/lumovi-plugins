import { useEffect, useState } from 'react'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { Cover, type Platform, tvSize } from './cover'

/**
 * Kön (skärm 12). Välj en rad → Upp / Ned / Ta bort. Glaspanel till höger på
 * TV/skrivbord, ark underifrån med "Klar" på telefon.
 */
export function QueuePanel({ platform, onClose, docked = false }: { platform: Platform; onClose(): void; pushLayer: (close: () => void) => () => void; /** Skrivbord: en kolumn i Spelas nu (flikarna står ovanför), inte en panel över. */ docked?: boolean }) {
  const { mt } = useMusicText()
  // Bara kön: listan ska inte ritas om vid varje tidsuppdatering (Mi Box).
  const queue = usePlayerField((s) => s.queue)
  const [sel, setSel] = useState<number | null>(null)
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  // Valet följer med en flyttad rad och släpps när raden försvinner.
  useEffect(() => { if (sel !== null && sel >= queue.upNext.length) setSel(null) }, [sel, queue.upNext.length])

  const row = (t: Track, key: string, testId: string, selected: boolean, onPress?: () => void) => (
    <div key={key} {...(onPress ? station(onPress, undefined, { 'data-testid': testId }) : { 'data-testid': testId })}
      style={{ display: 'flex', alignItems: 'center', gap: tv ? 16 : 12, padding: tv ? 10 : 8, borderRadius: 12, border: `2px solid ${selected ? TV.acc : 'transparent'}`, cursor: onPress ? 'pointer' : 'default' }}>
      <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tv ? 64 : 52} radius={8} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: tvSize(platform, 15, 18, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
        <div style={{ fontSize: tvSize(platform, 13, 15, 19), color: TV.dim }}>{t.artist}</div>
      </div>
    </div>
  )
  const label = (text: string) => <div style={{ fontSize: tv ? 19 : 12, fontWeight: 600, letterSpacing: '0.14em', color: TV.dim, margin: '14px 0 6px' }}>{text.toUpperCase()}</div>
  const act = (text: string, testId: string, run: () => void) => (
    <div {...station(run, undefined, { 'data-testid': testId })} style={{ minHeight: tv ? 56 : 44, boxSizing: 'border-box', padding: tv ? '8px 26px' : '8px 16px', borderRadius: 999, background: TV.s12, fontSize: tv ? 21 : 15, fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center' }}>{text}</div>
  )

  // Samma låt kan ligga två gånger: numrera förekomsterna.
  const seen = new Map<string, number>()
  const rowKeys = queue.upNext.map((t) => {
    const base = `${t.sourceId}:${t.id}`
    const n = seen.get(base) ?? 0
    seen.set(base, n + 1)
    return `${base}#${n}`
  })

  return (
    <div
      data-testid="music-queue"
      data-panel-root=""
      style={docked
        ? { position: 'relative', flex: 1, minHeight: 0, padding: '16px 24px 24px', display: 'flex', flexDirection: 'column' }
        : phone
        ? { position: 'fixed', left: 0, right: 0, bottom: 0, maxHeight: '80%', zIndex: 70, background: 'rgba(38,39,45,0.98)', borderRadius: '26px 26px 0 0', padding: '10px 16px calc(16px + env(safe-area-inset-bottom, 0px))', display: 'flex', flexDirection: 'column', animation: 'lumio-music-sheet 200ms ease-out' }
        : tv
          // TV: ingen oskärpa bakom panelen (Mi Box) — tätare yta i stället.
          ? { position: 'fixed', top: 0, right: 0, bottom: 0, width: 640, zIndex: 70, background: 'rgba(20,21,25,0.97)', borderLeft: `1px solid ${TV.line}`, padding: '32px 28px', display: 'flex', flexDirection: 'column', animation: 'lumio-music-fade 160ms ease-out' }
          : { position: 'fixed', top: 0, right: 0, bottom: 0, width: 560, zIndex: 70, background: 'rgba(20,21,25,0.92)', backdropFilter: 'blur(30px)', borderLeft: `1px solid ${TV.line}`, padding: '28px 24px', display: 'flex', flexDirection: 'column', animation: 'lumio-music-fade 160ms ease-out' }}
    >
      {phone ? <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: TV.s18, alignSelf: 'center', marginBottom: 8 }} /> : null}
      {/* Dockad: Rensa/Klar på flikradens höjd (flikarna står ovanför panelen). */}
      <div style={docked ? { position: 'absolute', top: -44, right: 24, display: 'flex', alignItems: 'center', gap: 8 } : { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12 }}>
        {docked ? <div style={{ marginRight: 'auto' }} /> : <div style={{ fontSize: tvSize(platform, 19, 26, 28), fontWeight: 600, marginRight: 'auto' }}>{mt('queue')}</div>}
        {queue.upNext.length > 0 ? act(mt('clearQueue'), 'music-queue-clear', () => { musicPlayer.dispatch({ type: 'clearUpNext' }); setSel(null) }) : null}
        {act(mt('done'), 'music-queue-done', onClose)}
      </div>
      <div style={{ overflowY: 'auto', minHeight: 0 }}>
        {queue.current ? <>{label(mt('nowPlaying'))}{row(queue.current, 'current', 'music-queue-current', false)}</> : null}
        {label(mt('upNext'))}
        {queue.contextLabel && queue.upNext.length > 0 ? <div data-testid="music-queue-from" style={{ fontSize: tvSize(platform, 13, 15, 19), color: TV.muted, margin: '-2px 0 6px' }}>{mt('fromAlbum', { album: queue.contextLabel })}</div> : null}
        {queue.upNext.length === 0 ? <div style={{ color: TV.dim, fontSize: tv ? 21 : 15, padding: 8 }}>{mt('queueEmpty')}</div> : null}
        {queue.upNext.map((t, i) => (
          // Nyckeln följer LÅTEN, inte platsen: en flyttad rad behåller sina
          // element, så fokus står kvar på Upp/Ned på TV.
          <div key={rowKeys[i]}>
            {row(t, `n${i}`, `music-queue-row-${i}`, sel === i, () => setSel(sel === i ? null : i))}
            {sel === i ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', padding: '6px 8px 10px' }}>
                {act(mt('moveUp'), 'music-queue-up', () => { if (i > 0) { musicPlayer.dispatch({ type: 'move', index: i, delta: -1 }); setSel(i - 1) } })}
                {act(mt('moveDown'), 'music-queue-down', () => { if (i < queue.upNext.length - 1) { musicPlayer.dispatch({ type: 'move', index: i, delta: 1 }); setSel(i + 1) } })}
                {act(mt('remove'), 'music-queue-remove', () => { musicPlayer.dispatch({ type: 'remove', index: i }); setSel(null) })}
              </div>
            ) : null}
          </div>
        ))}
      </div>
    </div>
  )
}
