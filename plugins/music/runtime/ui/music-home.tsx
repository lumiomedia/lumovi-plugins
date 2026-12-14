import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from 'react'
import { Icons, TV, cardStyle, station } from '../../../_shared/tv-kit/tv-ui'
import type { Album, MusicSource, Playlist, Track } from '../model'
import { useMusicText } from '../music-strings'
import { musicPlayer } from '../player/engine'
import { withSourceDeadline } from '../sources/deadline'
import { ChipButton, checked, useChoiceMenu } from './v2-parts'
import { clientFor, listSources, useSources } from '../sources/source-store'
import { useTvMode } from '@/lib/plugin-sdk'
import { usePageFill } from './page-fill'
import { useTvTextGate } from './tv-text-gate'
import { Cover, centredOnScreen, pagePad, tvSize, type Platform } from './cover'
import { errorKey } from './errors'
import { rememberPlayed, useRecent, type RecentItem } from './recent'
import { asPlaylist, useLocalPlaylists } from '../playlists/local-playlists'
import { useAsync } from './use-async'
import { listOfflineCollections, useMusicOffline } from '../offline/music-offline'
import { loadPool } from '../library/pool'
import { FeaturedAlbum, MixCard, MoodGrid, QuickPicks, featuredAlbums, useMixes, useMoods } from './home-v2'
import { LOCAL_SOURCE_ID } from '../playlists/local-playlists'

export interface MusicHomeProps {
  platform: Platform
  openAlbum(album: Album): void
  openPlaylist(playlist: Playlist): void
  openSources(): void
  /** Mini-spelaren uppe till höger (TV) — skalet skickar in den. */
  topRight?: ReactNode
  /** Festläget (egen sida). */
  openParty?: () => void
  /** Lager för menyer och ark (tidsmaskinens årsval). */
  pushLayer?: (close: () => void) => () => void
  /** Musikens egen meny står runt sidan: sök och källor bor där, inte i rubrikraden. */
  framed?: boolean
}

const NO_LAYER = () => () => {}

type HomeData = { albums: Album[]; playlists: Playlist[]; failed: unknown | null }
const EMPTY_HOME: HomeData = { albums: [], playlists: [], failed: null }

/** Varva källornas listor, så en stor källa inte trycker undan de andra. */
export function interleave<T>(lists: T[][]): T[] {
  const out: T[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i])
  return out
}

async function loadHome(sources: MusicSource[]): Promise<HomeData> {
  const per = await Promise.all(sources.map(async (src) => {
    const c = clientFor(src)
    const [albums, playlists] = await Promise.allSettled([withSourceDeadline(c.newestAlbums(30)), withSourceDeadline(c.playlists())])
    return { albums, playlists }
  }))
  const ok = per.filter((p) => p.albums.status === 'fulfilled' || p.playlists.status === 'fulfilled')
  const firstError = per.flatMap((p) => [p.albums, p.playlists]).find((r) => r.status === 'rejected') as PromiseRejectedResult | undefined
  return {
    albums: interleave(per.map((p) => (p.albums.status === 'fulfilled' ? p.albums.value : []))),
    playlists: interleave(per.map((p) => (p.playlists.status === 'fulfilled' ? p.playlists.value : []))),
    // Bara när INGEN källa svarade visas felet i stället för raderna.
    failed: ok.length === 0 && firstError ? firstError.reason : null,
  }
}

/**
 * Senaste hemmet per källuppsättning, bara i minnet: tillbaka till Musik visar
 * det direkt medan det hämtas på nytt (förut "Laddar…" varje besök).
 */
const homeCache = new Map<string, { home: HomeData; counts: Record<string, { songCount?: number }> }>()
export function _resetHomeCacheForTest(): void { homeCache.clear() }

export function MusicHome({ platform, openAlbum, openPlaylist, openSources, openParty, topRight, pushLayer = NO_LAYER, framed = false }: MusicHomeProps) {
  const fill = usePageFill()
  // Lumovis egna spellistor (importerade) står först bland spellistorna.
  const localPlaylists = useLocalPlaylists()
  const searchGate = useTvTextGate(platform === 'tv', 'search')
  const { mt, lang } = useMusicText()
  const sources = useSources()
  const [chip, setChip] = useState<string>('all')
  const active = useMemo(() => (chip === 'all' ? sources : sources.filter((s) => s.id === chip)), [chip, sources])
  const activeKey = active.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const countsKey = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const home = useAsync(async () => {
    const data = await loadHome(active)
    if (!data.failed) homeCache.set(activeKey, { counts: homeCache.get(activeKey)?.counts ?? {}, home: data })
    return data
  }, [activeKey])
  const counts = useAsync(async () => {
    const entries = await Promise.all(sources.map(async (s) => [s.id, (await withSourceDeadline(clientFor(s).ping()).catch(() => ({}))) as { songCount?: number }] as const))
    const out = Object.fromEntries(entries)
    homeCache.set(`counts|${countsKey}`, { home: EMPTY_HOME, counts: out })
    return out
  }, [countsKey])
  const cachedHome = homeCache.get(activeKey)?.home
  const countsData = counts.data ?? homeCache.get(`counts|${countsKey}`)?.counts
  const recent = useRecent().filter((r) => sources.some((s) => s.id === r.sourceId))
  const pool = useAsync(() => loadPool(active), [activeKey])
  const poolTracks = pool.data ?? EMPTY_TRACKS
  const mixes = useMixes(poolTracks)
  const songTotal = Object.values(countsData ?? {}).reduce((n, c) => n + (c?.songCount ?? 0), 0) || undefined

  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])
  const results = useAsync(async () => {
    if (!debounced) return null
    const per = await Promise.allSettled(active.map((s) => clientFor(s).search(debounced, 20)))
    const ok = per.filter((p): p is PromiseFulfilledResult<{ albums: Album[]; tracks: Track[] }> => p.status === 'fulfilled').map((p) => p.value)
    // Svarade INGEN källa är "Inget hittades" fel svar: visa felet.
    const firstError = per.find((p): p is PromiseRejectedResult => p.status === 'rejected')
    return { albums: interleave(ok.map((r) => r.albums)), tracks: interleave(ok.map((r) => r.tracks)), failed: ok.length === 0 && firstError ? (firstError.reason as unknown) : null }
  }, [debounced, activeKey])

  const phone = platform === 'phone'
  const coverSize = tvSize(platform, 140, 216, 240)
  const titleSize = phone ? 21 : 34

  if (sources.length === 0) {
    return (
      <div style={phone ? { padding: 16 } : { padding: pagePad(platform, fill), flex: '1 0 auto', display: 'flex', flexDirection: 'column', boxSizing: 'border-box' }}>
        <HomeTop title={mt('music')} phone={phone} topRight={topRight} />
        <NoSourcesCard platform={platform} openSources={openSources} />
      </div>
    )
  }

  const data = home.data ?? cachedHome
  const offlineKeys = new Set(listOfflineCollections().map(({ collection: c }) => `${c.kind}:${c.sourceId}:${c.id}`))
  const failed = home.error ?? data?.failed ?? null

  return (
    <div style={{ padding: phone ? '0 16px 24px' : pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: phone ? 18 : 28 }}>
      <HomeTop title={mt('music')} phone={phone} topRight={topRight} sub={songTotal ? mt('songs', { count: songTotal.toLocaleString(lang) }) : undefined}>
        {framed ? null : <input
          data-testid="music-search"
          data-f=""
          {...searchGate}
          type="search"
          value={query}
          placeholder={mt('search')}
          onChange={(e) => setQuery(e.target.value)}
          style={{ flex: phone ? '1 1 100%' : '0 1 420px', minWidth: phone ? 0 : 280, height: tvSize(platform, 44, 44, 56), boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: platform === 'tv' ? '0 24px' : '0 20px', fontSize: tvSize(platform, 15, 16, 21), fontFamily: 'inherit' }}
        />}
        {framed ? null : <SourceMenuButton platform={platform} chip={chip} sources={sources} counts={countsData} lang={lang} onPick={setChip} onAdd={openSources} onManage={openSources} pushLayer={pushLayer} />}
        {openParty ? <ChipButton platform={platform} grow={!framed} testId="music-open-party" label={mt('party')} onPress={() => openParty()} /> : null}
      </HomeTop>

      {debounced ? (
        results.data?.failed ? (
          <ErrorCard error={results.data.failed} phone={phone} openSources={openSources} retry={results.reload} />
        ) : (
          <SearchResults results={results.data ?? null} loading={results.loading} phone={phone} coverSize={coverSize} openAlbum={openAlbum} />
        )
      ) : null}
      {!debounced ? <DownloadedShelf phone={phone} coverSize={coverSize} openAlbum={openAlbum} openPlaylist={openPlaylist} /> : null}
      {debounced ? null : failed && !home.loading && !cachedHome ? (
        <ErrorCard error={failed} phone={phone} openSources={openSources} retry={home.reload} />
      ) : home.loading && !data ? (
        <div style={{ color: TV.dim, fontSize: phone ? 15 : 18 }}>{mt('loading')}</div>
      ) : (
        <>
          {data ? <FeaturedAlbum albums={featuredAlbums(data.albums, poolTracks)} platform={platform} openAlbum={openAlbum} /> : null}
          <QuickPicks platform={platform} sources={active} pool={poolTracks} albums={data?.albums ?? []} songTotal={songTotal} openAlbum={openAlbum} pushLayer={pushLayer} />
          {recent.length > 0 ? (
            <Section title={mt('continueListening')} phone={phone} tv={platform === 'tv'}>
              <div style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : 'repeat(3, minmax(0, 1fr))', gap: phone ? 10 : 18 }}>
                {recent.slice(0, phone ? 4 : 6).map((r, i) => <ContinueCard key={`${r.kind}:${r.sourceId}:${r.id}`} item={r} init={i === 0} phone={phone} onOpen={() => (r.kind === 'album' ? openAlbum({ id: r.id, sourceId: r.sourceId, title: r.title, artist: r.subtitle, coverId: r.coverId }) : openPlaylist({ id: r.id, sourceId: r.sourceId, title: r.title, coverId: r.coverId }))} />)}
              </div>
            </Section>
          ) : null}
          {mixes.length > 0 ? (
            <Section title={mt('mixesForYou')} sub={mt('mixesSub')} phone={phone} tv={platform === 'tv'}>
              <ScrollRow phone={phone}>
                {mixes.map((m) => <MixCard key={m.id} mix={m} platform={platform} />)}
              </ScrollRow>
            </Section>
          ) : null}
          {data && data.albums.length > 0 ? (
            <Section title={mt('recentlyAdded')} sub={sources.length > 1 ? mt('fromSources', { sources: active.map((s) => s.label).join(', ') }) : undefined} phone={phone} tv={platform === 'tv'}>
              <ScrollRow phone={phone}>
                {data.albums.map((a, i) => (
                  <SquareCard key={`${a.sourceId}:${a.id}`} testId={`music-album-${a.id}`} init={i === 0 && recent.length === 0} sourceId={a.sourceId} coverId={a.coverId} title={a.title} sub={[a.artist, a.year].filter(Boolean).join(' · ')} size={coverSize} onPress={() => openAlbum(a)} />
                ))}
              </ScrollRow>
            </Section>
          ) : null}
          {data && data.playlists.length + localPlaylists.length > 0 ? (
            <Section title={mt('yourPlaylists')} phone={phone} tv={platform === 'tv'}>
              <ScrollRow phone={phone}>
                {[...localPlaylists.map(asPlaylist), ...data.playlists].map((p, i) => (
                  <SquareCard key={`${p.sourceId}:${p.id}`} testId={`music-playlist-${p.id}`} init={i === 0 && recent.length === 0 && data.albums.length === 0} sourceId={p.coverSourceId ?? p.sourceId} coverId={p.coverId} title={p.title} sub={p.songCount !== undefined ? mt('songs', { count: p.songCount }) : ''} size={coverSize} onPress={() => openPlaylist(p)}
                    tag={offlineKeys.has(`playlist:${p.sourceId}:${p.id}`) ? 'OFFLINE' : p.sourceId === LOCAL_SOURCE_ID ? 'SPOTIFY' : undefined} />
                ))}
              </ScrollRow>
            </Section>
          ) : null}
          {poolTracks.length > 0 ? (
            <MoodSection pool={poolTracks} platform={platform} />
          ) : null}
        </>
      )}
    </div>
  )
}

/** Ingen källa: kortet mitt på sidan (Jerry 2026-12-13), samma på hemmet och menyns sidor. */
export function NoSourcesCard({ platform, openSources }: { platform: Platform; openSources(): void }) {
  const { mt } = useMusicText()
  const fill = usePageFill()
  const phone = platform === 'phone'
  return (
    <div data-testid="music-empty-card" style={phone
      ? { ...cardStyle, padding: 20, maxWidth: 640, display: 'flex', flexDirection: 'column', gap: 14 }
      : { ...cardStyle, padding: '44px 48px', width: '100%', maxWidth: 640, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', gap: 16, margin: 'auto', textAlign: 'center', ...centredOnScreen(platform, fill) }}>
      <div style={{ fontSize: tvSize(platform, 19, 26, 28), fontWeight: 600 }}>{mt('emptyTitle')}</div>
      <div style={{ fontSize: tvSize(platform, 15, 18, 22), color: TV.muted, lineHeight: 1.4 }}>{mt('emptyBody')}</div>
      <PillButton accent testId="music-empty-sources" init onPress={openSources} style={phone ? undefined : { marginTop: 10 }}>{mt('sources')}</PillButton>
    </div>
  )
}

/** Ingen källa svarade: felets namn, Källor och Försök igen. */
export function ErrorCard({ error, phone, openSources, retry }: { error: unknown; phone: boolean; openSources(): void; retry(): void }) {
  const { mt } = useMusicText()
  return (
    <div style={{ ...cardStyle, padding: phone ? 20 : 32, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 640 }}>
      <div style={{ fontSize: phone ? 19 : 26, fontWeight: 600 }}>{mt(errorKey(error))}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <PillButton accent testId="music-error-sources" init onPress={openSources}>{mt('sources')}</PillButton>
        <PillButton testId="music-error-retry" onPress={retry}>{mt('retry')}</PillButton>
      </div>
    </div>
  )
}

const EMPTY_TRACKS: Track[] = []

function MoodSection({ pool, platform }: { pool: Track[]; platform: Platform }) {
  const { mt } = useMusicText()
  const moods = useMoods(pool)
  // Inget i urvalet har en genre som passar: ingen rubrik utan innehåll.
  if (moods.length === 0) return null
  return <Section title={mt('findMood')} phone={platform === 'phone'}><MoodGrid moods={moods} platform={platform} /></Section>
}

export function HomeTop({ title, sub, phone, topRight, children }: { title: string; sub?: string; phone: boolean; topRight?: ReactNode; children?: ReactNode }) {
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: phone ? 10 : 16, paddingTop: phone ? 12 : 0, marginBottom: phone ? 0 : 4 }}>
      <div style={{ marginRight: phone ? 'auto' : 8, minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: phone ? 21 : 34, fontWeight: 600 }}>{title}</h1>
        {sub ? <div data-testid="music-stats" style={{ fontSize: phone ? 12 : 15, color: TV.faint, marginTop: 2 }}>{sub}</div> : null}
      </div>
      {children}
      {topRight ? <div style={{ marginLeft: 'auto' }}>{topRight}</div> : null}
    </div>
  )
}

export function PillButton({ children, onPress, accent = false, testId, init = false, style }: { children: ReactNode; onPress(): void; accent?: boolean; testId?: string; init?: boolean; style?: CSSProperties }) {
  // TV: Live TV:s knappmått (56 hög, 21 px text, 26 i sidled).
  const tv = useTvMode()
  return (
    <div
      {...station(onPress, undefined, { ...(testId ? { 'data-testid': testId } : {}), ...(init ? { 'data-init': '' } : {}) })}
      style={{
        minHeight: tv ? 56 : 52, padding: tv ? '8px 26px' : '10px 24px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 10,
        background: accent ? TV.acc : TV.s10, color: accent ? TV.onAcc : TV.text, fontSize: tv ? 21 : 18, fontWeight: 600, cursor: 'pointer',
        border: `1px solid ${accent ? 'transparent' : TV.lineCard}`, textAlign: 'center', lineHeight: 1.2, ...style,
      }}
    >
      {children}
    </div>
  )
}

export function Section({ title, sub, phone, tv = false, children }: { title: string; sub?: string; phone: boolean; tv?: boolean; children: ReactNode }) {
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: phone ? 10 : 14 }}>
      <div style={phone ? { display: 'flex', flexDirection: 'column', gap: 2 } : { display: 'flex', alignItems: 'baseline', flexWrap: 'wrap', gap: 12 }}>
        <h2 style={{ margin: 0, fontSize: phone ? 18 : 26, fontWeight: 600 }}>{title}</h2>
        {sub ? <span style={{ fontSize: phone ? 13 : tv ? 19 : 17, color: TV.faint }}>{sub}</span> : null}
      </div>
      {children}
    </section>
  )
}

export function ScrollRow({ phone, children }: { phone: boolean; children: ReactNode }) {
  const tv = useTvMode()
  // Rullytan klipper allt utanför sig — också fokusramen på första kortet
  // (Mi Box 2026-12-13: ramen syntes bara till höger och nertill). Luften
  // runt om ger ramen plats; den negativa marginalen håller raden i linje.
  if (phone) return <div style={{ display: 'flex', gap: 12, overflowX: 'auto', paddingBottom: 6, scrollbarWidth: 'none' }}>{children}</div>
  return <div data-music-row="" style={{ display: 'flex', gap: tv ? 20 : 18, overflowX: 'auto', padding: 10, margin: -10, scrollbarWidth: 'none' }}>{children}</div>
}

export function SquareCard({ testId, init = false, sourceId, coverId, title, sub, size, onPress, tag }: { testId: string; init?: boolean; sourceId: string; coverId?: string; title: string; sub: string; size: number; onPress(): void; tag?: string }) {
  // TV: Live TV:s radtext (23) och mindre text (19).
  const tv = useTvMode()
  return (
    <div {...station(onPress, undefined, { 'data-testid': testId, ...(init ? { 'data-init': '' } : {}) })} style={{ width: size, flexShrink: 0, cursor: 'pointer', borderRadius: 14, display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ position: 'relative' }}>
        <Cover sourceId={sourceId} coverId={coverId} title={title} size={size} style={{ boxShadow: '0 14px 32px rgba(0,0,0,0.4)' }} />
        {tag ? <span style={{ position: 'absolute', top: 8, left: 8, fontSize: tv ? 15 : 11, fontWeight: 700, letterSpacing: '0.1em', padding: '3px 8px', borderRadius: 6, background: 'rgba(0,0,0,0.6)', color: TV.text }}>{tag}</span> : null}
      </div>
      {/* Titeln radbryts och klipps aldrig (synläget). */}
      <div style={{ fontSize: tv ? 23 : size > 160 ? 19 : 15, fontWeight: 600, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{title}</div>
      {sub ? <div style={{ fontSize: tv ? 19 : size > 160 ? 15 : 13, color: TV.dim, lineHeight: 1.3 }}>{sub}</div> : null}
    </div>
  )
}

function ContinueCard({ item, phone, onOpen, init = false }: { item: RecentItem; phone: boolean; onOpen(): void; init?: boolean }) {
  const { mt } = useMusicText()
  const play = async () => {
    try {
      const s = listSources().find((x) => x.id === item.sourceId)
      if (!s) return
      const c = clientFor(s)
      const { tracks } = item.kind === 'album' ? await c.album(item.id) : await c.playlist(item.id)
      if (tracks.length === 0) return
      musicPlayer.play(tracks, 0, item.title)
      rememberPlayed(item)
    } catch { /* källan svarar inte — kortet öppnar fortfarande vyn */ }
  }
  const tv = useTvMode()
  return (
    <div {...station(onOpen, undefined, { 'data-testid': `music-continue-${item.id}`, ...(init ? { 'data-init': '' } : {}) })} style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: 14, padding: 10, cursor: 'pointer' }}>
      <Cover sourceId={item.sourceId} coverId={item.coverId} title={item.title} size={phone ? 48 : tv ? 96 : 84} radius={10} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: phone ? 15 : tv ? 23 : 19, fontWeight: 600, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{item.title}</div>
        <div style={{ fontSize: phone ? 13 : tv ? 19 : 15, color: TV.dim }}>{item.subtitle}</div>
      </div>
      {/* Egen station: kortet under får varken klicket, OK-tangenten eller hållet. */}
      <div
        data-f=""
        tabIndex={0}
        role="button"
        aria-label={mt('play')}
        data-testid={`music-continue-play-${item.id}`}
        onClick={(e) => { e.stopPropagation(); void play() }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          e.stopPropagation()
          void play()
        }}
        onKeyUp={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        style={{ width: phone ? 36 : tv ? 56 : 44, height: phone ? 36 : tv ? 56 : 44, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}
      >
        <Icons.Play size={phone ? 16 : 20} />
      </div>
    </div>
  )
}

export function SearchResults({ results, loading, phone, coverSize, openAlbum }: { results: { albums: Album[]; tracks: Track[] } | null; loading: boolean; phone: boolean; coverSize: number; openAlbum(a: Album): void }) {
  const { mt } = useMusicText()
  if (!results) return <div style={{ color: TV.dim }}>{loading ? mt('loading') : null}</div>
  if (results.albums.length === 0 && results.tracks.length === 0) return <div style={{ color: TV.dim, fontSize: phone ? 15 : 18 }}>{mt('noResults')}</div>
  return (
    <>
      {results.albums.length > 0 ? (
        <Section title={mt('albums')} phone={phone}>
          <ScrollRow phone={phone}>
            {results.albums.map((a, i) => <SquareCard key={`${a.sourceId}:${a.id}`} testId={`music-album-${a.id}`} init={i === 0} sourceId={a.sourceId} coverId={a.coverId} title={a.title} sub={a.artist} size={coverSize} onPress={() => openAlbum(a)} />)}
          </ScrollRow>
        </Section>
      ) : null}
      {results.tracks.length > 0 ? (
        <Section title={mt('tracks')} phone={phone}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
            {results.tracks.map((t, i) => (
              <div key={`${t.sourceId}:${t.id}`} {...station(() => musicPlayer.play(results.tracks, i, mt('tracks')), undefined, { 'data-testid': `music-search-track-${t.id}` })} style={{ display: 'flex', alignItems: 'center', gap: 14, padding: '8px 10px', borderRadius: 12, cursor: 'pointer' }}>
                <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={phone ? 44 : 52} radius={8} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontSize: phone ? 15 : 19, fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
                  <div style={{ fontSize: phone ? 13 : 15, color: TV.dim }}>{[t.artist, t.album].filter(Boolean).join(' · ')}</div>
                </div>
              </div>
            ))}
          </div>
        </Section>
      ) : null}
    </>
  )
}

/** Hyllan "Nedladdat": syns också när servern inte svarar. */
function DownloadedShelf({ phone, coverSize, openAlbum, openPlaylist }: { phone: boolean; coverSize: number; openAlbum(a: Album): void; openPlaylist(p: Playlist): void }) {
  const { mt } = useMusicText()
  useMusicOffline()
  const shelf = listOfflineCollections()
  if (shelf.length === 0) return null
  return (
    <Section title={mt('downloaded')} phone={phone}>
      <ScrollRow phone={phone}>
        {shelf.map(({ collection: c, count }) => (
          <SquareCard key={`${c.kind}:${c.sourceId}:${c.id}`} testId={`music-offline-${c.id}`} sourceId={c.sourceId} coverId={c.coverId} title={c.title} sub={mt('songs', { count })} size={coverSize}
            onPress={() => (c.kind === 'album' ? openAlbum({ id: c.id, sourceId: c.sourceId, title: c.title, artist: c.artist ?? '', coverId: c.coverId }) : openPlaylist({ id: c.id, sourceId: c.sourceId, title: c.title, coverId: c.coverId }))} />
        ))}
      </ScrollRow>
    </Section>
  )
}

/**
 * KÄLLORNA I EN KNAPP (Jerry 2026-12-14: "sources i en knapp som öppnar en
 * undermeny … så man inte har dom i rad"). Knappen visar valet (Källor = alla);
 * menyn: Alla, varje källa med antal låtar, Lägg till, Hantera.
 */
function SourceMenuButton({ platform, chip, sources, counts, lang, onPick, onAdd, onManage, pushLayer }: {
  platform: Platform; chip: string; sources: MusicSource[]; counts: Record<string, { songCount?: number }> | undefined; lang: string
  onPick(id: string): void; onAdd(): void; onManage(): void; pushLayer: (close: () => void) => () => void
}) {
  const { mt } = useMusicText()
  const menu = useChoiceMenu(platform, pushLayer)
  const current = chip === 'all' ? null : sources.find((s) => s.id === chip) ?? null
  const label = current ? current.label : mt('sources')
  const open = (el: HTMLElement | null) => menu.open(mt('sources'), el, [
    { key: 'all', label: checked(mt('all'), chip === 'all'), run: () => onPick('all') },
    ...sources.map((s) => {
      const n = counts?.[s.id]?.songCount
      const text = n !== undefined ? `${s.label} · ${n.toLocaleString(lang)}` : s.label
      return { key: `src-${s.id}`, label: checked(text, chip === s.id), run: () => onPick(s.id) }
    }),
    { key: 'add', label: mt('addSource'), run: onAdd },
    { key: 'manage', label: mt('manageSources'), run: onManage },
  ])
  return (
    <>
      <ChipButton platform={platform} testId="music-source-menu" label={label} active={current !== null} onPress={open}
        icon={<svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" style={{ order: 2 }}><path d="M6 9l6 6 6-6" /></svg>} />
      {menu.node}
    </>
  )
}

