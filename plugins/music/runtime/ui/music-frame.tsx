import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { onTvFocusEdge, useTvMode, type BrowsePageTarget, type LibraryFrameProps } from '@/lib/plugin-sdk'
import { Icons, TV, belowTitleBar, dp, station } from '../../../_shared/tv-kit/tv-ui'
import { useNarrowSurface } from '../../../_shared/tv-kit/hooks/useNarrowSurface'
import { isPluginPresent } from '../../../_shared/plugin-presence'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { useCoverTone } from './cover-tone'
import { useBackdropCover } from './backdrop-store'
import { coverUrl } from './cover'
import { usePlayerField } from '../player/engine'
import { useRailHidden, useRailLabelMode, type RailLabelMode } from './rail-labels'
import { getMusicSubDepth, requestMusicQueue, requestNowPlaying, requestMusicSubBack, setMusicFrameActive, setMusicSection, useMusicNav, useNowPlayingOpen, useMusicSubPageOpen, useMusicQueuePageOpen, type MusicSection } from './music-nav'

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

type Key = MusicSection | 'queue' | 'back' | 'playing'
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
  playing: ic(<><path d="M6 18V12M10 18V6M14 18v-9M18 18v-4" /></>),
  downloads: ic(<><path d="M12 4v11M7 10l5 5 5-5M5 20h14" /></>),
  audio: ic(<><path d="M4 10v4M8 7v10M12 4v16M16 8v8M20 11v2" /></>),
  sources: (s) => <Icons.Gear size={s} />,
  layout: (s) => <Icons.Home size={s} />,
}

/** Menyns poster i en rak följd, utan rubriker (Jerry 2026-12-15: "så man får plats mer"). */
const ITEMS: Array<{ key: Key; label: MusicStringKey }> = [
  { key: 'home', label: 'navHome' }, { key: 'search', label: 'navSearch' }, { key: 'stats', label: 'navStats' },
  { key: 'albums', label: 'navAlbums' }, { key: 'artists', label: 'navArtists' }, { key: 'songs', label: 'navSongs' }, { key: 'playlists', label: 'navPlaylists' }, { key: 'radio', label: 'navRadio' },
  { key: 'queue', label: 'navQueue' },
  // "Offline": "Nedladdningar" ryms inte under ikonen i Live TV-rälsens bredd.
  { key: 'downloads', label: 'navOffline' },
]

const SHEET: Array<{ key: MusicSection; label: MusicStringKey }> = [
  { key: 'albums', label: 'navAlbums' }, { key: 'artists', label: 'navArtists' }, { key: 'songs', label: 'navSongs' },
  { key: 'playlists', label: 'navPlaylists' }, { key: 'radio', label: 'navRadio' }, { key: 'stats', label: 'navStats' },
  { key: 'downloads', label: 'navDownloads' }, { key: 'sources', label: 'navSettings' },
]

/*
  SAMMA RÄLS SOM LIVE TV (Jerry 2026-12-15, sida vid sida med Live TV:s):
  måtten är tv-rail.tsx:s, i samma 1920-designrymd, så värdens ramlåda skalar
  dem exakt som Live TV:s räls. Ikon med etikett under; posterna delar på
  höjden (Musik har en post mer än Live TV).
*/
const RAIL_W_DESKTOP = 132
const RAIL_W_TV = 152
const RAIL_W_NARROW = 64
const ITEM_W = 108
const ITEM_W_NARROW = 48
const ITEM_H_DESKTOP = 84
const ITEM_H_TV = 92
const GLASS_BLUR = 'blur(24px) saturate(140%)'
/** Sidtonen under glaset (Live TV:s v2-botten). */
const PAGE_RGB: [number, number, number] = [13, 14, 18]

/** Rälsens ton ur omslagets medelton: mörkas till luminans 64, ljusas aldrig (live-tv rail-tint.ts). */
export function railToneOf(tone: string | null): [number, number, number] | null {
  const m = tone?.match(/(\d+)\D+(\d+)\D+(\d+)/)
  if (!m) return null
  const [r, g, b] = [Number(m[1]), Number(m[2]), Number(m[3])]
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b
  const f = lum > 64 ? 64 / lum : 1
  return [Math.round(r * f), Math.round(g * f), Math.round(b * f)]
}
const rgba = (c: [number, number, number], a: number) => `rgba(${c[0]},${c[1]},${c[2]},${a})`

export function MusicFrame({ platform, onNavigate, onExit, onInset, onInsetBottom }: LibraryFrameProps & { activePageId?: string }) {
  const nav = useMusicNav()
  const backdrop = useBackdropCover()
  const tvMode = useTvMode()
  const isTv = platform === 'tv'
  const phone = platform === 'phone'
  const rootRef = useRef<HTMLElement | null>(null)
  // TV: posten man kom ifrån till menyn. Ny sida vald → glöms, så ▸ går till sidans start (Jerry 2026-12-19).
  const returnTo = useRef<HTMLElement | null>(null)
  const narrow = useNarrowSurface(rootRef) && !isTv
  // Med en undersida öppen (album, artist …) går Tillbaka ett steg; annars ut ur Musik.
  const back = () => { if (!phone && getMusicSubDepth() > 0) requestMusicSubBack(); else musicBack(onNavigate, onExit, nav.from) }
  const pick = (key: Key) => {
    if (key === 'back') back()
    else if (key === 'queue') requestMusicQueue()
    else if (key === 'playing') requestNowPlaying(true)
    else { returnTo.current = null; setMusicSection(key) }
  }

  // Sidan vet att menyn står runt den (sök och källor flyttar hit).
  useEffect(() => { setMusicFrameActive(true); return () => setMusicFrameActive(false) }, [])

  // Rälsens bredd (skärmpixlar efter skalning) är värdens inset; telefonen har ingen räls.
  const hiddenRail = useRailHidden() && platform === 'tv'
  useEffect(() => {
    // Dold meny på TV: sidan får hela bredden.
    if (phone || hiddenRail) { onInset(0); return }
    const el = rootRef.current
    if (!el) return
    const report = () => onInset(el.getBoundingClientRect().width)
    report()
    const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(report) : null
    observer?.observe(el)
    return () => observer?.disconnect()
  }, [phone, onInset, hiddenRail])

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


  const width = isTv ? RAIL_W_TV : narrow ? RAIL_W_NARROW : RAIL_W_DESKTOP
  const blur = platform === 'desktop' && !tvMode
  /*
    GLASET, som Live TV:s ram (live-tv-library-frame.tsx): menyn står BREDVID
    sidan, så backdrop-filter har bara en platt yta att sudda. Därför en suddig
    kopia av omslaget (bara skrivbordet) och ovanpå den en toning i omslagets
    ton som går mot sidtonen nertill. TV: bara toningen.
  */
  const glassImg = backdrop ? coverUrl(backdrop.sourceId, backdrop.coverId, 64) : null
  const tone = railToneOf(useCoverTone(glassImg))
  /*
    TELEFONENS FLIKRAD FÖRST EFTER ALLA KROKAR. Grenen stod förut ovanför
    `useCoverTone`, så komponenten anropade färre krokar som telefon än som
    skrivbord. När värden bytte läge på en telefon (skärmen vreds till liggande)
    föll hela appen med React-fel 310, "The client could not start" (Jerry på
    en S21, 2026-12-16).
  */
  const hasTrack = usePlayerField((p) => p.queue.current !== null)
  const npOpen = useNowPlayingOpen()
  const subPage = useMusicSubPageOpen()
  // Kösidan överst: Kö är posten man står i (Jerry 2026-12-19).
  const queuePage = useMusicQueuePageOpen()
  const labelMode = useRailLabelMode()
  // Stängd: inert OCH aria-hidden. Värdens fokusmotor hoppar över dolda lager men inte inert, så
  // första ◂ "flyttade" till en menypost som inte gick att fokusera och menyn kom först på andra trycket (Jerry 2026-12-19).
  const overlay = useRailHidden() && isTv
  const [open, setOpen] = useState(false)
  const focusPending = useRef(false)
  const focusCurrent = () => {
    focusPending.current = false
    const rail = rootRef.current
    const target = rail?.querySelector<HTMLElement>('[data-current]') ?? rail?.querySelector<HTMLElement>('[data-f]')
    target?.focus({ preventScroll: true })
  }
  // ◂ vid sidans kant: menyn glider fram och fokus läggs på aktuell post (samma mönster som Live TV:s dolda meny, tv-rail.tsx).
  useEffect(() => {
    if (!overlay) return
    return onTvFocusEdge((dir, meta) => {
      if (dir !== 'left' || meta?.claimed) return
      const rail = rootRef.current
      if (!rail || rail.contains(document.activeElement)) return
      meta?.claim()
      focusPending.current = true
      setOpen(true)
      if (!rail.hasAttribute('inert')) focusCurrent()
    })
  }, [overlay])
  useLayoutEffect(() => { if (open && focusPending.current) focusCurrent() }, [open])
  // Glider undan när fokus landar utanför menyn.
  useEffect(() => {
    if (!overlay || !open) return
    const onFocusIn = (e: FocusEvent) => {
      if (e.target instanceof Node && rootRef.current?.contains(e.target)) return
      setOpen(false)
    }
    document.addEventListener('focusin', onFocusIn, true)
    return () => document.removeEventListener('focusin', onFocusIn, true)
  }, [overlay, open])
  /*
    EGET FOKUSOMRÅDE MEDAN FOKUS STÅR I MENYN (TV, Jerry 2026-12-17: "kan
    fortfarande inte gå neråt i rail-menyn … går till play/paus-knappen").
    Spelas nu är ett eget fokusområde (data-panel-root), och motorn höll sig
    i det även när fokus stod i menyn: ▾ följde inte menyns grannar utan tog
    närmaste knapp i spelaren. Som Live TV:s meny (tv-menu-chip.tsx): menyn
    bär märket medan fokus är i den, och ▸ vid kanten lämnar tillbaka fokus
    dit man kom ifrån.
  */
  const [railFocused, setRailFocused] = useState(false)
  useEffect(() => {
    if (!railFocused) return
    return onTvFocusEdge((dir, meta) => {
      if (dir !== 'right') return
      queueMicrotask(() => {
        if (meta?.claimed) return
        // Tillbaka dit man kom ifrån om den posten finns kvar och syns; annars sidans första post
        // (Jerry 2026-12-18: "kan inte hoppa över till playlists med fjärren" — man hade bytt sida via menyn och stod kvar i den).
        const back = returnTo.current
        const visible = (el: HTMLElement | null): el is HTMLElement => !!el && el.isConnected && el.getClientRects().length > 0 && !rootRef.current?.contains(el)
        const page = document.querySelector<HTMLElement>('[data-music-root]')
        // Bara synliga poster: under en albumsida ligger hemvyn kvar dold, med ett eget startelement först (Jerry 2026-12-18).
        // Aldrig spelaren längst ner: medan sidan laddar var den första posten som syntes (Jerry 2026-12-18: "hamnade längst ner").
        // Inte heller tillbaka in i spelaren, även om man kom därifrån (Jerry 2026-12-19: "▸ från railen går till playern").
        const seen = (el: HTMLElement) => el.getClientRects().length > 0 && !el.closest('[data-music-mini-bar], [data-music-mini-dock], [data-music-mini-tv-push]')
        const firstSeen = (sel: string) => [...(page?.querySelectorAll<HTMLElement>(sel) ?? [])].find(seen) ?? null
        const target = visible(back) && seen(back) ? back : (firstSeen('[data-init]') ?? firstSeen('[data-f]'))
        if (target) { meta?.claim(); target.focus({ preventScroll: true }) }
      })
    })
  }, [railFocused])
  const showPlaying = isTv && hasTrack
  // Med helskärmen öppen är det Spelas man står i, inte sidan under (Jerry 2026-12-18: "jag är inte längre i home").
  // Desktop saknar Spelas-posten, men sidan under ska inte heller vara markerad där (Jerry 2026-12-18, desktop).
  const inPlayer = npOpen
  // Undersida (album, artist, spellista) överst: ingen post markerad (Jerry 2026-12-18).
  const unmarked = inPlayer || subPage
  if (phone) return <PhoneTabBar section={nav.section} pick={pick} onInsetBottom={onInsetBottom} />
  const tint = tone
    ? `linear-gradient(180deg, ${rgba(tone, 0.82)} 0%, ${rgba(tone, 0.7)} 55%, ${rgba(PAGE_RGB, 0.78)} 100%)`
    : `linear-gradient(180deg, ${rgba(PAGE_RGB, 0.72)} 0%, ${rgba(PAGE_RGB, 0.86)} 100%)`
  const layer: CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' }
  const railNav = (
    <nav
      ref={rootRef}
      data-testid="music-rail"
      data-music-frame=""
      data-music-rail-glass={blur && glassImg ? '1' : undefined}
      data-music-rail-tint={tone ? `rgb(${tone.join(',')})` : undefined}
      data-music-rail-labels={labelMode}
      {...(overlay ? { 'data-music-rail-overlay': open ? 'open' : 'closed', ...(open ? {} : { inert: true, 'aria-hidden': true }) } : {})}
      {...(isTv && railFocused ? { 'data-panel-root': '' } : {})}
      onFocusCapture={isTv ? (e) => {
        const from = e.relatedTarget as HTMLElement | null
        if (from && !e.currentTarget.contains(from)) returnTo.current = from
        setRailFocused(true)
      } : undefined}
      onBlurCapture={isTv ? (e) => {
        const to = e.relatedTarget as Node | null
        if (to && e.currentTarget.contains(to)) return
        setRailFocused(false)
      } : undefined}
      style={{
        position: 'relative', overflow: 'hidden', width: dp(width), height: '100%', boxSizing: 'border-box', flexShrink: 0, display: 'flex', flexDirection: 'column',
        ...(overlay ? { position: 'absolute', left: 0, top: 0, bottom: 0, zIndex: 45, transform: open ? 'none' : 'translateX(-100%)', transition: 'transform 220ms cubic-bezier(0.2, 0.7, 0.2, 1), box-shadow 220ms ease', boxShadow: open ? '12px 0 40px rgba(0,0,0,0.55)' : 'none' } : null),
        color: TV.text, fontFamily: TV.font, borderRight: `1px solid ${TV.line}`, background: rgba(PAGE_RGB, 1),
        ...(blur ? { backdropFilter: GLASS_BLUR, WebkitBackdropFilter: GLASS_BLUR } : null),
      }}
    >
      <style data-music-rail-focus="">{RAIL_FOCUS_CSS}</style>
      {blur && glassImg ? (
        <div aria-hidden="true" style={{ ...layer, overflow: 'hidden' }}>
          <div style={{ position: 'absolute', inset: -48, backgroundImage: `url("${glassImg}")`, backgroundSize: 'cover', backgroundPosition: 'left center', filter: GLASS_BLUR, opacity: 0.85 }} />
        </div>
      ) : null}
      <div aria-hidden="true" style={{ ...layer, backgroundImage: tint, transition: 'opacity 600ms ease' }} />
      <div style={{ position: 'relative', flex: 1, minHeight: 0, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', alignItems: 'center', gap: dp(isTv ? 4 : 8), overflowY: 'auto',
        padding: `${belowTitleBar(dp(narrow ? 16 : isTv ? 28 : 36))} 0 ${dp(narrow ? 16 : isTv ? 24 : 32)}px` }}>
        <RailItem item={{ key: 'back', label: 'navBack', icon: ICON.back }} active={false} isTv={isTv} narrow={narrow} onPick={pick} labels={labelMode} {...railSteps('back', showPlaying)} />
        {/* TV: genvägen till spelaren medan något spelar (Jerry 2026-12-17: "nån genväg behövs") — bottenlisten nås annars bara genom att rulla till slutet. */}
        {showPlaying ? <RailItem item={{ key: 'playing', label: 'navPlaying', icon: ICON.playing }} active={inPlayer && showPlaying} isTv={isTv} narrow={narrow} onPick={pick} labels={labelMode} {...railSteps('playing', true)} /> : null}
        {ITEMS.map((it) => <RailItem key={it.key} item={{ ...it, icon: ICON[it.key] }} active={it.key === 'queue' ? queuePage && !inPlayer : !unmarked && it.key === nav.section} isTv={isTv} narrow={narrow} onPick={pick} labels={labelMode} {...railSteps(it.key, showPlaying)} />)}
        <div aria-hidden="true" style={{ flex: '1 1 0px' }} />
        {/* Kugghjulet är Inställningar: Källor, Ljud och Startsidan bor där (settings-layout.tsx). */}
        <RailItem item={{ key: 'sources', label: 'navSettings', icon: ICON.sources }} active={!unmarked && (nav.section === 'sources' || nav.section === 'audio' || nav.section === 'layout')} isTv={isTv} narrow={narrow} onPick={pick} labels={labelMode} {...railSteps('sources', showPlaying)} />
      </div>
    </nav>
  )
  // Dold: ingen bredd i flödet, menyn ligger som ett lager vid vänsterkanten.
  return overlay ? <div data-music-rail-slot="" style={{ width: 0, height: '100%', flexShrink: 0, position: 'relative', zIndex: 45 }}>{railNav}</div> : railNav
}

// Samma fokus som Live TV-railen (live-tv-library-frame.tsx): en inre
// accentram med glöd. Railen ligger utanför sidans TV-rot, så sidans
// TvFocusStyle når den inte.
const RAIL_FOCUS_CSS = `[data-music-frame] [data-f] { outline: none; }
:root:not([data-focus-source="pointer"]) [data-music-frame] [data-f]:focus,
:root:not([data-focus-source="pointer"]) [data-music-frame] [data-f][data-fcur="1"] { box-shadow: inset 0 0 0 2px rgb(var(--accent-500)), 0 0 24px color-mix(in srgb, rgb(var(--accent-500)) 35%, transparent) !important; }
[data-music-rail-labels="focus"] [data-music-rail-label] { opacity: 0; transition: opacity 140ms ease; }
[data-music-rail-labels="focus"] [data-f]:is(:focus, [data-fcur="1"], [data-current]) [data-music-rail-label] { opacity: 1; }`

/**
 * ▴/▾ I MENYN GÅR TILL POSTEN OVANFÖR/UNDER, aldrig ut i sidan (Jerry
 * 2026-12-17: "neråt hoppar ur rail-menyn från Search", "på Radio i railen,
 * neråt hoppar till Clear igen istället för neråt"). Motorns pilar är
 * geometriska: en knapp i sidan som låg närmare än nästa post vann. Varje
 * post pekar därför ut sina grannar; första postens ▴ och sista postens ▾
 * stannar kvar på posten själv.
 */
export function railSteps(key: Key, playing = false): { up: string; down: string } {
  const order: Key[] = ['back', ...(playing ? ['playing' as Key] : []), ...ITEMS.map((it) => it.key), 'sources']
  const i = order.indexOf(key)
  const at = (j: number) => `[data-testid="music-rail-${order[Math.max(0, Math.min(order.length - 1, j))]}"]`
  return { up: at(i - 1), down: at(i + 1) }
}

/** En post med Live TV-rälsens mått: ikonen överst, etiketten under. Posterna delar på höjden. */
function RailItem({ item, active, isTv, narrow, onPick, up, down, labels = 'always' }: { item: Item; active: boolean; isTv: boolean; narrow: boolean; onPick(k: Key): void; up: string; down: string; labels?: RailLabelMode }) {
  const { mt } = useMusicText()
  const label = mt(item.label)
  const style: CSSProperties = {
    width: dp(narrow ? ITEM_W_NARROW : ITEM_W), flex: '6 1 0px', minHeight: dp(narrow ? 44 : 60), maxHeight: dp(narrow ? ITEM_W_NARROW : isTv ? ITEM_H_TV : ITEM_H_DESKTOP), boxSizing: 'border-box',
    borderRadius: dp(narrow ? 16 : 18), display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: dp(isTv ? 4 : 5), cursor: 'pointer',
    background: active ? TV.s14 : 'transparent', color: active ? TV.text : 'rgba(243,244,248,0.62)',
  }
  return (
    <div {...station(() => onPick(item.key), undefined, { 'data-testid': `music-rail-${item.key}`, 'data-f-up': up, 'data-f-down': down, 'aria-label': label, title: label, ...(active ? { 'aria-current': 'page', 'data-current': '' } : {}) })} style={style}>
      {item.icon(dp(isTv ? 30 : 24))}
      {narrow || labels === 'off' ? null : <span data-music-rail-label="" style={{ fontSize: dp(isTv ? (label.length > 11 ? 15 : 18) : label.length > 11 ? 13 : 15), fontWeight: 600, lineHeight: 1.1, maxWidth: '100%', padding: `0 ${dp(6)}px`, boxSizing: 'border-box', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{label}</span>}
    </div>
  )
}

/** Synläget för flikraden och arket (samma regel som sidans, music-styles.tsx): zoom med resten av textskalan. */
const VISION_CSS = `:root[data-large-text]:not([data-tv='1']) [data-music-vision] { zoom: var(--lt-text, 1); }`

/** Telefonens flikrad (Jerry 2026-12-14): Hem, Sök, Bibliotek, Kö, Tillbaka. */
function PhoneTabBar({ section, pick, onInsetBottom }: { section: MusicSection; pick(k: Key): void; onInsetBottom?: (px: number) => void }) {
  // Flikraden tar färg av albumet, som menyn på skrivbordet (Jerry 2026-12-16): glas över samma suddade omslag som sidan har bakom sig.
  const phoneCover = useBackdropCover()
  const phoneCoverUrl = phoneCover ? coverUrl(phoneCover.sourceId, phoneCover.coverId, 96) : null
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
      <style data-music-vision-css="">{VISION_CSS}</style>
      <nav ref={barRef} data-testid="music-phone-tabs" data-music-frame="" data-music-vision=""
        style={{ position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 51, display: 'flex', boxSizing: 'border-box', height: 'calc(64px + env(safe-area-inset-bottom, 0px))', paddingBottom: 'env(safe-area-inset-bottom, 0px)',
          background: phoneCoverUrl ? 'rgba(8,8,10,0.55)' : 'rgba(8,8,10,0.86)', overflow: 'hidden', backdropFilter: 'blur(24px)', WebkitBackdropFilter: 'blur(24px)', borderTop: `1px solid ${TV.line}`, color: TV.text, fontFamily: TV.font }}
        {...(phoneCoverUrl ? { 'data-music-toned': '' } : null)}>
        {phoneCoverUrl ? <div aria-hidden="true" style={{ position: 'absolute', inset: -40, zIndex: -1, pointerEvents: 'none', backgroundImage: `url("${phoneCoverUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center bottom', opacity: 0.7, filter: 'blur(60px) saturate(1.2)' }} /> : null}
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
          <div data-testid="music-library-sheet" data-panel-root="" data-music-vision="" onClick={(e) => e.stopPropagation()}
            style={{ position: 'absolute', left: 0, right: 0, bottom: 0, background: phoneCoverUrl ? 'rgb(14,14,17)' : 'rgba(16,16,20,0.98)', overflow: 'hidden', isolation: 'isolate', borderRadius: '24px 24px 0 0', padding: '10px 12px calc(16px + env(safe-area-inset-bottom, 0px))', color: TV.text, fontFamily: TV.font, animation: 'lumio-music-sheet 200ms ease-out' }}>
            {/* Arket tar samma färg av albumet som sidan och flikraden. */}
            {phoneCoverUrl ? <div aria-hidden="true" data-music-sheet-tone="" style={{ position: 'absolute', inset: -60, zIndex: -1, pointerEvents: 'none', backgroundImage: `linear-gradient(rgba(0,0,0,0.55), rgba(0,0,0,0.7)), url("${phoneCoverUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', filter: 'blur(60px) saturate(1.2)' }} /> : null}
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
