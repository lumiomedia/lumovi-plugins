import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { musicPlayer, useMusicPlayer } from '../player/engine'
import { Cover, formatDuration, tvSize, type Platform } from './cover'

/** Svart glas (Jerry 2026-12-13): inte den gamla grå plattan. TV får ingen oskärpa, den kostar för mycket där. */
/**
 * Telefonens nederkant — det högsta av:
 * - Live TV-ramens flikrad runt musiken/hemmet: ramen rapporterar höjden till
 *   värden, som skriver den i --library-frame-inset-bottom (100 px på S21);
 * - Live TV-skalets egen flikrad, som publicerar --lumio-phone-tab-bar;
 * - systemets navigeringsfält.
 * Delas med appens globala minispelare (global-mini.tsx).
 */
export const PHONE_BOTTOM_INSET = 'max(var(--library-frame-inset-bottom, 0px), var(--lumio-phone-tab-bar, 0px), env(safe-area-inset-bottom, 0px), var(--android-inset-bottom, 0px))'

/**
 * Telefonens regler som CSS och inte inline: uttrycken ovan är för långa för
 * att stå som inline-stil i alla motorer, och testmiljön tappar dem.
 * Sidan rullar själv i värdens låda (fast höjd, klipper) och slutar ovanför
 * flikraden; minispelaren står ovanför den (Jerry 2026-12-14).
 */
export const PHONE_LAYOUT_CSS =
  `[data-music-root][data-lt-phone="1"]{height:100%;overflow-y:auto;box-sizing:border-box;padding-bottom:${PHONE_BOTTOM_INSET}}` +
  `[data-music-mini-phone]{bottom:calc(8px + ${PHONE_BOTTOM_INSET})}`

export const MINI_GLASS = 'rgba(8, 8, 10, 0.82)'
export const MINI_GLASS_LINE = 'rgba(255,255,255,0.14)'

/**
 * Mini-spelaren (skärm 13): bottenlist på skrivbordet, pill i toppraden på
 * TV, kort ovanför botten på telefon. Döljs när inget spelas.
 */
export function MiniPlayer({ platform, onOpen, inline = false }: { platform: Platform; onOpen(): void; /** Den globala spelaren placerar själv: ingen fixed/sticky här. */ inline?: boolean }) {
  const { mt } = useMusicText()
  const { queue, playing, positionSec, durationSec, error } = useMusicPlayer()
  const t = queue.current
  if (!t) return error ? <PlaybackErrorNotice platform={platform} /> : null
  const progress = durationSec > 0 ? Math.min(1, positionSec / durationSec) : 0
  const tv = platform === 'tv'
  const playBtn = (size: number) => (
    <div {...station(() => musicPlayer.toggle(), undefined, { 'data-testid': 'music-mini-toggle', 'aria-label': playing ? mt('pause') : mt('play') })}
      style={{ width: size, height: size, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
      {playing ? <Icons.Pause size={Math.round(size * 0.42)} /> : <Icons.Play size={Math.round(size * 0.42)} />}
    </div>
  )
  const skip = (dir: 'prev' | 'next') => (
    <div {...station(() => (dir === 'next' ? musicPlayer.next() : musicPlayer.prev()), undefined, { 'data-testid': `music-mini-${dir}`, 'aria-label': dir === 'next' ? mt('next') : mt('previous') })}
      style={{ width: tv ? 56 : 44, height: tv ? 56 : 44, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
      <SkipIcon dir={dir} size={tv ? 28 : 22} />
    </div>
  )
  const titleBlock = (big: boolean) => (
    <div {...station(onOpen, undefined, { 'data-testid': 'music-mini-open' })} style={{ display: 'flex', alignItems: 'center', gap: 12, minWidth: 0, flex: 1, cursor: 'pointer' }}>
      <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tv ? 60 : big ? 56 : 40} radius={tv ? 999 : 8} />
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: tv ? 23 : big ? 17 : 15, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
        <div style={{ fontSize: tv ? 19 : big ? 14 : 13, color: TV.dim, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {t.artist}{big ? ` · ${formatDuration(positionSec)} / ${formatDuration(durationSec || t.durationSec)}` : ''}
        </div>
        {error ? <div role="alert" style={{ fontSize: 13, color: '#e5a03a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mt('playbackError')}</div> : null}
      </div>
    </div>
  )

  if (platform === 'tv') {
    return (
      <div data-testid="music-mini" style={{ width: 680, height: 84, borderRadius: 999, background: MINI_GLASS, border: `1px solid ${MINI_GLASS_LINE}`, boxShadow: '0 10px 30px rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', gap: 8, padding: '0 12px', position: 'relative', overflow: 'hidden' }}>
        <div style={{ position: 'absolute', left: 0, bottom: 0, height: 3, width: `${progress * 100}%`, background: TV.acc }} />
        {titleBlock(false)}
        {skip('prev')}{playBtn(56)}{skip('next')}
        <div {...station(() => musicPlayer.stop(), undefined, { 'data-testid': 'music-mini-close', 'aria-label': mt('close') })}
          style={{ width: 56, height: 56, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, color: TV.dim }}>
          <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>
        </div>
      </div>
    )
  }
  if (platform === 'phone') {
    return (
      <div data-testid="music-mini" data-music-mini-phone={inline ? undefined : ''} style={{ ...(inline ? { position: 'relative' as const } : { position: 'fixed' as const, left: 8, right: 8 }), height: 60, borderRadius: 14, background: 'rgba(38,39,45,0.98)', display: 'flex', alignItems: 'center', gap: 8, padding: '0 8px', zIndex: 40, overflow: 'hidden' }}>
        {titleBlock(false)}
        {playBtn(40)}
        <div style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${progress * 100}%`, background: TV.acc }} />
      </div>
    )
  }
  return (
    <div data-testid="music-mini" style={{ position: 'sticky', bottom: 16, margin: '0 40px 16px', height: 92, borderRadius: 18, background: MINI_GLASS, border: `1px solid ${MINI_GLASS_LINE}`, backdropFilter: 'blur(30px)', display: 'flex', alignItems: 'center', gap: 16, padding: '0 20px', overflow: 'hidden', zIndex: 20 }}>
      <div style={{ position: 'absolute', left: 0, top: 0, height: 3, width: `${progress * 100}%`, background: TV.acc }} />
      {titleBlock(true)}
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>{skip('prev')}{playBtn(56)}{skip('next')}</div>
      <div style={{ flex: 1 }} />
    </div>
  )
}

export function SkipIcon({ dir, size = 22 }: { dir: 'prev' | 'next'; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" style={{ transform: dir === 'prev' ? 'scaleX(-1)' : undefined }}>
      <path d="M6 5v14l9-7z" /><rect x="16" y="5" width="2.4" height="14" rx="1" />
    </svg>
  )
}

/** Kön tog slut på ett fel: en rad som säger det, med en stängknapp. */
function PlaybackErrorNotice({ platform }: { platform: Platform }) {
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  return (
    <div data-testid="music-mini-error" data-music-mini-phone={phone ? '' : undefined} style={{
      ...(phone
        ? { position: 'fixed' as const, left: 8, right: 8, zIndex: 40, borderRadius: 14, background: 'rgba(38,39,45,0.98)' }
        : platform === 'tv'
          ? { width: 600, borderRadius: 999, background: TV.glass, border: `1px solid ${TV.lineCard}` }
          : { position: 'sticky' as const, bottom: 16, margin: '0 40px 16px', borderRadius: 18, background: TV.glass, border: `1px solid ${TV.lineCard}`, zIndex: 20 }),
      minHeight: 56, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 10px 8px 18px',
    }}>
      <div role="alert" style={{ flex: 1, minWidth: 0, fontSize: tvSize(platform, 14, 16, 21), color: '#e5a03a' }}>{mt('playbackError')}</div>
      <div {...station(() => musicPlayer.clearError(), undefined, { 'data-testid': 'music-mini-error-close', 'aria-label': mt('close') })}
        style={{ width: 40, height: 40, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, fontSize: 20 }}>×</div>
    </div>
  )
}
