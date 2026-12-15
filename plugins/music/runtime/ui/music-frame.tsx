import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { useTvMode, type BrowsePageTarget, type LibraryFrameProps } from '@/lib/plugin-sdk'
import { Icons, TV, belowTitleBar, dp, station } from '../../../_shared/tv-kit/tv-ui'
import { useNarrowSurface } from '../../../_shared/tv-kit/hooks/useNarrowSurface'
import { isPluginPresent } from '../../../_shared/plugin-presence'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { UNSCALED_ATTR, UNSCALE_CSS } from './unscale'
import { useBackdropCover } from './backdrop-store'
import { coverUrl } from './cover'
import { requestMusicQueue, setMusicFrameActive, setMusicSection, useMusicNav, type MusicSection } from './music-nav'

/**
 * MUSIKENS EGEN MENY (Jerry 2026-12-14, alternativ 1): ersätter Live TV:s
 * räls medan man är i Musik. Värden ritar den som en ram (registerLibraryFrame,
 * id `music`) bredvid sidan, i samma 1920-designrymd som Live TV:s räls —
 * därför dp() överallt. Skrivbord/TV: en räls med text och grupper (Jerrys
 * förebild). Telefon: en flikrad nertill med ett biblioteksark.
 */

const LIVE_TV_PLUGIN_ID = 'com.lumio.live-tv'
const BACK_KEYS = new Set(['Escape', 'Backspace', 'GoBack', 'BrowserBack'])

/**
 * Tillbaka: dit man kom ifrån.
 * - `live-tv-library`: ur ramen runt Live TV:s VOD-hem — värden landar där av sig själv när sidan stängs.
 * - `live-tv-…` (skalet): in i Live TV igen, om pluginet finns kvar.
 * - Annat id: den sidan. Inget: värden stänger sidan (appens hem).
 */
export function musicBack(onNavigate: (t: BrowsePageTarget) => void, onExit: () => void, from: string | null, isPresent: (pluginId: string) => boolean = isPluginPresent): void {
  if (!from || from === 'live-tv-library') { onExit(); return }
  if (from.startsWith('live-tv') && !isPresent(LIVE_TV_PLUGIN_ID)) { onExit(); return }
  onNavigate({ pageId: from })
}

type Key = MusicSection | 'queue' | 'back'
type Item = { key: Key; label: MusicStringKey; icon: (size: number) => ReactNode }

const ic = (d: ReactNode) => (size: number) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{d}</svg>
)
const ICON: Record<Key, (size: number) => ReactNode> = {
  back: (s) => <Icons.ChevronLeft size={s} />,
  home: (s) => <Icons.Home size={s} />,
  search: (s) => <Icons.Search size={s} />,
  stats: ic(<><path d="M4 20V10M10 20V4M16 20v-7M22 20H2" /></>),
  albums: ic(<><circle cx="12" cy="12" r="9" /><circle cx="12" cy="12" r="2.5" /></>),
  artists: ic(<><circle cx="12" cy="8" r="4" /><path d="M4 21a8 8 0 0 1 16 0" /></>),
  songs: (s) => <Icons.Note size={s} />,
  playlists: ic(<><path d="M4 6h12M4 11h12M4 16h7" /><circle cx="17.5" cy="17" r="2.5" /><path d="M20 17V9" /></>),
  radio: ic(<><circle cx="12" cy="12" r="2" /><path d="M7.8 7.8a6 6 0 0 0 0 8.4M16.2 7.8a6 6 0 0 1 0 8.4M5 5a10 10 0 0 0 0 14M19 5a10 10 0 0 1 0 14" /></>),
  queue: ic(<><path d="M4 6h12M4 11h12M4 16h7M17 14v6M14 17h6" /></>),
  downloads: ic(<><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></>),
  audio: ic(<><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" /></>),
  sources: (s) => <Icons.Gear size={s} />,
}

/** Menyns poster i en rak följd, utan rubriker (Jerry 2026-12-15: "så man får plats mer"). */
const ITEMS: Array<{ key: Key; label: MusicStringKey }> = [
  { key: 'home', label: 'navHome' }, { key: 'search', label: 'navSearch' }, { key: 'stats', label: 'navStats' },
  { key: 'albums', label: 'navAlbums' }, { key: 'artists', label: 'navArtists' }, { key: 'songs', label: 'navSongs' }, { key: 'playlists', label: 'navPlaylists' }, { key: 'radio', label: 'navRadio' },
  { key: 'queue', label: 'navQueue' }, { key: 'downloads', label: 'navDownloads' }, { key: 'audio', label: 'navAudio' },
]

const SHEET: Array<{ key: MusicSection; label: MusicStringKey }> = [
  { key: 'albums', label: 'navAlbums' }, { key: 'artists', label: 'navArtists' }, { key: 'songs', label: 'navSongs' },
  { key: 'playlists', label: 'navPlaylists' }, { key: 'radio', label: 'navRadio' }, { key: 'stats', label: 'navStats' },
  { key: 'downloads', label: 'navDownloads' }, { key: 'audio', label: 'navAudio' }, { key: 'sources', label: 'navSources' },
]

/*
  SAMMA RÄLS SOM LIVE TV (Jerry 2026-12-15): ikon med etikett under, posterna
  delar på höjden. TV har Live TV:s mått (tv-rail.tsx: 152 bred, post 108,
  ikon 30, text 18). Skrivbordet ritas i riktiga pixlar (unscale.ts), så måtten
  där är Live TV:s efter fönstrets skalning, inte dess designpixlar.
*/
const RAIL_W_DESKTOP = 124
const RAIL_W_TV = 152
const RAIL_W_NARROW = 64
const ITEM_W_DESKTOP = 104
const ITEM_W_TV = 108
const ITEM_W_NARROW = 48

export function MusicFrame({ platform, onNavigate, onExit, onInset, onInsetBottom }: LibraryFrameProps & { activePageId?: string }) {
  const nav = useMusicNav()
  const backdrop = useBackdropCover()
  const tvMode = useTvMode()
  const isTv = platform === 'tv'
  const phone = platform === 'phone'
  const rootRef = useRef<HTMLElement | null>(null)
  const narrow = useNarrowSurface(rootRef) && !isTv
  const back = () => musicBack(onNavigate, onExit, nav.from)
  const pick = (key: Key) => {
    if (key === 'back') back()
    else if (key === 'queue') requestMusicQueue()
    else setMusicSection(key)
  }

  // Sidan vet att menyn står runt den (sök och källor flyttar hit).
  useEffect(() => { setMusicFrameActive(true); return () => setMusicFrameActive(false) }, [])

  // Rälsens bredd (skärmpixlar efter skalning) är värdens inset; telefonen har ingen räls.
  useEffect(() => {
    if (phone) { onInset(0); return }
    const el = rootRef.current
    if (!el) return
    const report = () => onInset(el.getBoundingClientRect().width)
    report()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : null
    observer?.observe(el)
    return () => observer?.disconnect()
  }, [phone, onInset])

  // Bakåt inifrån rälsen = Tillbaka (samma mönster som Live TV:s ram): capture
  // på window, så värdens fokusmotor inte hinner skicka den till bläddringsbakåt.
  const backRef = useRef(back)
  backRef.current = back
  useEffect(() => {
    if (phone) return
    const onKey = (event: KeyboardEvent) => {
      if (!BACK_KEYS.has(event.key)) return
      const el = rootRef.current
      const target = event.target as Node | null
      if (!el || !target || !el.contains(target)) return
      event.preventDefault()
      event.stopPropagation()
      backRef.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [phone])

  if (phone) return <PhoneTabBar section={nav.section} pick={pick} onInsetBottom={onInsetBottom} />

  const width = isTv ? RAIL_W_TV : narrow ? RAIL_W_NARROW : RAIL_W_DESKTOP
  const blur = platform === 'desktop' && !tvMode
  // Skrivbordet: riktiga pixlar i värdens skalade ramlåda (unscale.ts). Mac-
  // titelraden är då också i skärmpixlar (--tv-top-inset), inte scenens.
  const real = !isTv
  // Glaset: sidans egen bakgrund (omslaget, suddat) ritad en gång till bakom
  // menyn. Menyn står BREDVID sidan, så backdrop-filter har inget att sudda.
  const glassImg = blur && backdrop ? coverUrl(backdrop.sourceId, backdrop.coverId, 64) : null
  const rail = (
    <nav
      ref={rootRef}
      data-testid="music-rail"
      data-music-frame=""
      data-music-rail-glass={glassImg ? '1' : undefined}
      {...(real ? { [UNSCALED_ATTR]: 'rail' } : null)}
      style={{
        position: 'relative', overflow: 'hidden', width: dp(width), height: '100%', boxSizing: 'border-box', flexShrink: 0, display: 'flex', flexDirection: 'column',
        color: TV.text, fontFamily: TV.font, borderRight: `1px solid ${TV.line}`,
        // TV: platt (ingen oskärpa på Mi Box). Skrivbord utan omslag: mörkt glas.
        background: blur ? 'rgba(14,14,18,0.62)' : 'rgba(10,10,12,0.94)',
        ...(blur && !glassImg ? { backdropFilter: 'blur(24px) saturate(140%)', WebkitBackdropFilter: 'blur(24px) saturate(140%)' } : null),
      }}
    >
      <style data-music-rail-focus="">{RAIL_FOCUS_CSS}</style>
      {glassImg ? (
        <div aria-hidden="true" style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none', background: '#050507' }}>
          <div style={{ position: 'absolute', inset: -80, backgroundImage: `url("${glassImg}")`, backgroundSize: 'cover', backgroundPosition: 'left center', opacity: 0.6, filter: 'blur(60px) saturate(125%)' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(5,5,7,0.5) 0%, rgba(5,5,7,0.76) 45%, rgba(5,5,7,0.94) 100%)' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'rgba(255,255,255,0.045)' }} />
        </div>
      ) : null}
      <div style={{ position: 'relative', flex: 1, minHeight: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: dp(isTv ? 4 : 2), overflowY: 'auto',
        padding: `${real ? 'calc(22px + var(--tv-top-inset, 0px))' : belowTitleBar(dp(28))} 0 ${dp(isTv ? 24 : 16)}px` }}>
        <RailItem item={{ key: 'back', label: 'navBack', icon: ICON.back }} active={false} isTv={isTv} narrow={narrow} onPick={pick} />
        {ITEMS.map((it) => <RailItem key={it.key} item={{ ...it, icon: ICON[it.key] }} active={it.key === nav.section} isTv={isTv} narrow={narrow} onPick={pick} />)}
        <div aria-hidden="true" style={{ flex: '1 1 0px' }} />
        <RailItem item={{ key: 'sources', label: 'navSources', icon: ICON.sources }} active={nav.section === 'sources'} isTv={isTv} narrow={narrow} onPick={pick} />
      </div>
    </nav>
  )
  if (!real) return rail
  return (
    <div {...{ [UNSCALED_ATTR]: 'rail-slot' }} style={{ height: '100%', ['--music-rail-w' as string]: `${width}px` }}>
      <style data-music-unscale="">{UNSCALE_CSS}</style>
      {rail}
    </div>
  )
}

// Samma fokus som Live TV-railen (live-tv-library-frame.tsx): en inre
// accentram med glöd. Railen ligger utanför sidans TV-rot, så sidans
// TvFocusStyle når den inte.
const RAIL_FOCUS_CSS = `[data-music-frame] [data-f] { outline: none; }
:root:not([data-focus-source="pointer"]) [data-music-frame] [data-f]:focus,
:root:not([data-focus-source="pointer"]) [data-music-frame] [data-f][data-fcur="1"] { box-shadow: inset 0 0 0 2px rgb(var(--accent-500)), 0 0 24px color-mix(in srgb, rgb(var(--accent-500)) 35%, transparent) !important; }`

/** En post som i Live TV:s räls: ikonen överst, etiketten under. Posterna delar på höjden. */
function RailItem({ item, active, isTv, narrow, onPick }: { item: Item; active: boolean; isTv: boolean; narrow: boolean; onPick(k: Key): void }) {
  const { mt } = useMusicText()
  const label = mt(item.label)
  const style: CSSProperties = {
    width: dp(narrow ? ITEM_W_NARROW : isTv ? ITEM_W_TV : ITEM_W_DESKTOP), flex: '4 1 0px', minHeight: dp(isTv ? 60 : 44), maxHeight: dp(narrow ? 48 : isTv ? 92 : 72), boxSizing: 'border-box',
    borderRadius: dp(isTv ? 18 : 14), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: dp(4), cursor: 'pointer', flexShrink: 0,
    fontSize: dp(isTv ? 18 : 13), fontWeight: 600, background: active ? TV.s14 : 'transparent', color: active ? TV.text : 'rgba(243,244,248,0.62)',
  }
  return (
    <div {...station(() => onPick(item.key), undefined, { 'data-testid': `music-rail-${item.key}`, 'aria-label': label, title: label, ...(active ? { 'aria-current': 'page', 'data-current': '' } : {}) })} style={style}>
      <span style={{ display: 'inline-flex', color: active ? TV.acc : undefined }}>{item.icon(dp(isTv ? 30 : 22))}</span>
      {narrow ? null : <span style={{ lineHeight: 1.1, maxWidth: '100%', padding: `0 ${dp(6)}px`, boxSizing: 'border-box', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>}
    </div>
  )
}

/** Telefonens flikrad (Jerry 2026-12-14): Hem, Sök, Bibliotek, Kö, Tillbaka. */
function PhoneTabBar({ section, pick, onInsetBottom }: { section: MusicSection; pick(k: Key): void; onInsetBottom?: (px: number) => void }) {
  const { mt } = useMusicText()
  const [sheet, setSheet] = useState(false)
  const barRef = useRef<HTMLElement | null>(null)
  useEffect(() => {
    if (!onInsetBottom) return
    const el = barRef.current
    if (!el) return
    const report = () => onInsetBottom(el.getBoundingClientRect().height)
    report()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : null
    observer?.observe(el)
    return () => { observer?.disconnect(); onInsetBottom(0) }
  }, [onInsetBottom])
  const inLibrary = SHEET.some((s) => s.key === section)
  const tabs: Array<{ key: Key | 'library'; label: MusicStringKey; icon: (s: number) => ReactNode; active: boolean }> = [
    { key: 'home', label: 'navHome', icon: ICON.home, active: section === 'home' },
    { key: 'search', label: 'navSearch', icon: ICON.search, active: section === 'search' },
    { key: 'library', label: 'navLibrary', icon: ICON.albums, active: inLibrary },
    { key: 'queue', label: 'navQueue', icon: ICON.queue, active: false },
    { key: 'back', label: 'navBack', icon: ICON.back, active: false },
  ]
  return (
    <>
      <nav ref={barRef} data-testid="music-phone-tabs" data-music-frame=""
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 51, display: 'flex', boxSizing: 'border-box', height: 'calc(64px + env(safe-area-inset-bottom, 0px))', paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          background: 'rgba(8,8,10,0.86)', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', borderTop: `1px solid ${TV.line}`, color: TV.text, fontFamily: TV.font }}>
        {tabs.map((t) => (
          <div key={t.key} {...station(() => (t.key === 'library' ? setSheet(true) : pick(t.key)), undefined, { 'data-testid': `music-tab-${t.key}`, 'aria-label': mt(t.label), ...(t.active ? { 'aria-current': 'page' } : {}) })}
            style={{ flex: '1 1 0px', minWidth: 0, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 3, cursor: 'pointer', fontSize: 11, fontWeight: 600, color: t.active ? TV.acc : 'rgba(243,244,248,0.66)' }}>
            {t.icon(22)}
            <span style={{ maxWidth: '100%', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{mt(t.label)}</span>
          </div>
        ))}
      </nav>
      {sheet ? (
        <div data-testid="music-library-backdrop" onClick={() => setSheet(false)} style={{ position: 'fixed', inset: 0, zIndex: 72, background: 'rgba(0,0,0,0.5)' }}>
          <div data-testid="music-library-sheet" data-panel-root="" onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: 'rgba(16,16,20,0.98)', borderRadius: '24px 24px 0 0', padding: '10px 12px calc(16px + env(safe-area-inset-bottom, 0px))', color: TV.text, fontFamily: TV.font, animation: 'lumio-music-sheet 200ms ease-out' }}>
            <div aria-hidden="true" style={{ width: 40, height: 4, borderRadius: 2, background: TV.s18, margin: '0 auto 10px' }} />
            <div style={{ fontSize: 13, fontWeight: 700, letterSpacing: '0.14em', color: TV.dim, padding: '4px 12px 8px' }}>{mt('navLibrary').toUpperCase()}</div>
            {SHEET.map((s) => (
              <div key={s.key} {...station(() => { setSheet(false); pick(s.key) }, undefined, { 'data-testid': `music-sheet-${s.key}` })}
                style={{ minHeight: 52, display: 'flex', alignItems: 'center', gap: 14, padding: '0 12px', borderRadius: 12, cursor: 'pointer', fontSize: 16, fontWeight: 600, background: s.key === section ? TV.s14 : 'transparent' }}>
                <span style={{ display: 'inline-flex', color: s.key === section ? TV.acc : TV.muted }}>{ICON[s.key](22)}</span>{mt(s.label)}
              </div>
            ))}
          </div>
        </div>
      ) : null}
    </>
  )
}
