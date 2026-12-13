import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { Cover, coverUrl, formatDuration, tvSize, type Platform } from './cover'
import { useCoverTone } from './cover-tone'
import { SkipIcon } from './mini-player'
import { usePageFill } from './page-fill'
import { LyricsView } from './lyrics-view'

/** Textläget i Spelas nu följer med mellan låtar och omstarter. */
const LYRICS_MODE_KEY = 'music_np_lyrics_v1'

const SEEK_STEP_SEC = 10

/** Spelas nu (skärm 10, läget Omslag). Texter och lägesväxlaren kommer i en senare skiva. */
export function NowPlaying({ platform, onClose, onOpenQueue, children }: { platform: Platform; onClose(): void; onOpenQueue(): void; children?: ReactNode }) {
  const { mt } = useMusicText()
  const fill = usePageFill()
  // Bara det som byts sällan: tiden lever i <Timeline>, så vyn (omslaget,
  // färgfälten med 90 px oskärpa) ritas inte om fyra gånger i sekunden.
  const queue = usePlayerField((s) => s.queue)
  const playing = usePlayerField((s) => s.playing)
  const error = usePlayerField((s) => s.error)
  const t = queue.current
  const tone = useCoverTone(t ? coverUrl(t.sourceId, t.coverId, 64) : null)
  const rootRef = useRef<HTMLDivElement | null>(null)
  const [lyricsOn, setLyricsOn] = useState(() => getScopedStorageItem(LYRICS_MODE_KEY) === '1')
  const toggleLyrics = () => setLyricsOn((on) => { try { setScopedStorageItem(LYRICS_MODE_KEY, on ? '0' : '1') } catch { /* fullt */ } return !on })
  const hasTrack = t !== null
  // TV: fokus till Spela/Paus när lagret öppnas, tillbaka dit det var när det stängs.
  useEffect(() => {
    if (platform !== 'tv' || !hasTrack) return
    const before = document.activeElement instanceof HTMLElement ? document.activeElement : null
    const timer = setTimeout(() => rootRef.current?.querySelector<HTMLElement>('[data-init]')?.focus(), 0)
    return () => {
      clearTimeout(timer)
      if (before?.isConnected) setTimeout(() => { if (before.isConnected) before.focus() }, 0)
    }
  }, [platform, hasTrack])
  if (!t) return null
  const phone = platform === 'phone'
  // TV: Live TV:s mått (knappar 56/21) och inga helskärmsfilter (Mi Box).
  const tv = platform === 'tv'
  const color = tone ?? 'rgb(var(--accent-500))'
  const repeatLabel = queue.repeat === 'all' ? mt('repeatAll') : queue.repeat === 'one' ? mt('repeatOne') : mt('repeatOff')

  const textBtn = (label: string, onPress: () => void, testId: string, active = false, ariaLabel?: string) => (
    <div {...station(onPress, undefined, { 'data-testid': testId, 'aria-label': ariaLabel ?? label })}
      style={{ minHeight: tv ? 56 : 44, padding: tv ? '8px 26px' : '8px 16px', borderRadius: 999, background: active ? TV.accMix(28) : TV.s10, color: active ? TV.accText : TV.text, fontSize: tvSize(platform, 14, 16, 21), fontWeight: 600, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', textAlign: 'center' }}>
      {label}
    </div>
  )
  const round = (child: ReactNode, onPress: () => void, testId: string, label: string, size = tv ? 64 : 52, style?: CSSProperties, extra?: Record<string, string>) => (
    <div {...station(onPress, undefined, { 'data-testid': testId, 'aria-label': label, ...extra })}
      style={{ width: size, height: size, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, ...style }}>
      {child}
    </div>
  )

  return (
    <div
      ref={rootRef}
      data-testid="music-now-playing"
      data-beside-rail={fill ? '1' : undefined}
      data-panel-root=""
      style={{ position: 'fixed', inset: 0, zIndex: 60, background: '#000', color: TV.text, fontFamily: TV.font, overflow: 'hidden', animation: phone ? 'lumio-music-sheet 200ms ease-out' : 'lumio-music-fade 160ms ease-out' }}
    >
      {/* Radiella färgfält ur omslagets färg, suddade, under ett svart lager. */}
      {/* TV: toningarna är redan mjuka; 90 px oskärpa över hela skärmen är för tungt för Mi Box. */}
      <div aria-hidden="true" data-music-np-glow="" style={{ position: 'absolute', inset: '-10%', background: `radial-gradient(circle at 20% 30%, ${color}, transparent 55%), radial-gradient(circle at 80% 70%, ${color}, transparent 50%)`, opacity: tv ? 0.7 : 0.85, ...(tv ? null : { filter: 'blur(90px)' }) }} />
      <div aria-hidden="true" style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.5)' }} />

      <div style={{ position: 'relative', height: '100%', display: 'flex', flexDirection: 'column', padding: phone ? '16px 20px calc(20px + env(safe-area-inset-bottom, 0px))' : '32px 48px 40px', gap: phone ? 16 : 24, boxSizing: 'border-box' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
          {round(<Icons.ChevronDown />, onClose, 'music-np-close', mt('close'), tv ? 56 : 48, { background: TV.s10 })}
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: tv ? 19 : 12, fontWeight: 600, letterSpacing: '0.14em', color: TV.dim }}>{mt('nowPlaying').toUpperCase()}</div>
            {queue.contextLabel ? <div style={{ fontSize: tv ? 21 : 14, color: TV.muted }}>{mt('fromContext', { label: queue.contextLabel })}</div> : null}
          </div>
        </div>

        {lyricsOn ? (
          // Textläget (skärm 11): omslaget till vänster, texten till höger.
          // Telefonen: texten i stället för omslaget.
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: phone ? 'column' : 'row', alignItems: 'stretch', gap: phone ? 12 : 56 }}>
            <div style={{ display: 'flex', flexDirection: phone ? 'row' : 'column', alignItems: phone ? 'center' : 'flex-start', justifyContent: 'center', gap: phone ? 12 : 18, flexShrink: 0, maxWidth: phone ? '100%' : tv ? 460 : 380, minWidth: 0 }}>
              <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={phone ? 56 : tv ? 420 : 340} radius={phone ? 10 : 18} style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.55)', maxWidth: '100%' }} />
              <div style={{ minWidth: 0 }}>
                <div style={{ fontSize: tvSize(platform, 18, 32, 40), fontWeight: 700, lineHeight: 1.1, overflowWrap: 'anywhere' }}>{t.title}</div>
                <div style={{ fontSize: tvSize(platform, 14, 20, 26), color: TV.muted, marginTop: 4 }}>{t.artist}</div>
                {error ? <div role="alert" style={{ fontSize: tvSize(platform, 14, 18, 21), color: '#e5a03a', marginTop: 6 }}>{mt('playbackError')}</div> : null}
              </div>
            </div>
            <div style={{ flex: 1, minWidth: 0, minHeight: 0, display: 'flex' }}>
              <LyricsView track={t} platform={platform} />
            </div>
          </div>
        ) : (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: phone ? 'column' : 'row', alignItems: 'center', justifyContent: phone ? 'center' : 'flex-start', gap: phone ? 20 : 56, textAlign: phone ? 'center' : 'left' }}>
          <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={phone ? 300 : platform === 'tv' ? 560 : 440} radius={18} style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.55)', maxWidth: '100%' }} />
          <div style={{ minWidth: 0, display: 'flex', flexDirection: 'column', gap: 10 }}>
            <div style={{ fontSize: phone ? 26 : 64, fontWeight: 700, lineHeight: 1.05, overflowWrap: 'anywhere', textWrap: 'balance' as never }}>{t.title}</div>
            <div style={{ fontSize: phone ? 17 : 28, color: TV.muted }}>{t.artist}</div>
            {error ? <div role="alert" style={{ fontSize: tvSize(platform, 14, 18, 21), color: '#e5a03a', marginTop: 6 }}>{mt('playbackError')}</div> : null}
          </div>
        </div>
        )}

        <Timeline fallbackSec={t.durationSec} platform={platform} />

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: phone ? 10 : 18, flexWrap: 'wrap' }}>
          {textBtn(mt('shuffle'), () => musicPlayer.dispatch({ type: 'toggleShuffle' }), 'music-np-shuffle', queue.shuffle)}
          {round(<SkipIcon dir="prev" size={28} />, () => musicPlayer.prev(), 'music-np-prev', mt('previous'))}
          {round(playing ? <Icons.Pause size={34} /> : <Icons.Play size={34} />, () => musicPlayer.toggle(), 'music-np-toggle', playing ? mt('pause') : mt('play'), phone ? 68 : 80, { background: '#fff', color: '#000' }, { 'data-init': '' })}
          {round(<SkipIcon dir="next" size={28} />, () => musicPlayer.next(), 'music-np-next', mt('next'))}
          {textBtn(mt('repeatOff'), () => musicPlayer.dispatch({ type: 'cycleRepeat' }), 'music-np-repeat', queue.repeat !== 'off', repeatLabel)}
          {textBtn(mt('lyrics'), toggleLyrics, 'music-np-lyrics', lyricsOn)}
          {textBtn(mt('queue'), onOpenQueue, 'music-np-queue')}
        </div>
      </div>
      {children}
    </div>
  )
}

/** Tidslinjen och tiderna: det enda i Spelas nu som följer positionen. */
function Timeline({ fallbackSec, platform }: { fallbackSec?: number; platform: Platform }) {
  const tv = platform === 'tv'
  const { mt } = useMusicText()
  const positionSec = usePlayerField((s) => s.positionSec)
  const durationSec = usePlayerField((s) => s.durationSec)
  const total = durationSec || fallbackSec || 0
  const progress = total > 0 ? Math.min(1, positionSec / total) : 0
  const seekKeys = (e: { key: string; preventDefault(): void; stopPropagation(): void }) => {
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    e.stopPropagation()
    musicPlayer.seek(Math.max(0, positionSec + (e.key === 'ArrowRight' ? SEEK_STEP_SEC : -SEEK_STEP_SEC)))
  }
  const seekClick = (e: { clientX: number; currentTarget: HTMLElement }) => {
    const r = e.currentTarget.getBoundingClientRect()
    if (r.width <= 0 || total <= 0) return
    musicPlayer.seek(((e.clientX - r.left) / r.width) * total)
  }
  return (
    <div>
      <div
        data-testid="music-np-timeline"
        data-f=""
        tabIndex={0}
        role="slider"
        aria-label={mt('seek')}
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(positionSec)}
        onKeyDown={seekKeys}
        onClick={seekClick}
        style={{ height: tv ? 32 : 24, display: 'flex', alignItems: 'center', cursor: 'pointer', borderRadius: 8 }}
      >
        <div style={{ position: 'relative', height: tv ? 6 : 4, width: '100%', borderRadius: 3, background: 'rgba(255,255,255,0.22)' }}>
          <div style={{ position: 'absolute', left: 0, top: 0, bottom: 0, width: `${progress * 100}%`, background: '#fff', borderRadius: 2 }} />
          <div style={{ position: 'absolute', top: '50%', left: `${progress * 100}%`, width: tv ? 18 : 14, height: tv ? 18 : 14, marginLeft: tv ? -9 : -7, marginTop: tv ? -9 : -7, borderRadius: 999, background: '#fff' }} />
        </div>
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: tvSize(platform, 12, 15, 20), color: TV.dim, fontVariantNumeric: 'tabular-nums' }}>
        <span>{formatDuration(positionSec)}</span><span>{formatDuration(total || undefined)}</span>
      </div>
    </div>
  )
}
