import { MUSIC_ACC_TEXT } from './accent'
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react"
import { Icons, TV, cardStyle, station } from '../../../_shared/tv-kit/tv-ui'
import { useTvMode } from '@/lib/plugin-sdk'
import type { Album, MusicSource, Track } from '../model'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { musicPlayer } from '../player/engine'
import { clientFor, listSources } from '../sources/source-store'
import { listFavoriteTracks, useFavorites } from '../library/favorites'
import { listPlayStats, usePlayStats } from '../library/play-stats'
import { MOODS, buildMixes, moodTracks, seededShuffle, yearsIn, type Mix, type MixId, type Mood } from '../library/mixes'
import { Cover, coverUrl, tvSize, type Platform } from './cover'
import { useCoverTone } from './cover-tone'
import { setFeaturedBackdrop } from './backdrop-store'
import { requestNowPlaying } from './music-nav'
import { useAsync } from './use-async'
import { checked, useChoiceMenu } from './v2-parts'
import { showMusicToast } from './toast'

/** Album ur urvalets låtar (för Slumpat album och utvalda album). */
export function albumsFromPool(pool: Track[]): Album[] {
  const seen = new Set<string>()
  const out: Album[] = []
  for (const t of pool) {
    if (!t.albumId) continue
    const k = `${t.sourceId}:${t.albumId}`
    if (seen.has(k)) continue
    seen.add(k)
    out.push({ id: t.albumId, sourceId: t.sourceId, title: t.album, artist: t.artist, ...(t.year ? { year: t.year } : {}), ...(t.genre ? { genre: t.genre } : {}), ...(t.coverId ? { coverId: t.coverId } : {}) })
  }
  return out
}

/** Upp till fem album för dagen: de tre nyaste och två ur samlingen. */
export function featuredAlbums(newest: Album[], pool: Track[], now = Date.now()): Album[] {
  const day = new Date(now).toDateString()
  const fromPool = seededShuffle(albumsFromPool(pool), `featured:${day}`)
  const out: Album[] = []
  const seen = new Set<string>()
  for (const a of [...newest.slice(0, 3), ...fromPool]) {
    const k = `${a.sourceId}:${a.id}`
    if (seen.has(k) || !a.coverId) continue
    seen.add(k)
    out.push(a)
    if (out.length >= 5) break
  }
  return out
}

function shuffledCopy<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!] }
  return out
}

async function albumTracks(a: Album): Promise<Track[]> {
  const src = listSources().find((s) => s.id === a.sourceId)
  if (!src) return []
  try { return (await clientFor(src).album(a.id)).tracks } catch { return [] }
}

/* ---------- Utvalt album ---------- */

export function FeaturedAlbum({ albums, platform, openAlbum, bare = false, corner }: { albums: Album[]; platform: Platform; openAlbum(a: Album): void; /** Utan ruta och luft: albumet står direkt på sidans bakgrund (skrivbordet, Jerry 2026-12-15). */ bare?: boolean; /** Nedre vänstra hörnet (Festläge). */ corner?: ReactNode }) {
  const { mt } = useMusicText()
  const [index, setIndex] = useState(0)
  const a = albums[Math.min(index, albums.length - 1)]
  const tone = useCoverTone(a ? coverUrl(a.sourceId, a.coverId, 64) : null)
  const detail = useAsync(async () => (a ? albumTracks(a) : []), [a?.sourceId, a?.id])
  // TV: när albumet kommit (hemmet laddas i efterhand) och inget har fokus tar Spela-knappen det, så fjärren har en startpunkt.
  const bareRef = useRef<HTMLDivElement | null>(null)
  const ready = !!a
  useEffect(() => {
    if (platform !== 'tv' || !bare || !ready) return
    const id = setTimeout(() => {
      const active = document.activeElement
      if (active && active !== document.body) return
      bareRef.current?.querySelector<HTMLElement>('[data-init]')?.focus({ preventScroll: true })
    }, 0)
    return () => clearTimeout(id)
  }, [platform, bare, ready])
  // Sidans och menyns bakgrund innan något spelas.
  useEffect(() => { setFeaturedBackdrop(a?.sourceId, a?.coverId) }, [a?.sourceId, a?.coverId])
  if (!a) return null
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const tracks = detail.data ?? []
  const first = tracks[0]
  const tags = [a.year ?? first?.year, a.genre ?? first?.genre, tracks.length ? mt('songs', { count: tracks.length }) : a.songCount ? mt('songs', { count: a.songCount }) : '', first?.suffix?.toUpperCase()]
    .filter((x): x is string | number => x !== undefined && x !== '')
  const color = tone ?? 'rgb(var(--accent-500))'
  const play = () => { if (!tracks.length) return; musicPlayer.play(tracks, 0, a.title); if (platform === 'desktop') requestNowPlaying() }
  const enqueue = () => { for (const t of tracks) musicPlayer.dispatch({ type: 'enqueue', track: t }) }
  const step = (d: number) => setIndex((i) => (i + d + albums.length) % albums.length)
  const bg = `linear-gradient(90deg, rgba(8,8,10,0.72) 0%, rgba(8,8,10,0.35) 55%, rgba(8,8,10,0.15) 100%), linear-gradient(135deg, ${color} 0%, rgba(20,20,24,1) 120%)`

  if (phone) {
    return (
      <div data-testid="music-featured" style={{ borderRadius: 22, background: bg, padding: 16, display: 'flex', flexDirection: 'column', gap: 14, position: 'relative', overflow: 'hidden' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start' }}>
          <div {...station(() => openAlbum(a), undefined, { 'data-testid': 'music-featured-open' })} style={{ cursor: 'pointer' }}>
            <Cover sourceId={a.sourceId} coverId={a.coverId} title={a.title} size={132} radius={14} style={{ boxShadow: '0 16px 40px rgba(0,0,0,0.45)' }} />
          </div>
          {albums.length > 1 ? <Pager count={albums.length} index={index} step={step} platform={platform} /> : null}
        </div>
        <div style={{ display: 'flex', alignItems: 'flex-end', gap: 12 }}>
          <div style={{ flex: 1, minWidth: 0 }}>
            <Eyebrow platform={platform}>{mt('fromCollection')}</Eyebrow>
            <div style={{ fontSize: 26, fontWeight: 800, lineHeight: 1.1, overflowWrap: 'anywhere' }}>{a.title}</div>
            <div style={{ fontSize: 14, color: TV.muted, marginTop: 2 }}>{[a.artist, a.year].filter(Boolean).join(' · ')}</div>
          </div>
          <div {...station(play, undefined, { 'data-testid': 'music-featured-play', 'aria-label': mt('playAlbum') })} style={{ width: 52, height: 52, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>
            <Icons.Play size={22} />
          </div>
        </div>
      </div>
    )
  }

  const coverSize = tv ? 320 : 300
  if (bare) {
    return (
      <div ref={bareRef} data-testid="music-featured" data-featured-bare="" style={{ display: 'flex', flexDirection: 'column', gap: tv ? 22 : 16 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: tv ? 48 : 32 }}>
          <div {...station(() => openAlbum(a), undefined, { 'data-testid': 'music-featured-open' })} style={{ cursor: 'pointer', borderRadius: 18, flexShrink: 0 }}>
            <Cover sourceId={a.sourceId} coverId={a.coverId} title={a.title} size={tv ? 320 : 220} radius={tv ? 18 : 12} style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' }} />
          </div>
          <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: tv ? 14 : 12 }}>
            <Eyebrow platform={platform}>{mt('fromCollection')}</Eyebrow>
            <div style={{ fontSize: tv ? 64 : 40, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.02, overflowWrap: 'anywhere' }}>{a.title}</div>
            <div style={{ fontSize: tv ? 26 : 15, color: TV.muted }}>{a.artist}</div>
            {tags.length ? (
              <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                {tags.map((tag) => <span key={String(tag)} style={{ fontSize: tv ? 19 : 11, fontWeight: tv ? 600 : 500, padding: tv ? '5px 14px' : '2px 9px', borderRadius: 999, background: 'rgba(0,0,0,0.35)', border: `1px solid ${TV.lineCard}` }}>{tag}</span>)}
              </div>
            ) : null}
            <div style={{ display: 'flex', gap: tv ? 12 : 10, flexWrap: 'wrap', alignItems: 'center', marginTop: tv ? 8 : 6 }}>
              <Pill testId="music-featured-play" onPress={play} variant="white" platform={platform} small={!tv} init={tv}><Icons.Play size={tv ? 22 : 12} />{mt('playAlbum')}</Pill>
              <Pill testId="music-featured-queue" onPress={enqueue} variant="glass" platform={platform} small={!tv}>{mt('addToQueue')}</Pill>
              <Pill testId="music-featured-view" onPress={() => openAlbum(a)} variant="text" platform={platform} small={!tv}>{mt('viewAlbum')}</Pill>
            </div>
          </div>
        </div>
        {corner || albums.length > 1 ? (
          <div style={{ display: 'flex', alignItems: 'center', gap: 12, minHeight: tv ? 56 : 40 }}>
            {corner}
            {albums.length > 1 ? <div style={{ marginLeft: 'auto' }}><Pager count={albums.length} index={index} step={step} platform={platform} /></div> : null}
          </div>
        ) : null}
      </div>
    )
  }
  return (
    <div data-testid="music-featured" style={{ borderRadius: 26, background: bg, minHeight: tv ? 420 : 400, padding: tv ? 48 : 44, boxSizing: 'border-box', display: 'flex', alignItems: 'center', gap: tv ? 48 : 44, position: 'relative', overflow: 'hidden', border: `1px solid ${TV.line}` }}>
      <div {...station(() => openAlbum(a), undefined, { 'data-testid': 'music-featured-open' })} style={{ cursor: 'pointer', borderRadius: 18, flexShrink: 0 }}>
        <Cover sourceId={a.sourceId} coverId={a.coverId} title={a.title} size={coverSize} radius={18} style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' }} />
      </div>
      <div style={{ minWidth: 0, flex: 1, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <Eyebrow platform={platform}>{mt('fromCollection')}</Eyebrow>
        <div style={{ fontSize: tv ? 64 : 64, fontWeight: 700, letterSpacing: '-0.02em', lineHeight: 1.02, overflowWrap: 'anywhere' }}>{a.title}</div>
        <div style={{ fontSize: tv ? 26 : 22, color: TV.muted }}>{a.artist}</div>
        {tags.length ? (
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            {tags.map((tag) => <span key={String(tag)} style={{ fontSize: tv ? 19 : 14, fontWeight: 600, padding: tv ? '5px 14px' : '4px 12px', borderRadius: 999, background: 'rgba(0,0,0,0.35)', border: `1px solid ${TV.lineCard}` }}>{tag}</span>)}
          </div>
        ) : null}
        <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', alignItems: 'center', marginTop: 8 }}>
          <Pill testId="music-featured-play" onPress={play} variant="white" platform={platform}><Icons.Play size={tv ? 22 : 18} />{mt('playAlbum')}</Pill>
          <Pill testId="music-featured-queue" onPress={enqueue} variant="glass" platform={platform}>{mt('addToQueue')}</Pill>
          <Pill testId="music-featured-view" onPress={() => openAlbum(a)} variant="text" platform={platform}>{mt('viewAlbum')}</Pill>
        </div>
      </div>
      {albums.length > 1 ? <div style={{ position: 'absolute', right: tv ? 40 : 32, bottom: tv ? 36 : 28 }}><Pager count={albums.length} index={index} step={step} platform={platform} /></div> : null}
    </div>
  )
}

function Eyebrow({ children, platform }: { children: ReactNode; platform: Platform }) {
  return <div style={{ fontSize: tvSize(platform, 11, 11, 17), fontWeight: 700, letterSpacing: '0.14em', color: TV.text, textTransform: 'uppercase' }}>{children}</div>
}

function Pill({ children, onPress, variant, testId, platform, small = false, init = false }: { children: ReactNode; onPress(): void; variant: 'white' | 'glass' | 'text'; testId: string; platform: Platform; /** Skrivbordets mindre knapp (36 px, text 13). */ small?: boolean; /** TV: sidans första fokus. */ init?: boolean }) {
  const tv = platform === 'tv'
  const look = variant === 'white' ? { background: '#fff', color: '#111' } : variant === 'glass' ? { background: 'rgba(255,255,255,0.14)', color: TV.text, border: `1px solid ${TV.lineCard}` } : { background: 'transparent', color: TV.text }
  return (
    <div {...station(onPress, undefined, { 'data-testid': testId, ...(init ? { 'data-init': '' } : {}) })} style={{ minHeight: tv ? 56 : small ? 36 : 48, padding: tv ? '8px 28px' : small ? '4px 18px' : '8px 22px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: small ? 8 : 10, fontSize: tv ? 21 : small ? 13 : 17, fontWeight: 600, cursor: 'pointer', lineHeight: 1.2, ...look }}>
      {children}
    </div>
  )
}

function Pager({ count, index, step, platform }: { count: number; index: number; step(d: number): void; platform: Platform }) {
  const { mt } = useMusicText()
  const tv = platform === 'tv'
  const arrow = (d: -1 | 1) => (
    <div {...station(() => step(d), undefined, { 'data-testid': `music-featured-${d < 0 ? 'prev' : 'next'}`, 'aria-label': d < 0 ? mt('previous') : mt('next') })}
      style={{ width: tv ? 56 : platform === 'desktop' ? 30 : 40, height: tv ? 56 : platform === 'desktop' ? 30 : 40, borderRadius: 999, background: 'rgba(0,0,0,0.35)', border: `1px solid ${TV.lineCard}`, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
      <svg width={tv ? 24 : 18} height={tv ? 24 : 18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" style={{ transform: d < 0 ? 'scaleX(-1)' : undefined }}><path d="M9 6l6 6-6 6" /></svg>
    </div>
  )
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      {platform !== 'phone' ? (
        <div aria-hidden="true" style={{ display: 'flex', gap: 6, marginRight: 6 }}>
          {Array.from({ length: count }, (_, i) => <span key={i} style={{ width: i === index ? 28 : 8, height: 8, borderRadius: 999, background: i === index ? '#fff' : 'rgba(255,255,255,0.35)', transition: 'width 160ms ease-out' }} />)}
        </div>
      ) : null}
      {arrow(-1)}{arrow(1)}
    </div>
  )
}

/* ---------- Snabbval ---------- */

const ICON = {
  shuffle: <path d="M3 7h3.5c2 0 3.2 1 4.3 2.6l2.4 3.8C14.3 15 15.5 16 17.5 16H21M3 16h3.5c1.2 0 2.1-.4 2.9-1.1M14.6 8.1c.8-.7 1.7-1.1 2.9-1.1H21M18 4l3 3-3 3M18 13l3 3-3 3" />,
  dice: <><rect x="4" y="4" width="16" height="16" rx="3.5" /><circle cx="9" cy="9" r="1.2" fill="currentColor" /><circle cx="15" cy="15" r="1.2" fill="currentColor" /><circle cx="12" cy="12" r="1.2" fill="currentColor" /></>,
  heart: <path d="M12 20.3s-7.6-4.6-7.6-10.1A4.4 4.4 0 0 1 12 7.4a4.4 4.4 0 0 1 7.6 2.8c0 5.5-7.6 10.1-7.6 10.1z" />,
  clock: <><circle cx="12" cy="12" r="8.5" /><path d="M12 7.5V12l3 2" /></>,
}

export function QuickPicks({ platform, sources, pool, albums, songTotal, openAlbum, pushLayer, openParty }: {
  platform: Platform; sources: MusicSource[]; pool: Track[]; albums: Album[]; songTotal?: number; openAlbum(a: Album): void; pushLayer: (close: () => void) => () => void
  /** Skrivbordet: Festläge står som ett eget piller i raden (Jerry 2026-12-15). */
  openParty?: () => void
}) {
  const { mt, lang } = useMusicText()
  useFavorites()
  const favorites = listFavoriteTracks()
  const menu = useChoiceMenu(platform, pushLayer)
  const timeRef = useRef<HTMLElement | null>(null)
  const phone = platform === 'phone'

  const shuffleAll = async () => {
    const per = await Promise.all(sources.map((s) => clientFor(s).randomSongs(100).catch(() => [] as Track[])))
    const all = shuffledCopy(per.flat())
    if (all.length) musicPlayer.play(all, 0, mt('shuffleAll'))
  }
  const randomAlbum = () => {
    const list = [...albumsFromPool(pool), ...albums]
    if (list.length) openAlbum(list[Math.floor(Math.random() * list.length)]!)
  }
  const playFavorites = () => {
    if (favorites.length === 0) { showMusicToast(mt('favoritesEmpty')); return }
    musicPlayer.play(favorites, 0, mt('favorites'))
  }
  const playYear = async (year: number) => {
    const fromPool = pool.filter((t) => t.year === year)
    const yearAlbums = [...albums, ...albumsFromPool(pool)].filter((a) => a.year === year).slice(0, 3)
    const extra = (await Promise.all(yearAlbums.map(albumTracks))).flat()
    const seen = new Set<string>()
    const all = shuffledCopy([...fromPool, ...extra]).filter((t) => { const k = `${t.sourceId}:${t.id}`; if (seen.has(k)) return false; seen.add(k); return true })
    if (all.length) musicPlayer.play(all, 0, String(year))
  }
  const timeMachine = (el: HTMLElement | null) => {
    const years = yearsIn(pool, albums)
    if (years.length === 0) { showMusicToast(mt('noYears')); return }
    menu.open(mt('pickYear'), el ?? timeRef.current, years.slice(0, 40).map((y) => ({ key: String(y), label: checked(String(y), false), run: () => { void playYear(y) } })))
  }

  const tiles: Array<{ id: string; icon: ReactNode; title: string; sub: string; run(el: HTMLElement | null): void }> = [
    { id: 'shuffle', icon: ICON.shuffle, title: mt('shuffleAll'), sub: songTotal ? mt('songs', { count: songTotal.toLocaleString(lang) }) : '', run: () => { void shuffleAll() } },
    { id: 'random', icon: ICON.dice, title: mt('randomAlbum'), sub: mt('randomAlbumSub'), run: randomAlbum },
    { id: 'favorites', icon: ICON.heart, title: mt('favorites'), sub: favorites.length ? mt('songs', { count: favorites.length }) : mt('favoritesEmpty'), run: playFavorites },
    { id: 'time', icon: ICON.clock, title: mt('timeMachine'), sub: mt('timeMachineSub'), run: timeMachine },
  ]
  // Skrivbord och TV: piller på en rad, utan underrad (Jerry 2026-12-15). TV: Live TV:s knappmått (56 hög, text 21).
  if (platform !== 'phone') {
    const tvPills = platform === 'tv'
    return (
      <>
        <div data-testid="music-quick-row" style={{ display: 'flex', flexWrap: 'wrap', gap: tvPills ? 12 : 8 }}>
          {tiles.map((tile) => <QuickPill key={tile.id} id={tile.id} icon={tile.icon} title={tile.title} run={tile.run} tv={tvPills} />)}
          {openParty ? <QuickPill id="party" testId="music-open-party" icon={<><path d="M5 21l3.5-11L16 17.5z" /><path d="M14 4l.6 1.9L16.5 6.5l-1.9.6L14 9l-.6-1.9L11.5 6.5l1.9-.6zM19 11v2M18 12h2M19.5 3.5v2M18.5 4.5h2" /></>} title={mt('party')} run={() => openParty()} tv={tvPills} /> : null}
        </div>
        {menu.node}
      </>
    )
  }
  return (
    <>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap: phone ? 10 : 18 }}>
        {tiles.map((tile) => <QuickTile key={tile.id} {...tile} platform={platform} />)}
      </div>
      {menu.node}
    </>
  )
}

function QuickPill({ id, icon, title, run, testId, tv = false }: { id: string; icon: ReactNode; title: string; run(el: HTMLElement | null): void; testId?: string; tv?: boolean }) {
  const ref = useRef<HTMLDivElement | null>(null)
  return (
    <div ref={ref} {...station(() => run(ref.current), undefined, { 'data-testid': testId ?? `music-quick-${id}` })}
      style={{ height: tv ? 56 : 34, boxSizing: 'border-box', padding: tv ? '0 26px 0 20px' : '0 16px 0 12px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: tv ? 12 : 8, cursor: 'pointer', whiteSpace: 'nowrap',
        background: TV.s06, border: `1px solid ${TV.line}`, fontSize: tv ? 21 : 13, fontWeight: tv ? 600 : 500, color: TV.text }}>
      <svg width={tv ? 22 : 14} height={tv ? 22 : 14} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ color: TV.acc, flexShrink: 0 }}>{icon}</svg>
      {title}
    </div>
  )
}

function QuickTile({ id, icon, title, sub, run, platform }: { id: string; icon: ReactNode; title: string; sub: string; run(el: HTMLElement | null): void; platform: Platform }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const tv = platform === 'tv'
  const phone = platform === 'phone'
  const box = phone ? 40 : tv ? 60 : 54
  return (
    <div ref={ref} {...station(() => run(ref.current), undefined, { 'data-testid': `music-quick-${id}` })} style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: phone ? 10 : 16, padding: phone ? 10 : tv ? 18 : 16, cursor: 'pointer', minWidth: 0 }}>
      <div style={{ width: box, height: box, borderRadius: phone ? 10 : 14, background: TV.accMix(18), color: MUSIC_ACC_TEXT, display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <svg width={box * 0.48} height={box * 0.48} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round">{icon}</svg>
      </div>
      <div style={{ minWidth: 0 }}>
        <div style={{ fontSize: tvSize(platform, 14, 19, 23), fontWeight: 600, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{title}</div>
        {sub ? <div style={{ fontSize: tvSize(platform, 12, 15, 19), color: TV.dim, lineHeight: 1.3 }}>{sub}</div> : null}
      </div>
    </div>
  )
}

/* ---------- Mixar ---------- */

const MIX_NAME: Record<MixId, MusicStringKey> = { evening: 'mixEvening', morning: 'mixMorning', focus: 'mixFocus', discover: 'mixDiscover', rediscover: 'mixRediscover' }
const MIX_HUE: Record<MixId, number> = { evening: 12, morning: 40, focus: 190, discover: 145, rediscover: 275 }
/** Skrivbordet: en platt färg per mix (glas provades och valdes bort, Jerry 2026-12-15). */
const MIX_FLAT: Record<MixId, string> = { evening: '#5a2a22', morning: '#6b5320', focus: '#1f4a52', discover: '#2f4f37', rediscover: '#45305e' }

export function useMixes(pool: Track[]): Mix[] {
  usePlayStats()
  const stats = listPlayStats()
  return useMemo(() => buildMixes({ pool, stats, now: Date.now() }), [pool, stats])
}

export function MixCard({ mix, platform, init = false, index }: { mix: Mix; platform: Platform; init?: boolean; /** Platsen i raden (0 först): biljettens nummer på skrivbordet. */ index?: number }) {
  const { mt } = useMusicText()
  const tv = useTvMode()
  const size = tvSize(platform, 176, 300, 300)
  const h = MIX_HUE[mix.id]
  const name = mt(MIX_NAME[mix.id])
  if (platform !== 'phone') {
    /*
      BILJETTEN (Jerry 2026-12-15, efter en förebild): ett platt kort med en
      talong till höger — streckad perforering, två hack i kanten och
      play-knappen i talongen. Hacken är riktiga hål (mask), så sidans bakgrund
      syns igenom. Korten delar på raden: alla syns utan att rulla.
    */
    // TV: samma biljett i TV-mått (namnet 26, etiketten 15, play 52).
    const big = platform === 'tv'
    const STUB = big ? 104 : 68
    const HOLE = big ? 10 : 7
    const notch = (y: string) => `radial-gradient(circle ${HOLE}px at calc(100% - ${STUB}px) ${y}, transparent ${HOLE - 0.5}px, #000 ${HOLE}px)`
    const mask = `${notch('0')}, ${notch('100%')}`
    return (
      <div {...station(() => musicPlayer.play(mix.tracks, 0, name), undefined, { 'data-testid': `music-mix-${mix.id}`, 'data-music-mix-flat': '', 'aria-label': `${mt('play')} ${name}`, ...(init ? { 'data-init': '' } : {}) })}
        style={{ flex: '1 1 0px', minWidth: big ? 300 : 190, height: big ? 150 : 96, borderRadius: big ? 18 : 12, cursor: 'pointer', position: 'relative', overflow: 'hidden', boxSizing: 'border-box', display: 'flex', background: MIX_FLAT[mix.id],
          WebkitMaskImage: mask, maskImage: mask, WebkitMaskComposite: 'source-in', maskComposite: 'intersect' }}>
        <div style={{ flex: 1, minWidth: 0, padding: big ? '20px 22px 20px 24px' : '12px 14px 12px 16px', display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
          <div style={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between', gap: 8, fontSize: big ? 15 : 9, fontWeight: 700, letterSpacing: big ? '0.14em' : '0.18em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.78)', whiteSpace: 'nowrap' }}>
            <span>{`${mt('mixLabel')} · ${mt('mixToday')}`}</span>
            {index !== undefined ? <span data-testid={`music-mix-no-${mix.id}`} style={{ fontVariantNumeric: 'tabular-nums' }}>{`№ ${String(index + 1).padStart(2, '0')}`}</span> : null}
          </div>
          <div style={{ fontSize: big ? 26 : 18, fontWeight: 600, lineHeight: 1.15, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{name}</div>
        </div>
        <div aria-hidden="true" style={{ width: STUB, flexShrink: 0, boxSizing: 'border-box', borderLeft: `${big ? 2 : 1.5}px dashed rgba(255,255,255,0.38)`, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          <div style={{ width: big ? 52 : 34, height: big ? 52 : 34, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
            <Icons.Play size={big ? 20 : 13} />
          </div>
        </div>
      </div>
    )
  }
  return (
    <div {...station(() => musicPlayer.play(mix.tracks, 0, name), undefined, { 'data-testid': `music-mix-${mix.id}`, 'aria-label': `${mt('play')} ${name}`, ...(init ? { 'data-init': '' } : {}) })}
      style={{ width: size, height: size, flexShrink: 0, borderRadius: platform === 'phone' ? 16 : 20, cursor: 'pointer', position: 'relative', overflow: 'hidden', padding: platform === 'phone' ? 14 : 22, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'space-between',
        background: `radial-gradient(circle at 25% 20%, hsl(${h} 75% 62%) 0%, transparent 60%), linear-gradient(160deg, hsl(${h} 62% 46%) 0%, hsl(${(h + 30) % 360} 55% 22%) 100%)`, boxShadow: '0 16px 40px rgba(0,0,0,0.35)' }}>
      {/* Play-knappen uppe till höger: namnet nere får hela bredden och bryts aldrig mitt i ett ord. */}
      <div style={{ display: 'flex', alignItems: 'flex-start', justifyContent: 'space-between', gap: 10 }}>
        <div style={{ fontSize: tvSize(platform, 11, 14, 17), fontWeight: 800, letterSpacing: '0.16em', opacity: 0.85 }}>{mt('mixLabel').toUpperCase()}</div>
        <div aria-hidden="true" style={{ width: tv ? 56 : platform === 'phone' ? 36 : 48, height: tv ? 56 : platform === 'phone' ? 36 : 48, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
          <Icons.Play size={platform === 'phone' ? 16 : 22} />
        </div>
      </div>
      <div style={{ fontSize: tvSize(platform, 24, 42, 42), fontWeight: 800, lineHeight: 1.02, letterSpacing: '-0.02em', overflowWrap: 'break-word', hyphens: 'auto', textShadow: '0 2px 12px rgba(0,0,0,0.25)' }}>{name}</div>
    </div>
  )
}

/* ---------- Stämningar ---------- */

const MOOD_NAME: Record<Mood['id'], MusicStringKey> = { calm: 'moodCalm', energy: 'moodEnergy', party: 'moodParty', acoustic: 'moodAcoustic' }
const MOOD_HUE: Record<Mood['id'], number> = { calm: 205, energy: 352, party: 300, acoustic: 32 }
/** Skrivbordets rullbandskort: kortets färg och spolarnas hål i samma ton, mörkare. */
const MOOD_REEL: Record<Mood['id'], { card: string; hole: string }> = { calm: { card: '#1e3f5c', hole: '#0f2a42' }, energy: { card: '#5a1a22', hole: '#3d0f15' }, party: { card: '#58205e', hole: '#3b1240' }, acoustic: { card: '#5c4420', hole: '#3e2b10' } }

export type MoodEntry = { mood: Mood; tracks: Track[] }

/** Stämningarna som har minst fem låtar i urvalet. */
export function useMoods(pool: Track[]): MoodEntry[] {
  const now = useMemo(() => Date.now(), [])
  return useMemo(() => MOODS.map((m) => ({ mood: m, tracks: moodTracks(m, pool, now) })).filter((m) => m.tracks.length >= 5), [pool, now])
}

export function MoodGrid({ moods, platform }: { moods: MoodEntry[]; platform: Platform }) {
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  return (
    <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : `repeat(${Math.max(moods.length, 4)}, minmax(0, 1fr))`, gap: phone ? 10 : platform === 'desktop' ? 12 : 20 }}>
      {moods.map(({ mood, tracks }) => {
        const h = MOOD_HUE[mood.id]
        const name = mt(MOOD_NAME[mood.id])
        if (platform !== 'phone') {
          const big = platform === 'tv'
          // Rullbandet (Jerry 2026-12-15, efter en förebild): platt färg, två bandspolar uppe till höger, "RADIO" och namnet nere till vänster.
          const look = MOOD_REEL[mood.id]
          return (
            <div key={mood.id} {...station(() => musicPlayer.playRadio(tracks, name), undefined, { 'data-testid': `music-mood-${mood.id}`, 'data-music-mix-flat': '' })}
              style={{ height: big ? 180 : 120, borderRadius: big ? 18 : 12, cursor: 'pointer', position: 'relative', overflow: 'hidden', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', padding: big ? '20px 22px' : '12px 14px', boxSizing: 'border-box', background: look.card }}>
              <svg aria-hidden="true" viewBox="0 0 150 72" style={{ position: 'absolute', top: big ? 16 : 10, right: big ? 18 : 12, height: big ? 108 : 72, width: big ? 225 : 150, maxWidth: '62%' }}>
                <path d="M37 68h76" stroke="rgba(0,0,0,0.45)" strokeWidth={1.5} />
                {[37, 113].map((cx) => (
                  <g key={cx}>
                    <circle cx={cx} cy={36} r={32} fill="#e9dfcc" />
                    {[-90, 30, 150].map((deg) => <circle key={deg} cx={cx + 17 * Math.cos((deg * Math.PI) / 180)} cy={36 + 17 * Math.sin((deg * Math.PI) / 180)} r={8.5} fill={look.hole} />)}
                    <circle cx={cx} cy={36} r={9} fill="#5b4a40" />
                    <circle cx={cx} cy={36} r={3.5} fill={look.hole} />
                  </g>
                ))}
              </svg>
              <div style={{ position: 'relative', fontSize: big ? 15 : 9, fontWeight: 700, letterSpacing: big ? '0.14em' : '0.2em', textTransform: 'uppercase', color: 'rgba(255,255,255,0.8)' }}>{mt('radio')}</div>
              <div style={{ position: 'relative', fontSize: big ? 26 : 18, fontWeight: 600, lineHeight: 1.2, marginTop: 2 }}>{name}</div>
            </div>
          )
        }
        return (
          <div key={mood.id} {...station(() => musicPlayer.playRadio(tracks, name), undefined, { 'data-testid': `music-mood-${mood.id}` })}
            style={{ aspectRatio: '16 / 10', borderRadius: phone ? 14 : 18, cursor: 'pointer', position: 'relative', overflow: 'hidden', display: 'flex', alignItems: 'flex-end', padding: phone ? 12 : 20, boxSizing: 'border-box',
              background: `linear-gradient(180deg, transparent 30%, rgba(0,0,0,0.6) 100%), radial-gradient(circle at 70% 30%, hsl(${h} 70% 58%) 0%, transparent 55%), linear-gradient(135deg, hsl(${h} 55% 40%), hsl(${(h + 40) % 360} 50% 20%))` }}>
            <div style={{ fontSize: tvSize(platform, 17, 24, 26), fontWeight: 700, lineHeight: 1.1 }}>{name}</div>
          </div>
        )
      })}
    </div>
  )
}
