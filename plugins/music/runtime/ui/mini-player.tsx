import { useEffect, type ReactNode } from 'react'
import { BarAnchor } from './bar-anchor'
import { createPortal } from 'react-dom'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { musicPlayer, useMusicPlayer } from '../player/engine'
import { Cover, coverUrl, formatDuration, tvSize, type Platform } from './cover'
import { isFavoriteTrack, toggleFavoriteTrack, useFavorites } from '../library/favorites'
import { HeartIcon, RoundButton, VolumeControl, Waveform, formatLabel } from './v2-parts'
import { MT } from '../../../_shared/tv-kit/mobile/mobile-tokens'
import { useHoldDownToPlayer } from './player-bar-focus'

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
 *
 * UPPTILL: SYSTEMETS STATUSRAD (Jerry 2026-12-16, S21: sidrubriken låg under
 * klockan). Sidan börjar under statusraden med samma mått som Live TV:s
 * telefongren, MT.SAFE_TOP_GUARD — `env()` ensam ger 0 i Android-webviewen.
 * En tät remsa över statusraden gör att inget rullar in under klockan, och
 * de flytande knapparna (Tillbaka, Spelas nu:s topprad) flyttar med.
 * NYA TELEFONYTOR I MUSIK: allt som ställs mot skärmens överkant ska räkna
 * med MT.SAFE_TOP_GUARD, och allt mot underkanten med PHONE_BOTTOM_INSET.
 */
export const PHONE_LAYOUT_CSS =
  `[data-music-root][data-lt-phone="1"]{height:100%;overflow-y:auto;box-sizing:border-box;padding-bottom:${PHONE_BOTTOM_INSET};padding-top:${MT.SAFE_TOP_GUARD}}` +
  `[data-music-status-scrim]{position:fixed;top:0;left:0;right:0;height:${MT.SAFE_TOP_GUARD};z-index:30;background:#0a0a0c;pointer-events:none;overflow:hidden}` +
  `[data-music-sub-back]{top:calc(12px + ${MT.SAFE_TOP_GUARD}) !important}` +
  `[data-music-np-top]{top:calc(12px + ${MT.SAFE_TOP_GUARD}) !important}` +
  `[data-music-mini-phone]{bottom:calc(8px + ${PHONE_BOTTOM_INSET})}`

export const MINI_GLASS = 'rgba(8, 8, 10, 0.82)'
export const MINI_GLASS_LINE = 'rgba(255,255,255,0.14)'

/**
 * Mini-spelaren (skärm 13): bottenlist på skrivbordet, pill i toppraden på
 * TV, kort ovanför botten på telefon. Döljs när inget spelas.
 */
/**
 * TELEFONENS MINISPELARE ÄR GLAS (Jerry 2026-12-19, förhandsvisat på telefonen:
 * "kan den bli mer glass? nu är den bara grå"). Kortet var en tät yta i
 * omslagets ton, och ett grått omslag gav en grå platta. Nu halvgenomskinligt
 * med oskärpa bakom, så sidan skymtar igenom. Ett enda kort på skärmen: där har
 * telefonen råd med oskärpan (låtraderna har ingen, de är hundratals).
 */
export const PHONE_MINI_GLASS = {
  background: 'rgba(28,28,34,0.50)',
  backdropFilter: 'blur(26px) saturate(150%)',
  WebkitBackdropFilter: 'blur(26px) saturate(150%)',
  border: '1px solid rgba(255,255,255,0.14)',
  boxShadow: '0 8px 30px rgba(0,0,0,0.35)',
} as const

export function MiniPlayer({ platform, onOpen, inline = false, onOpenLyrics, onOpenQueue, covered = false }: {
  platform: Platform; onOpen(): void
  /** Spelas nu (med egen spelare) ligger över: listen döljs men behåller sin plats (Jerry 2026-12-19). */ covered?: boolean
  /** Den globala spelaren placerar själv: ingen fixed/sticky här. */ inline?: boolean
  /** Skrivbordets list: Texter och Kö till höger. */ onOpenLyrics?: () => void; onOpenQueue?: () => void
}) {
  const { mt, lang } = useMusicText()
  useFavorites()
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

  /*
    TV HAR SAMMA SPELARE I BOTTEN SOM SKRIVBORDET (Jerry 2026-12-16: "verkar ha gamla spelaren med?").
    Förut ett pill uppe till höger, som låg över albumets titel. Nu bottenlisten nedan, i TV-skalan
    (titel 23, mindre text 19, knappar 56), med ett kryss sist — volymen sköter fjärren.
  */
  const fav = isFavoriteTrack(t)
  const heart = (size: number) => (
    <div {...station(() => { void toggleFavoriteTrack(t) }, undefined, { 'data-testid': 'music-mini-heart', 'aria-label': mt('favorite'), 'aria-pressed': fav ? 'true' : 'false' })}
      style={{ width: size, height: size, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, color: fav ? TV.acc : TV.muted }}>
      <HeartIcon on={fav} size={Math.round(size * 0.5)} />
    </div>
  )

  if (platform === 'phone') {
    // Ett glaskort ovanför flikraden: omslag, titel, play/paus och nästa.
    return (
      <div data-testid="music-mini" data-music-mini-phone={inline ? undefined : ''} style={{ ...(inline ? { position: 'relative' as const } : { position: 'fixed' as const, left: 8, right: 8 }), height: 60, borderRadius: 14, ...PHONE_MINI_GLASS, display: 'flex', alignItems: 'center', gap: 2, padding: '0 6px 0 8px', zIndex: 40, overflow: 'hidden' }}>
        {titleBlock(false)}
        {/* Föregående: börjar om låten, eller går till den förra när man står i början. */}
        {skip('prev')}
        <div {...station(() => musicPlayer.toggle(), undefined, { 'data-testid': 'music-mini-toggle', 'aria-label': playing ? mt('pause') : mt('play') })}
          style={{ width: 44, height: 44, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, color: TV.text }}>
          {playing ? <Icons.Pause size={22} /> : <Icons.Play size={22} />}
        </div>
        {skip('next')}
        {/* Krysset stänger spelaren, också inne i Musik (Jerry 2026-12-16: "vill ha den så hela tiden på minispelaren"). */}
        {true ? (
          <div {...station(() => musicPlayer.stop(), undefined, { 'data-testid': 'music-mini-close', 'aria-label': mt('close') })}
            style={{ width: 36, height: 44, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, color: TV.dim }}>
            <svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </div>
        ) : null}
        <div style={{ position: 'absolute', left: 0, bottom: 0, height: 2, width: `${progress * 100}%`, background: TV.acc }} />
      </div>
    )
  }
  // Skrivbordet (skärm 13 v2) och TV: bottenlist i tre zoner.
  const format = formatLabel(t, lang)
  const sm = tv ? 56 : 36
  const desktopTv = tv && typeof window !== 'undefined' && !!(window as { __LUMIO_DESKTOP_HOST__?: boolean }).__LUMIO_DESKTOP_HOST__
  const small = (testId: string, label: string, run: () => void, child: ReactNode, active = false) => (
    <RoundButton testId={testId} label={label} size={sm} active={active} onPress={run} style={active ? undefined : { background: 'transparent' }}>{child}</RoundButton>
  )
  /*
    DESKTOP-APPENS TV-LÄGE (Jerry 2026-12-17: "står fortfarande mitt på
    sidan"). Där fäste listen i en behållare som slutar en bit upp i fönstret,
    så den stod mitt på sidan med innehåll under. Den läggs därför direkt i
    scenen (<body>, som TV-läget skalar till fönstrets mått) längst ner, till
    höger om menyn, och sidan får lika mycket luft i slutet så sista raden går
    att rulla fram. Den riktiga TV:n (Android) står redan rätt och rörs inte.
  */
  const bar = (
    <div data-testid="music-mini" data-music-mini-bar="" style={{ position: desktopTv ? 'relative' : 'sticky', bottom: 0, margin: 0, ...(tv ? null : { marginTop: 'auto' }), height: tv ? 112 : 76, flexShrink: 0, boxSizing: "border-box", borderRadius: 0, background: tv ? 'rgba(14,14,17,0.97)' : MINI_GLASS, borderTop: `1px solid ${MINI_GLASS_LINE}`, ...(tv ? null : { backdropFilter: 'blur(30px)' }), display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1.6fr) minmax(0, 1fr)', alignItems: 'center', gap: tv ? 28 : 20, padding: tv ? '0 32px' : '0 20px', zIndex: 20 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
        <div {...station(onOpen, undefined, { 'data-testid': 'music-mini-open' })} style={{ display: 'flex', alignItems: 'center', gap: tv ? 18 : 12, minWidth: 0, cursor: 'pointer', borderRadius: 12 }}>
          <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tv ? 76 : 52} radius={8} />
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: tv ? 23 : 14.5, fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.title}</div>
            <div style={{ fontSize: tv ? 19 : 12.5, color: TV.dim, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{t.artist}</div>
            {error ? <div role="alert" style={{ fontSize: tv ? 19 : 13, color: '#e5a03a', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mt('playbackError')}</div> : null}
          </div>
        </div>
        {heart(sm)}
      </div>
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: tv ? 6 : 2 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: tv ? 12 : 8 }}>
          {small('music-mini-shuffle', mt('shuffle'), () => musicPlayer.dispatch({ type: 'toggleShuffle' }), <ShuffleIcon />, queue.shuffle)}
          {skip('prev')}{playBtn(tv ? 60 : 40)}{skip('next')}
          {small('music-mini-repeat', queue.repeat === 'all' ? mt('repeatAll') : queue.repeat === 'one' ? mt('repeatOne') : mt('repeatOff'), () => musicPlayer.dispatch({ type: 'cycleRepeat' }), <RepeatIcon />, queue.repeat !== 'off')}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, fontSize: tv ? 17 : 12, color: TV.dim, fontVariantNumeric: 'tabular-nums' }}>
          <span>{formatDuration(positionSec)}</span>
          {/* TV: en tunn linje i stället för vågformen (ingen station till att stanna på med fjärren). */}
          <div style={{ flex: 1, minWidth: 0 }}>{tv
            ? <div data-testid="music-mini-line" style={{ height: 4, borderRadius: 2, background: 'rgba(255,255,255,0.22)', overflow: 'hidden' }}><div style={{ height: '100%', width: '100%', transform: `scaleX(${Math.max(0, Math.min(1, progress))})`, transformOrigin: 'left center', background: TV.acc }} /></div>
            : <Waveform track={t} bars={80} platform={platform} height={14} accent testId="music-mini-wave" />}</div>
          <span>{formatDuration(durationSec || t.durationSec)}</span>
        </div>
      </div>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: tv ? 10 : 8 }}>
        {format ? <span style={{ fontSize: tv ? 15 : 11, fontWeight: 700, letterSpacing: '0.04em', padding: tv ? '5px 10px' : '3px 8px', borderRadius: 6, border: '1px solid rgba(255,255,255,0.28)', whiteSpace: 'nowrap' }}>{format}</span> : null}
        {tv ? null : <VolumeControl testId="music-mini-volume" />}
        {onOpenLyrics ? small('music-mini-lyrics', mt('lyrics'), onOpenLyrics, <LyricsIcon />) : null}
        {onOpenQueue ? small('music-mini-queue', mt('queue'), onOpenQueue, <QueueIcon />) : null}
        {tv ? small('music-mini-close', mt('close'), () => musicPlayer.stop(), <svg width={24} height={24} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round"><path d="M6 6l12 12M18 6L6 18" /></svg>) : null}
      </div>
    </div>
  )
  if (desktopTv && typeof document !== 'undefined') {
    return (
      <>
        <TvRevealReserve />
        {covered ? null : <HoldDownToPlayer />}
        {covered ? null : createPortal(<div data-music-mini-dock="" style={{ position: 'fixed', left: 'var(--library-frame-inset, 0px)', right: 0, bottom: 0, zIndex: 45 }}>{bar}</div>, document.body)}
        <div aria-hidden="true" data-music-mini-room="" style={{ height: 112, flexShrink: 0 }} />
      </>
    )
  }
  // TV: listen ligger över sidans nederkant — motorn ska rulla fram sista posten ovanför den, och sidan får luft i slutet.
  // Luften FÖRE listen (sista posten kan rullas upp ovanför den), och listen längst ner även när sidan är kort (marginTop auto i sidans flexkolumn) — Jerry 2026-12-18: "hamnar en bit ut".
  if (tv) return <><TvRevealReserve />{covered ? null : <HoldDownToPlayer />}<div aria-hidden="true" data-music-mini-room="" style={{ height: 112, flexShrink: 0 }} /><div data-music-mini-tv-push="" {...(covered ? { 'aria-hidden': true } : {})} style={{ marginTop: 'auto', position: 'sticky', bottom: 0, zIndex: 20, ...(covered ? { visibility: 'hidden' as const } : null) }}>{bar}</div></>
  // Skrivbordet: samma — dold under Spelas nu, platsen kvar.
  // `BarAnchor` före listen: luften som fattas på en kort sida (bar-anchor.tsx).
  return <><BarAnchor />{covered ? <div aria-hidden="true" style={{ visibility: 'hidden', position: 'sticky', bottom: 0, marginTop: 'auto' }}>{bar}</div> : bar}</>
}

/**
 * MOTORN RULLAR FRAM POSTER OVANFÖR BOTTENLISTEN (Jerry 2026-12-17: "spelaren
 * täcker Spotify-importen, går inte att scrolla hela vägen"). Medan listen syns
 * på TV står `data-tv-reveal-bottom` på <html> (värdens lib/tv-reveal.ts läser
 * det), så det fokuserade elementet aldrig hamnar under listen.
 */
/** Hållen ▾ i två sekunder hoppar ner till listen (se player-bar-focus.ts). Bor här, så den bara finns när listen finns. */
function HoldDownToPlayer() {
  useHoldDownToPlayer(true)
  return null
}

/*
  FOKUS I SJÄLVA LISTEN RULLAR INTE SIDAN (Jerry 2026-12-19: "för varje klick åt
  sidan i miniplayern hoppar låtlistan uppåt"). Listen ligger i det reserverade
  bandet, så motorn såg varje knapp i den som skymd och rullade sidan 80 px per
  tryck — och listen sitter fast, så det tog aldrig slut. Medan fokus står i
  listen är reserven därför negativ: inget där räknas som skymt.
*/
export const TV_REVEAL_RESERVE = '152'
export const TV_REVEAL_IN_BAR = '-400'
function TvRevealReserve() {
  useEffect(() => {
    const root = document.documentElement
    const set = (inBar: boolean) => root.setAttribute('data-tv-reveal-bottom', inBar ? TV_REVEAL_IN_BAR : TV_REVEAL_RESERVE)
    set(!!document.activeElement?.closest?.('[data-music-mini-bar]'))
    // focusin går före motorns rullning: den fokuserar först och rullar sedan.
    const onFocusIn = (e: FocusEvent) => set(e.target instanceof Element && !!e.target.closest('[data-music-mini-bar]'))
    document.addEventListener('focusin', onFocusIn, true)
    return () => { document.removeEventListener('focusin', onFocusIn, true); root.removeAttribute('data-tv-reveal-bottom') }
  }, [])
  return null
}

const ShuffleIcon = () => <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 3.8C14.3 15 15.5 16 17.5 16H21M3 16h3.5c1.2 0 2.1-.4 2.9-1.1M14.6 8.1c.8-.7 1.7-1.1 2.9-1.1H21M18 4l3 3-3 3M18 13l3 3-3 3" /></svg>
const RepeatIcon = () => <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M4 11V9a3 3 0 0 1 3-3h12M16 3l3 3-3 3M20 13v2a3 3 0 0 1-3 3H5M8 21l-3-3 3-3" /></svg>
const LyricsIcon = () => <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round"><path d="M5 5h14v10H9l-4 4z" /><path d="M9 9h6M9 12h4" /></svg>
const QueueIcon = () => <svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round"><path d="M4 6h12M4 11h12M4 16h7M17 14v6M14 17h6" /></svg>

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
          : { position: 'sticky' as const, bottom: 0, margin: 0, borderRadius: 0, background: TV.glass, borderTop: `1px solid ${TV.lineCard}`, zIndex: 20 }),
      minHeight: 56, display: 'flex', alignItems: 'center', gap: 12, padding: '8px 10px 8px 18px',
    }}>
      <div role="alert" style={{ flex: 1, minWidth: 0, fontSize: tvSize(platform, 14, 16, 21), color: '#e5a03a' }}>{mt('playbackError')}</div>
      <div {...station(() => musicPlayer.clearError(), undefined, { 'data-testid': 'music-mini-error-close', 'aria-label': mt('close') })}
        style={{ width: 40, height: 40, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, fontSize: 20 }}>×</div>
    </div>
  )
}
