import { getTvGlassMenu, useTvMode, type TvGlassMenuAction } from '@/lib/plugin-sdk'
import { station } from '../../../_shared/tv-kit/tv-ui'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { Album } from '../model'
import { MUSIC_PAGE_ID } from '../ids'
import { useMusicText } from '../music-strings'
import { useSources } from '../sources/source-store'
import { centerExpandedCard, setHeldCard, useHeldRaw } from '../ui/card-fx'
import { coverUrl } from '../ui/cover'
import { playAlbumFromCard, queueAlbumFromCard } from '../ui/music-home'
import { isFavoriteAlbum, toggleFavoriteAlbum, useFavorites } from '../library/favorites'
import { showMusicToast } from '../ui/toast'
import { checked } from '../ui/v2-parts'
import { MusicStyles } from '../ui/music-styles'
import { cachePeek, cachePut } from '../library/disk-cache'
import { loadRowContent, parseRowOption, rowTitle, type RowContent } from './row-data'

/** Det värden skickar till en hemrad (plugin-SDK:ns HomeRowProps). */
export interface AppHomeRowProps {
  onNavigate: (target: { pageId: string; params?: Record<string, string> }) => void
  layout?: 'slider' | 'grid' | 'full'
  count?: number
  sliderCardWidth?: string
  option?: string | null
  /** Radens "Fäll ut kort" i värdens Anpassa startsidan. */
  expandCards?: boolean
  /** Radens VHS-val i värdens Anpassa startsidan. */
  vhs?: 'auto' | 'focus' | 'shelf' | 'off'
}

/** Så länge hålls fingret innan kortet fälls ut (som appens långtryck). */
export const HOLD_MS = 450

/**
 * TV: SÅ MÅNGA ALBUM PÅ RADENS BREDD. Raden syns ända ut till skärmkanten,
 * cirka 1,28 radbredder, så 5,25 kolumner ger sex hela album och en bit av
 * det sjunde (Jerry 2026-12-16: "visa 7 istället för 8"). Värdens bredd gav
 * sju hela och en bit av det åttonde.
 */
export const TV_ROW_COLUMNS = 5.25
export const tvRowCardWidth = (): string => `calc((100% - ${(TV_ROW_COLUMNS - 1) * 0.75}rem) / ${TV_ROW_COLUMNS})`

const PLAY = <svg width="42%" height="42%" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" /></svg>

/**
 * MUSIKRADEN PÅ APPENS STARTSIDA. Korten bär appens egna klasser (`group` >
 * `vhs-box` > `poster-card-radius`), så blänket och VHS-fodralet följer
 * appens inställningar precis som på filmraderna; blänk är förvalet. Raden
 * följer sina egna val i värdens Anpassa startsidan, som appens andra rader
 * (Jerry 2026-12-16): "Fäll ut kort" fäller ut kortet med albumets uppgifter,
 * och VHS-valet (följ temat, vid hover, alltid, av) gäller just den här raden.
 * På pekskärm fäller ett långtryck ut kortet.
 *
 * Ett tryck på kortet öppnar albumet i Musik. Play-knappen till höger om
 * titeln startar första låten och låter sidan stå kvar: musiken spelar vidare
 * och klockans hörn visar spelaren.
 */
export function MusicAppHomeRow({ onNavigate, layout = 'slider', count = 20, sliderCardWidth = 'calc((100% - 5 * 0.75rem) / 6)', option, expandCards = false, vhs = 'auto' }: AppHomeRowProps) {
  const { mt, lang } = useMusicText()
  const tvMode = useTvMode()
  const sources = useSources()
  useFavorites()
  // TV: håll OK på ett album öppnar värdens glasmeny (spela, visa album, lägg i kö, favorit).
  const [menu, setMenu] = useState<{ title: string; element: HTMLElement; actions: TvGlassMenuAction[] } | null>(null)
  const choice = useMemo(() => parseRowOption(option), [option])
  const key = `approw|${option ?? ''}|${count}|${sources.map((s) => `${s.id}:${s.url}`).join(',')}`
  const [content, setContent] = useState<RowContent | null>(() => cachePeek<RowContent>(key) ?? null)
  useEffect(() => {
    if (sources.length === 0) { setContent(null); return }
    let live = true
    setContent(cachePeek<RowContent>(key) ?? null)
    loadRowContent(choice, count, sources).then((c) => { if (!live) return; if (c.albums.length > 0) cachePut(key, c); setContent(c) }, () => {})
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])

  /*
    KORTETS BREDD I PIXLAR. Värden ger bredden som ett CSS-uttryck med procent
    av radens bredd. Ett kort som ska kunna fällas ut kan inte ha den bredden
    själv (då växer omslaget med kortet), så en osynlig mall i raden bär
    uttrycket och korten får dess uppmätta bredd.
  */
  const sizerRef = useRef<HTMLDivElement | null>(null)
  const [cardPx, setCardPx] = useState(0)
  const hasContent = !!content && content.albums.length > 0
  useEffect(() => {
    const el = sizerRef.current
    if (!el) return
    const read = () => setCardPx(Math.round(el.getBoundingClientRect().width))
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [hasContent, layout, sliderCardWidth])

  /*
    PEKSKÄRM: ett långtryck fäller ut kortet (ingen hover finns); trycket som
    följer på långtrycket öppnar inte albumet. Ett tryck utanför stänger.
  */
  const heldRaw = useHeldRaw()
  const heldId = heldRaw && heldRaw.startsWith('approw:') ? heldRaw.slice(7) : null
  const suppressClick = useRef(false)
  const holdTimer = useRef(0)
  const hold = (id: string) => ({
    onPointerDown: (e: React.PointerEvent) => {
      if (e.pointerType === 'mouse') return
      const card = e.currentTarget as HTMLElement
      window.clearTimeout(holdTimer.current)
      holdTimer.current = window.setTimeout(() => { suppressClick.current = true; const opening = heldId !== id; setHeldCard(opening ? `approw:${id}` : null); if (opening) centerExpandedCard(card) }, HOLD_MS)
    },
    onPointerUp: () => window.clearTimeout(holdTimer.current),
    onPointerCancel: () => window.clearTimeout(holdTimer.current),
    onPointerLeave: () => window.clearTimeout(holdTimer.current),
    onContextMenu: (e: React.MouseEvent) => e.preventDefault(),
  })

  if (sources.length === 0 || !content || content.albums.length === 0) return null
  const slider = layout === 'slider'
  // TV: appens `--card-radius` kan vara 0 px; appens egna TV-kort har ett golv på 12 enheter (index.css). Samma golv här, annars stod albumen med vassa hörn på TV:ns startsida (Jerry 2026-12-16).
  const cardRadius = tvMode ? 'max(var(--card-radius, 0px), calc(12 * var(--tv-u, 1px)))' : 'var(--card-radius, 8px)'
  // Värdens bredd rakt av: den räknas ur radens "Kort i remsan" (Jerry 2026-12-16: fem valda blev åtta, för att bredden var låst till högst 12 rem).
  const width = !slider ? '100%' : tvMode ? tvRowCardWidth() : sliderCardWidth
  const px = slider && cardPx > 0 ? cardPx : 0
  const expand = expandCards && px > 0
  const cardFx = expand ? 'expand' : 'glare'
  // Ett utfällt kort vrids aldrig (som appens egna); annars radens VHS-val, inget attribut när det följer temat.
  const rowVhs = expand ? 'off' : vhs === 'auto' ? undefined : vhs
  const open = (a: Album) => onNavigate({ pageId: MUSIC_PAGE_ID, params: { album: a.id, source: a.sourceId } })
  const openMenu = (a: Album, element: HTMLElement) => setMenu({
    title: a.title,
    element,
    actions: [
      { key: 'play', label: mt('play'), run: () => playAlbumFromCard(a, mt('playbackError')) },
      { key: 'view', label: mt('viewAlbum'), run: () => open(a) },
      { key: 'queue', label: mt('addToQueue'), run: () => queueAlbumFromCard(a, mt('addToQueue'), mt('playbackError')) },
      { key: 'favorite', label: checked(mt('favorite'), isFavoriteAlbum(a)), run: () => { void toggleFavoriteAlbum(a).then((on) => showMusicToast(mt(on ? 'savedToFavorites' : 'removedFromFavorites'))) } },
    ],
  })
  const GlassMenu = tvMode ? getTvGlassMenu() : null
  return (
    <section data-testid="music-app-row" data-music-app-row="">
      <MusicStyles />
      <div className="mb-4 flex items-end justify-between gap-3">
        <h2 data-home-row-title="" className="truncate font-semibold text-white" style={{ fontSize: 'var(--home-row-heading, 1.25rem)', letterSpacing: '-0.2px' }}>
          {rowTitle(lang, choice, content.name)}
        </h2>
      </div>
      <div data-row="" className={slider ? 'thin-slider-scrollbar flex gap-3 overflow-x-auto pb-3' : undefined}
        style={slider ? { position: 'relative' } : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(8.5rem, 1fr))', gap: '0.75rem' }}>
        {slider ? <div ref={sizerRef} aria-hidden="true" style={{ position: 'absolute', left: 0, top: 0, width, height: 0, visibility: 'hidden', pointerEvents: 'none' }} /> : null}
        {content.albums.map((a) => {
          const src = coverUrl(a.sourceId, a.coverId, 480)
          const meta = [a.artist, a.year].filter(Boolean).join(' · ')
          const facts = [a.year, a.genre].filter(Boolean).join(' · ')
          const length = [a.songCount ? (a.songCount === 1 ? mt('songsOne') : mt('songs', { count: a.songCount })) : '', a.durationSec ? mt('minutes', { count: Math.round(a.durationSec / 60) }) : ''].filter(Boolean).join(' · ')
          const art = (
            <div className="vhs-box" data-row-vhs={rowVhs} style={{ width: px || '100%', flexShrink: 0 }}>
              <span className="vhs-spine" aria-hidden="true"><span>{a.title}</span></span>
              <span data-music-vinyl="" aria-hidden="true" />
              <div className="poster-card-radius" data-music-card-art="" style={{ position: 'relative', overflow: 'hidden', borderRadius: cardRadius, aspectRatio: '1', background: 'rgba(255,255,255,0.06)' }}>
                {src ? <img src={src} alt="" loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} /> : null}
              </div>
            </div>
          )
          return (
            <div key={`${a.sourceId}:${a.id}`} style={{ ['--music-expand-w' as never]: '16rem', flex: 'none', minWidth: 0, width: px ? undefined : width, display: 'flex', flexDirection: 'column' }}>
              <div role="button" tabIndex={0} data-f="" data-tv-card="" data-testid={`music-app-row-album-${a.id}`} className="group" data-music-card="" data-fx={cardFx} aria-label={`${a.title} – ${a.artist}`}
                {...(expand ? hold(`${a.sourceId}:${a.id}`) : null)} {...(expand && heldId === `${a.sourceId}:${a.id}` ? { 'data-fx-on': '1' } : null)}
                onClick={() => { if (suppressClick.current) { suppressClick.current = false; return } open(a) }} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); open(a) } }}
                {...(tvMode ? station(() => open(a), (el) => openMenu(a, el)) : null)}
                style={{ cursor: 'pointer', borderRadius: cardRadius, outlineOffset: 2 }}>
                {expand ? (
                  <div data-music-expand-shell="" style={{ display: 'flex', alignItems: 'stretch', borderRadius: cardRadius }}>
                    {art}
                    <div data-music-expand="">
                      <div style={{ width: 'max-content', minWidth: '8.25rem', maxWidth: 'var(--music-expand-w)', height: '100%', boxSizing: 'border-box', padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.25rem', textAlign: 'left' }}>
                        <div style={{ fontSize: '0.95rem', fontWeight: 700, lineHeight: 1.25, color: '#fff', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{a.title}</div>
                        <div style={{ fontSize: '0.8125rem', color: 'rgba(226,232,240,0.85)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.artist}</div>
                        {facts ? <div style={{ fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(203,213,225,0.6)', marginTop: '0.25rem' }}>{facts}</div> : null}
                        {length ? <div style={{ fontSize: '0.78rem', color: 'rgba(203,213,225,0.75)' }}>{length}</div> : null}
                      </div>
                    </div>
                  </div>
                ) : art}
              </div>
              {/* Samma mall som appens radkort: spärrad versalrad, sedan titeln — med play till höger om titeln. */}
              <div style={{ width: px || '100%', boxSizing: 'border-box', padding: '0.625rem 0.25rem 0 0.625rem', display: 'flex', alignItems: 'flex-end', gap: '0.5rem' }}>
                <div style={{ flex: 1, minWidth: 0 }}>
                  {meta ? <div style={{ fontSize: '0.5625rem', textTransform: 'uppercase', letterSpacing: '0.22em', color: 'rgba(203,213,225,0.6)', lineHeight: 1.5, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta}</div> : null}
                  <div style={{ marginTop: 2, fontSize: '0.8rem', fontWeight: 600, lineHeight: 1.375, color: '#fff', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{a.title}</div>
                </div>
                {/* TV: ingen play-knapp under kortet (Jerry 2026-12-16); spela ligger i hållmenyn. */}
                {tvMode ? null : <div role="button" tabIndex={0} data-f="" data-testid={`music-app-row-play-${a.id}`} aria-label={`${mt('play')}: ${a.title}`} title={mt('play')}
                  onClick={() => playAlbumFromCard(a, mt('playbackError'))} onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); playAlbumFromCard(a, mt('playbackError')) } }}
                  style={{ width: '1.875rem', height: '1.875rem', borderRadius: 999, flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: '#fff', color: '#000' }}>
                  {PLAY}
                </div>}
              </div>
            </div>
          )
        })}
      </div>
      {menu && GlassMenu ? <GlassMenu target={menu} onClose={() => setMenu(null)} /> : null}
    </section>
  )
}
