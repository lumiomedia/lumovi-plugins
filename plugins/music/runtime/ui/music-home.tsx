import { Fragment, useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { Icons, TV, cardStyle, station } from '../../../_shared/tv-kit/tv-ui'
import type { Album, MusicSource, Playlist, Track } from '../model'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { settleSources, withSourceDeadline } from '../sources/deadline'
import { ChipButton, checked, useChoiceMenu } from './v2-parts'
import { clientFor, listSources, useSources } from '../sources/source-store'
import { useTvMode } from '@/lib/plugin-sdk'
import { usePageFill } from './page-fill'
import { useGridFluid } from './grid-prefs'
import { QueuedMark, TrackRowTools, useTrackMenu } from './track-actions'
import { TrackList } from './track-list'
import { PHONE_ROW_GAP, PHONE_ROW_GLASS, PhoneSongRow } from './phone-row'
import { RowCardFx, centerExpandedCard, setHeldCard, useCardFxHere, useHeldCard } from './card-fx'
import { showMusicToast } from './toast'
import { decadeRows, genreRows, mostPlayedAlbums, preferReachable, randomAlbums, sourceUnusable, useHomeLayout, visibleRows, withLibraryCovers, ROW_MIN, type HomeRowId } from './home-rows'
import { isSourceDown, onSourceHealth, sourceHealthVersion } from '../sources/deadline'
import { usePlayStats } from '../library/play-stats'
import { setMusicSection } from './music-nav'
import { useTvTextGate } from './tv-text-gate'
import { Cover, centredOnScreen, formatDuration, pagePad, tvSize, type Platform } from './cover'
import { errorKey } from './errors'
import { rememberPlayed, useRecent, type RecentItem } from './recent'
import { asPlaylist, useLocalPlaylists } from '../playlists/local-playlists'
import { useAsync, useReloadOnRecover } from './use-async'
import { listOfflineCollections, useMusicOffline } from '../offline/music-offline'
import { loadPool } from '../library/pool'
import { FeaturedAlbum, MixCard, MoodGrid, QuickPicks, albumsFromPool, featuredAlbums, useMixes, useMoods } from './home-v2'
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
  // En källa i taget får inte hålla upp hemmet: se settleSources (frist efter första svaret).
  const settled = await settleSources(sources, (src) => {
    const c = clientFor(src)
    return Promise.allSettled([c.newestAlbums(30), c.playlists()])
  })
  const per = settled.map((o) => (o.ok
    ? { albums: o.value[0], playlists: o.value[1] }
    : { albums: { status: 'rejected', reason: o.error } as PromiseRejectedResult, playlists: { status: 'rejected', reason: o.error } as PromiseRejectedResult }))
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
  const layout = useHomeLayout()
  usePlayStats()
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
    // Också på disk: hemmet ritas direkt vid nästa start (Jerry 2026-12-16).
  }, [activeKey], { cache: active.length ? `home|${activeKey}` : undefined, keep: (d) => !d.failed && (d.albums.length > 0 || d.playlists.length > 0) })
  const counts = useAsync(async () => {
    const entries = await Promise.all(sources.map(async (s) => [s.id, (await withSourceDeadline(clientFor(s).ping(), s.id).catch(() => ({}))) as { songCount?: number }] as const))
    const out = Object.fromEntries(entries)
    homeCache.set(`counts|${countsKey}`, { home: EMPTY_HOME, counts: out })
    return out
  }, [countsKey])
  const cachedHome = homeCache.get(activeKey)?.home
  const countsData = counts.data ?? homeCache.get(`counts|${countsKey}`)?.counts
  const recent = useRecent().filter((r) => sources.some((s) => s.id === r.sourceId))
  // Raderna ritas om när en källa går ner eller kommer tillbaka: korten byter då server (preferReachable).
  useSyncExternalStore(onSourceHealth, sourceHealthVersion, sourceHealthVersion)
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
    const per = await settleSources<{ albums: Album[]; tracks: Track[] }>(active, (s) => clientFor(s).search(debounced, 20))
    const ok = per.flatMap((p) => (p.ok ? [p.value] : []))
    // Svarade INGEN källa är "Inget hittades" fel svar: visa felet.
    const firstError = per.find((p) => !p.ok)
    return { albums: interleave(ok.map((r) => r.albums)), tracks: interleave(ok.map((r) => r.tracks)), failed: ok.length === 0 && firstError && !firstError.ok ? (firstError.error ?? new Error('unreachable')) : null }
  }, [debounced, activeKey])
  // Felkortet försvinner av sig självt när källan svarar igen (före alla tidiga return: krokarnas ordning).
  useReloadOnRecover(!!(home.error ?? (home.data ?? cachedHome)?.failed), home.reload)
  useReloadOnRecover(!!results.data?.failed, results.reload)

  const phone = platform === 'phone'
  const coverSize = tvSize(platform, 140, 196, 240)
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
  // Skrivbord och TV med musikens egen meny: ingen rubrikrad, det utvalda albumet står direkt på sidan.
  const bare = framed && platform !== 'phone'
  const featured = data ? featuredAlbums(data.albums, poolTracks) : []
  const offlineKeys = new Set(listOfflineCollections().map(({ collection: c }) => `${c.kind}:${c.sourceId}:${c.id}`))
  const failed = home.error ?? data?.failed ?? null

  return (
    <div style={{ padding: phone ? '0 16px 24px' : pagePad(platform, fill), display: 'flex', flexDirection: 'column', position: 'relative', gap: phone ? 18 : platform === 'tv' ? 28 : 20 }}>
      {/* Skrivbordet med egen meny: ingen rubrikrad (Jerry 2026-12-15) — Festläge står i det utvalda albumets vänstra hörn. */}
      {bare && topRight ? <div data-music-home-corner="" style={{ position: 'absolute', top: fill ? 38 : 32, right: 48, zIndex: 5 }}>{topRight}</div> : null}
      {bare ? null : (
        <HomeTop title={mt('music')} phone={phone} topRight={topRight} sub={songTotal && !(framed && phone) ? mt('songs', { count: songTotal.toLocaleString(lang) }) : undefined}>
          {framed ? null : <input
            data-testid="music-search"
            data-f=""
            {...searchGate}
            type="search"
            value={query}
            placeholder={mt('search')}
            onChange={(e) => setQuery(e.target.value)}
            style={{ flex: phone ? '1 1 100%' : '0 1 420px', minWidth: phone ? 0 : 280, height: tvSize(platform, 44, 40, 56), boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: platform === 'tv' ? '0 24px' : '0 20px', fontSize: tvSize(platform, 15, 14, 21), fontFamily: 'inherit' }}
          />}
          {framed ? null : <SourceMenuButton platform={platform} chip={chip} sources={sources} counts={countsData} lang={lang} onPick={setChip} onAdd={openSources} onManage={openSources} pushLayer={pushLayer} />}
          {framed && phone ? (
          // Telefonen med musikens flikrad (ritningen "Hem – mobil"): runda knappar för Sök, Inställningar och Festläge.
          <div style={{ display: 'flex', gap: 8 }}>
            <HeaderRound testId="music-home-search" label={mt('navSearch')} onPress={() => setMusicSection('search')}><Icons.Search size={20} /></HeaderRound>
            <HeaderRound testId="music-home-settings" label={mt('navSettings')} onPress={() => setMusicSection('sources')}><Icons.Gear size={20} /></HeaderRound>
            {openParty ? <HeaderRound testId="music-open-party" label={mt('party')} onPress={() => openParty()}><svg width={20} height={20} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 21l3.5-11L16 17.5z" /><path d="M14 4l.6 1.9L16.5 6.5l-1.9.6L14 9l-.6-1.9L11.5 6.5l1.9-.6zM19 11v2M18 12h2" /></svg></HeaderRound> : null}
          </div>
        ) : openParty ? <ChipButton platform={platform} grow={!framed} testId="music-open-party" label={mt('party')} onPress={() => openParty()} /> : null}
        </HomeTop>
      )}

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
        <div style={{ color: TV.dim, fontSize: tvSize(platform, 15, 14, 18) }}>{mt('loading')}</div>
      ) : (
        (() => {
          // Raderna ritas i användarens ordning (home-rows.ts); en rad utan innehåll hoppas över.
          const libraryAlbums = (() => { const seen = new Set<string>(); return [...albumsFromPool(poolTracks), ...(data?.albums ?? [])].filter((a) => { const k = `${a.sourceId}:${a.id}`; if (seen.has(k)) return false; seen.add(k); return true }) })()
          // Ett album vars server är nere visas från en server som svarar, om den har samma skiva.
          const albumRow = (testId: string, title: string, listed: Album[]) => { const albums = preferReachable(listed, libraryAlbums, sourceUnusable(sources, isSourceDown)); return (albums.length >= ROW_MIN ? (
            <div data-testid={testId}>
              <Section title={title} phone={phone} tv={platform === 'tv'}>
                <ScrollRow phone={phone}>
                  {albums.map((a) => <SquareCard key={`${a.sourceId}:${a.id}`} testId={`${testId}-${a.id}`} sourceId={a.sourceId} coverId={a.coverId} title={a.title} sub={[a.artist, a.year].filter(Boolean).join(' · ')} size={coverSize} onPress={() => openAlbum(a)} info={albumCardInfo(a, () => playAlbumFromCard(a, mt('playbackError')))} />)}
                </ScrollRow>
              </Section>
            </div>
          ) : null) }
          const rows: Record<HomeRowId, ReactNode> = {
            featured: data && featured.length > 0 ? <FeaturedAlbum albums={featured} platform={platform} openAlbum={openAlbum} bare={bare} /> : null,
            quick: <QuickPicks platform={platform} sources={active} pool={poolTracks} albums={data?.albums ?? []} songTotal={songTotal} openAlbum={openAlbum} pushLayer={pushLayer} openParty={bare ? openParty : undefined} />,
            continue: recent.length > 0 ? (
            <Section title={mt('continueListening')} phone={phone} tv={platform === 'tv'}>
              {/* Telefon: kortet tar hela bredden; finns det flera rullar raden i sidled och nästa kort sticker fram (Jerry 2026-12-16: ett ensamt kort stod på halva bredden). */}
              <div data-testid="music-continue-row" style={phone
                ? { display: 'flex', gap: 10, overflowX: 'auto', scrollSnapType: 'x mandatory', scrollbarWidth: 'none' }
                : { display: 'grid', gridTemplateColumns: 'repeat(3, minmax(0, 1fr))', gap: 18 }}>
                {recent.slice(0, phone ? 4 : 6).map((r, i) => <ContinueCard key={`${r.kind}:${r.sourceId}:${r.id}`} item={r} init={i === 0} phone={phone} wide={phone ? (recent.length > 1 ? 'peek' : 'full') : undefined} onOpen={() => (r.kind === 'album' ? openAlbum({ id: r.id, sourceId: r.sourceId, title: r.title, artist: r.subtitle, coverId: r.coverId }) : openPlaylist({ id: r.id, sourceId: r.sourceId, title: r.title, coverId: r.coverId }))} />)}
              </div>
            </Section>
          ) : null,
            mixes: mixes.length > 0 ? (
            <Section title={mt('mixesForYou')} sub={mt('mixesSub')} phone={phone} tv={platform === 'tv'}>
              <ScrollRow phone={phone}>
                {mixes.map((m, i) => <MixCard key={m.id} mix={m} platform={platform} index={i} />)}
              </ScrollRow>
            </Section>
          ) : null,
            recent: data && data.albums.length > 0 ? (
            <Section title={mt('recentlyAdded')} phone={phone} tv={platform === 'tv'} onShowAll={framed ? () => setMusicSection('albums') : undefined}>
              <ScrollRow phone={phone}>
                {data.albums.map((a, i) => (
                  <SquareCard key={`${a.sourceId}:${a.id}`} testId={`music-album-${a.id}`} init={i === 0 && recent.length === 0} sourceId={a.sourceId} coverId={a.coverId} title={a.title} sub={[a.artist, a.year].filter(Boolean).join(' · ')} size={coverSize} onPress={() => openAlbum(a)} info={albumCardInfo(a, () => playAlbumFromCard(a, mt('playbackError')))} />
                ))}
              </ScrollRow>
            </Section>
          ) : null,
            playlists: data && data.playlists.length + localPlaylists.length > 0 ? (
            <Section title={mt('yourPlaylists')} phone={phone} tv={platform === 'tv'} onShowAll={framed ? () => setMusicSection('playlists') : undefined}>
              <ScrollRow phone={phone}>
                {[...localPlaylists.map(asPlaylist), ...data.playlists].map((p, i) => (
                  <SquareCard key={`${p.sourceId}:${p.id}`} testId={`music-playlist-${p.id}`} init={i === 0 && recent.length === 0 && data.albums.length === 0} sourceId={p.coverSourceId ?? p.sourceId} coverId={p.coverId} title={p.title} sub={p.songCount !== undefined ? mt('songs', { count: p.songCount }) : ''} size={coverSize} onPress={() => openPlaylist(p)}
                    tag={offlineKeys.has(`playlist:${p.sourceId}:${p.id}`) ? 'OFFLINE' : p.sourceId === LOCAL_SOURCE_ID ? 'SPOTIFY' : undefined} />
                ))}
              </ScrollRow>
            </Section>
          ) : null,
            random: albumRow('music-row-random', mt('homeRowRandom'), randomAlbums(libraryAlbums)),
            mostPlayed: albumRow('music-row-most-played', mt('statsTopAlbums'), withLibraryCovers(mostPlayedAlbums(), libraryAlbums)),
            genres: <>{genreRows(libraryAlbums).map((g) => <Fragment key={g.key}>{albumRow(`music-row-genre-${g.key.replace(/[^a-z0-9]+/g, '-')}`, g.label, g.albums)}</Fragment>)}</>,
            decades: <>{decadeRows(libraryAlbums).map((d) => <Fragment key={d.key}>{albumRow(`music-row-decade-${d.key}`, mt('decadeLabel', { decade: d.key }), d.albums)}</Fragment>)}</>,
            moods: poolTracks.length > 0 ? (
            <MoodSection pool={poolTracks} platform={platform} />
          ) : null,
          }
          return (
            <>
              {visibleRows(layout).map((id) => <RowCardFx.Provider key={id} value={layout.fx[id] ?? null}>{rows[id]}</RowCardFx.Provider>)}
            </>
          )
        })()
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
      <div style={{ fontSize: tvSize(platform, 19, 20, 28), fontWeight: 600 }}>{mt('emptyTitle')}</div>
      <div style={{ fontSize: tvSize(platform, 15, 14, 22), color: TV.muted, lineHeight: 1.4 }}>{mt('emptyBody')}</div>
      <PillButton platform={platform} accent testId="music-empty-sources" init onPress={openSources} style={phone ? undefined : { marginTop: 10 }}>{mt('sources')}</PillButton>
    </div>
  )
}

/** Ingen källa svarade: felets namn, Källor och Försök igen. */
export function ErrorCard({ error, phone, openSources, retry }: { error: unknown; phone: boolean; openSources(): void; retry(): void }) {
  const { mt } = useMusicText()
  const tv = useTvMode()
  const platform: Platform = tv ? 'tv' : phone ? 'phone' : 'desktop'
  return (
    <div style={{ ...cardStyle, padding: phone ? 20 : 32, display: 'flex', flexDirection: 'column', gap: 14, maxWidth: 640 }}>
      <div style={{ fontSize: phone ? 19 : tv ? 26 : 14, fontWeight: 600 }}>{mt(errorKey(error))}</div>
      <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
        <PillButton platform={platform} accent testId="music-error-sources" init onPress={openSources}>{mt('sources')}</PillButton>
        <PillButton platform={platform} testId="music-error-retry" onPress={retry}>{mt('retry')}</PillButton>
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
  return <Section title={mt('findMood')} phone={platform === 'phone'} tv={platform === 'tv'}><MoodGrid moods={moods} platform={platform} /></Section>
}

function HeaderRound({ testId, label, onPress, children }: { testId: string; label: string; onPress(): void; children: ReactNode }) {
  return (
    <div {...station(onPress, undefined, { 'data-testid': testId, 'aria-label': label })}
      style={{ width: 44, height: 44, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0, background: TV.s10, color: TV.text }}>{children}</div>
  )
}

export function HomeTop({ title, sub, phone, topRight, children }: { title: string; sub?: string; phone: boolean; topRight?: ReactNode; children?: ReactNode }) {
  const tv = useTvMode()
  return (
    <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: phone ? 10 : 16, paddingTop: phone ? 12 : 0, marginBottom: phone ? 0 : tv ? 4 : 0 }}>
      <div style={{ marginRight: phone ? 'auto' : 8, minWidth: 0 }}>
        <h1 style={{ margin: 0, fontSize: phone ? 26 : tv ? 34 : 20, fontWeight: 600, lineHeight: tv || phone ? undefined : 1.3 }}>{title}</h1>
        {sub ? <div data-testid="music-stats" style={{ fontSize: phone ? 12 : tv ? 21 : 13, color: tv ? TV.muted : TV.faint, marginTop: tv ? 4 : 2 }}>{sub}</div> : null}
      </div>
      {children}
      {topRight ? <div style={{ marginLeft: 'auto' }}>{topRight}</div> : null}
    </div>
  )
}

/** Huvudknappen är vit med svart text, som hemmets Spela (Jerry 2026-12-18: "samma överallt"). */
export function PillButton({ children, onPress, accent = false, testId, init = false, style, platform, attrs }: { children: ReactNode; onPress(): void; accent?: boolean; testId?: string; init?: boolean; style?: CSSProperties; /** Fokusgrannar o.d. (data-f-down …). */ attrs?: Record<string, string>; /** Skrivbordets mått (40 hög, 14 px) gäller bara när sidan säger att den är skrivbordet. */ platform?: Platform }) {
  // TV: Live TV:s knappmått (56 hög, 21 px text, 26 i sidled).
  const tv = useTvMode()
  const desktop = !tv && platform === 'desktop'
  return (
    <div
      {...station(onPress, undefined, { ...(testId ? { 'data-testid': testId } : {}), ...(init ? { 'data-init': '' } : {}), ...attrs })}
      style={{
        minHeight: tv ? 56 : desktop ? 40 : 52, ...(desktop ? { boxSizing: 'border-box' as const } : null), padding: tv ? '8px 26px' : desktop ? '0 18px' : '10px 24px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: desktop ? 8 : 10,
        background: accent ? '#fff' : TV.s10, color: accent ? '#000' : TV.text, fontSize: tv ? 21 : desktop ? 14 : 18, fontWeight: 600, cursor: 'pointer',
        border: `1px solid ${accent ? 'transparent' : TV.lineCard}`, textAlign: 'center', lineHeight: 1.2, ...style,
      }}
    >
      {children}
    </div>
  )
}

/**
 * En rad på sidan. Skrivbordet följer appens hemrader (home-rows.tsx): rubrik
 * 20 px / 600, 12 px luft under, och "Visa alla" till höger (14 px, dämpad,
 * liten pil). TV och telefon har sina egna mått.
 */
export function Section({ title, sub, phone, tv = false, onShowAll, children }: { title: string; sub?: string; phone: boolean; tv?: boolean; onShowAll?: () => void; children: ReactNode }) {
  const { mt } = useMusicText()
  const desktop = !phone && !tv
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: phone ? 10 : desktop ? 12 : 14 }}>
      <div style={phone ? { display: 'flex', flexDirection: 'column', gap: 2 } : { display: 'flex', alignItems: desktop ? 'flex-end' : 'baseline', flexWrap: desktop ? 'nowrap' : 'wrap', gap: 12 }}>
        <h2 data-home-row-title="" style={{ margin: 0, fontSize: phone ? 18 : desktop ? 20 : 26, fontWeight: 600, color: desktop ? '#fff' : undefined, ...(desktop ? { lineHeight: 1.4 } : null) }}>{title}</h2>
        {sub ? <span style={{ fontSize: phone ? 13 : tv ? 19 : 14, color: desktop ? 'rgb(148,163,184)' : TV.faint, ...(desktop ? { paddingBottom: 3, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } : null) }}>{sub}</span> : null}
        {onShowAll && !phone ? (
          <div {...station(onShowAll, undefined, { 'data-testid': 'music-show-all', 'data-music-show-all': '' })}
            style={{ marginLeft: 'auto', flexShrink: 0, height: tv ? 56 : 40, padding: '0 16px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 6, cursor: 'pointer', whiteSpace: 'nowrap', fontSize: tv ? 21 : 14, fontWeight: 400, color: 'rgb(203,213,225)' }}>
            {mt('showAll')}
            <svg width={tv ? 16 : 12} height={tv ? 16 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.5} aria-hidden="true"><polyline points="9 18 15 12 9 6" /></svg>
          </div>
        ) : null}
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
  return <div data-music-row="" style={{ display: 'flex', gap: tv ? 20 : 12, overflowX: 'auto', padding: 10, margin: -10, scrollbarWidth: 'none' }}>{children}</div>
}

/**
 * RADKORTET SOM APPENS HEMRADER (Jerry 2026-12-15: "symbios", "glare som
 * standard precis som home rows"). Klassnamnen är appens egna (index.css är
 * global, så reglerna når pluginets element): `group` + `vhs-box` +
 * `poster-card-radius` ger blänket vid hover/fokus och VHS-fodralet, styrda av
 * samma inställningar som resten av appen (Tema & skala). Texten under bilden
 * följer row-card.tsx: en spärrad versalrad, sedan titeln.
 */
/** Albumets uppgifter i det utfällda kortet (kortanimeringen "Expandera"). */
export interface CardInfo { artist?: string; year?: number; genre?: string; songCount?: number; durationSec?: number; onPlay?: () => void }

export function albumCardInfo(a: Album, onPlay?: () => void): CardInfo {
  return { artist: a.artist, year: a.year, genre: a.genre, songCount: a.songCount, durationSec: a.durationSec, onPlay }
}

/** Spela ett album från sitt kort: hämta låtarna och starta på första. */
export function playAlbumFromCard(a: Album, failText: string): void {
  const src = listSources().find((x) => x.id === a.sourceId)
  if (!src) { showMusicToast(failText); return }
  void clientFor(src).album(a.id).then((r) => {
    if (r.tracks.length === 0) { showMusicToast(failText); return }
    musicPlayer.play(r.tracks, 0, r.album.title)
  }, () => showMusicToast(failText))
}

/** Lägg albumets låtar sist i kön (hållmenyn på appens startsida). */
export function queueAlbumFromCard(a: Album, doneText: string, failText: string): void {
  const src = listSources().find((x) => x.id === a.sourceId)
  if (!src) { showMusicToast(failText); return }
  void clientFor(src).album(a.id).then((r) => {
    if (r.tracks.length === 0) { showMusicToast(failText); return }
    for (const t of r.tracks) musicPlayer.dispatch({ type: 'enqueue', track: t })
    showMusicToast(doneText)
  }, () => showMusicToast(failText))
}

export function SquareCard({ testId, init = false, sourceId, coverId, title, sub, size, onPress, tag, info }: { testId: string; init?: boolean; sourceId: string; coverId?: string; title: string; sub: string; size: number; onPress(): void; tag?: string; /** Finns det, kan kortet fällas ut med uppgifterna ("Expandera"). */ info?: CardInfo }) {
  const { mt } = useMusicText()
  // TV: Live TV:s radtext (23) och mindre text (19).
  const tv = useTvMode()
  const small = size <= 160
  // I ett rutnät på skrivbordet fyller kortet sin kolumn; `size` styr då bara bildens upplösning.
  const fluid = useGridFluid()
  /*
    TV: appens `--card-radius` är en användarinställning som kan vara 0 px; appens egna TV-kort
    har därför ett golv på 12 (index.css: max(var(--card-radius), 12 enheter)). Samma golv här —
    annars stod albumen med vassa hörn i TV-läget (Jerry 2026-12-16).
  */
  const cardRadius = tv ? 'max(var(--card-radius, 0px), 12px)' : 'var(--card-radius, 8px)'
  const chosen = useCardFxHere()
  /*
    EXPANDERA (Jerry 2026-12-16: "album art är samma storlek, men glasbakgrund
    fylls ut med info om albumet"). Bara i rader, där kortet har plats att växa
    åt höger, och bara när kortet har uppgifter; annars gäller blänket.
  */
  const expand = chosen === 'expand' && !!info && !fluid
  const fx = chosen === 'expand' && !expand ? 'glare' : chosen
  const panelW = tv ? 340 : small ? 200 : 250
  // Pekskärm: ett långtryck visar animeringen (se card-fx.ts); ett vanligt tryck öppnar som förut.
  const heldOn = useHeldCard(testId)
  const holdable = fx === 'vinyl' || fx === 'expand'
  const facts = info ? [info.year, info.genre].filter(Boolean).join(' · ') : ''
  const length = info ? [info.songCount ? (info.songCount === 1 ? mt('songsOne') : mt('songs', { count: info.songCount })) : '', info.durationSec ? mt('minutes', { count: Math.round(info.durationSec / 60) }) : ''].filter(Boolean).join(' · ') : ''
  const art = (
    <div className="vhs-box" style={expand ? { width: size, flexShrink: 0 } : undefined}>
      <span className="vhs-spine" aria-hidden="true"><span>{title}</span></span>
      <span data-music-vinyl="" aria-hidden="true" />
      <div className="poster-card-radius" data-music-card-art="" style={{ position: 'relative', overflow: 'hidden', borderRadius: cardRadius }}>
        <Cover sourceId={sourceId} coverId={coverId} title={title} size={fluid ? Math.max(size, 240) : size} radius={0} style={fluid ? { width: '100%', height: 'auto', aspectRatio: '1' } : undefined} />
        {tag ? <span style={{ position: 'absolute', top: 8, left: 8, zIndex: 10, fontSize: tv ? 15 : 9, fontWeight: 600, letterSpacing: '0.1em', padding: '2px 6px', borderRadius: 6, background: 'rgba(0,0,0,0.7)', color: TV.text }}>{tag}</span> : null}
      </div>
    </div>
  )
  return (
    <div {...station(onPress, holdable ? (el) => { setHeldCard(heldOn ? null : testId); if (!heldOn && fx === 'expand') centerExpandedCard(el) } : undefined, { 'data-testid': testId, ...(init ? { 'data-init': '' } : {}), ...(heldOn && holdable ? { 'data-fx-on': '1' } : {}) })} className="group" data-music-card="" data-fx={fx}
      style={{ width: fluid ? '100%' : expand ? 'auto' : size, minWidth: 0, flexShrink: 0, cursor: 'pointer', display: 'flex', flexDirection: 'column', ...(expand ? { ['--music-expand-w' as never]: `${panelW}px` } : null) }}>
      {expand ? (
        <div data-music-expand-shell="" style={{ display: 'flex', alignItems: 'stretch', borderRadius: cardRadius, height: size }}>
          {art}
          <div data-music-expand="" aria-hidden="false">
            {/*
              Telefon (små kort, 140 höga): Spela är en rund ikon i nedre högra hörnet, så texten får
              hela höjden (Jerry 2026-12-16: "text kapas i höjd"). Raderna krymper aldrig (flexShrink 0):
              i den låga kolumnen klämdes titeln och artisten annars ihop och kapades.
            */}
            <div style={{ position: 'relative', width: 'max-content', minWidth: tv ? 200 : 132, maxWidth: panelW, height: '100%', boxSizing: 'border-box', padding: tv ? '20px 22px' : small ? '10px 12px' : '14px 16px', display: 'flex', flexDirection: 'column', gap: tv ? 6 : small ? 3 : 4, textAlign: 'left' }}>
              <div style={{ flexShrink: 0, fontSize: tv ? 23 : small ? 14 : 15, fontWeight: 700, lineHeight: 1.25, color: '#fff', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{title}</div>
              {info!.artist ? <div style={{ flexShrink: 0, fontSize: tv ? 19 : 13, lineHeight: 1.3, color: 'rgba(226,232,240,0.85)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{info!.artist}</div> : null}
              {facts ? <div style={{ flexShrink: 0, fontSize: tv ? 17 : small ? 10 : 11, lineHeight: 1.4, textTransform: 'uppercase', letterSpacing: '0.14em', color: 'rgba(203,213,225,0.6)', marginTop: tv ? 6 : small ? 2 : 4 }}>{facts}</div> : null}
              {length ? <div style={{ flexShrink: 0, fontSize: tv ? 19 : 12.5, lineHeight: 1.3, color: 'rgba(203,213,225,0.75)', ...(small && info!.onPlay ? { paddingRight: 44 } : null) }}>{length}</div> : null}
              {info!.onPlay ? (
                small ? (
                  <div data-testid={`${testId}-play`} data-play-icon="" role="button" aria-label={`${mt('play')}: ${title}`}
                    onClick={(e) => { e.stopPropagation(); info!.onPlay!() }}
                    style={{ position: 'absolute', right: 10, bottom: 10, width: 38, height: 38, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', background: '#fff', color: '#000' }}>
                    <Icons.Play size={15} />
                  </div>
                ) : (
                  <div data-testid={`${testId}-play`} role="button" aria-label={`${mt('play')}: ${title}`}
                    onClick={(e) => { e.stopPropagation(); info!.onPlay!() }}
                    style={{ marginTop: 'auto', flexShrink: 0, alignSelf: 'flex-start', minHeight: tv ? 56 : 36, boxSizing: 'border-box', padding: tv ? '0 26px' : '0 16px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: tv ? 21 : 13, fontWeight: 600, background: '#fff', color: '#000' }}>
                    <Icons.Play size={tv ? 18 : 13} />{mt('play')}
                  </div>
                )
              ) : null}
            </div>
          </div>
        </div>
      ) : art}
      {/* Samma mall överallt utom på telefonens små kort: spärrad versalrad, sedan titeln. TV: Live TV:s TV-skala (titel 23, mindre text 19). */}
      {/* Egen märkning, inte appens [data-card-caption]: den döljs i TV-läget (heron speglar titeln på startsidan), och då syntes inga namn under spellistor och album i Musik (Jerry 2026-12-18). */}
      <div data-music-card-caption="" style={{ padding: tv ? '12px 6px 0' : small ? '8px 2px 0' : '10px 10px 0', ...(expand ? { width: size, boxSizing: 'border-box' as const } : null) }}>
        {/* TV-rutnätet (smala kolumner): mindre versalrad, så artistnamnet inte bryts i flera rader (Jerry 2026-12-19). */}
        {sub ? <div style={{ fontSize: tv ? (fluid ? 16 : 19) : small ? 11 : 9, textTransform: 'uppercase', letterSpacing: tv ? (fluid ? '0.08em' : '0.12em') : small ? '0.14em' : '0.22em', color: 'rgba(203,213,225,0.6)', lineHeight: tv ? 1.3 : 1.5, overflowWrap: 'anywhere' }}>{sub}</div> : null}
        {/* Titeln radbryts och klipps aldrig (synläget). */}
        <div style={{ marginTop: tv ? 4 : 2, fontSize: tv ? 23 : small ? 14 : 12.8, fontWeight: 600, lineHeight: tv ? 1.25 : 1.375, color: '#fff', overflowWrap: 'anywhere' }}>{title}</div>
      </div>
    </div>
  )
}

function ContinueCard({ item, phone, onOpen, init = false, wide }: { item: RecentItem; phone: boolean; onOpen(): void; init?: boolean; /** Telefon: hela bredden ('full'), eller nästan hela så nästa kort sticker fram ('peek'). */ wide?: 'full' | 'peek' }) {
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
  // Spela blir Pausa medan just det här albumet/spellistan spelar (Jerry 2026-12-19); pausat fortsätter samma låt.
  const here = usePlayerField((p) => {
    const cur = p.queue.current
    if (!cur || p.queue.contextLabel !== item.title) return false
    return item.kind !== 'album' || cur.albumId === undefined || cur.albumId === item.id
  })
  const pauseHere = usePlayerField((p) => p.playing) && here
  const press = () => { if (here) musicPlayer.toggle(); else void play() }
  return (
    <div {...station(onOpen, undefined, { 'data-testid': `music-continue-${item.id}`, ...(init ? { 'data-init': '' } : {}) })} style={{ ...cardStyle, display: 'flex', alignItems: 'center', gap: 14, padding: 10, cursor: 'pointer', ...(wide ? { flex: `0 0 ${wide === 'peek' ? 'calc(100% - 36px)' : '100%'}`, boxSizing: 'border-box' as const, minWidth: 0, scrollSnapAlign: 'start' as const } : null) }}>
      <Cover sourceId={item.sourceId} coverId={item.coverId} title={item.title} size={phone ? 48 : tv ? 96 : 48} radius={10} />
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontSize: phone ? 15 : tv ? 23 : 14, fontWeight: 600, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{item.title}</div>
        <div style={{ fontSize: phone ? 13 : tv ? 19 : 12, color: TV.dim }}>{item.subtitle}</div>
      </div>
      {/* Egen station: kortet under får varken klicket, OK-tangenten eller hållet. */}
      <div
        data-f=""
        tabIndex={0}
        role="button"
        aria-label={pauseHere ? mt('pause') : mt('play')}
        data-testid={`music-continue-play-${item.id}`}
        onClick={(e) => { e.stopPropagation(); press() }}
        onKeyDown={(e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return
          e.preventDefault()
          e.stopPropagation()
          press()
        }}
        onKeyUp={(e) => e.stopPropagation()}
        onPointerDown={(e) => e.stopPropagation()}
        onPointerUp={(e) => e.stopPropagation()}
        onContextMenu={(e) => e.stopPropagation()}
        style={{ width: phone ? 36 : tv ? 56 : 40, height: phone ? 36 : tv ? 56 : 40, borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0, cursor: 'pointer' }}
      >
        {pauseHere ? <Icons.Pause size={phone ? 16 : tv ? 20 : 16} /> : <Icons.Play size={phone ? 16 : tv ? 20 : 16} />}
      </div>
    </div>
  )
}

export function SearchResults({ results, loading, phone, coverSize, openAlbum }: { results: { albums: Album[]; tracks: Track[] } | null; loading: boolean; phone: boolean; coverSize: number; openAlbum(a: Album): void }) {
  const { mt } = useMusicText()
  const tv = useTvMode()
  const desktop = !phone && !tv
  const platform: Platform = phone ? 'phone' : tv ? 'tv' : 'desktop'
  const trackMenu = useTrackMenu(platform)
  if (!results) return <div style={{ color: TV.dim }}>{loading ? mt('loading') : null}</div>
  if (results.albums.length === 0 && results.tracks.length === 0) return <div style={{ color: TV.dim, fontSize: phone ? 15 : tv ? 18 : 14 }}>{mt('noResults')}</div>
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
          {tv ? <TrackList tracks={results.tracks} platform="tv" label={mt('tracks')} testPrefix="music-search-track" /> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? PHONE_ROW_GAP : 4 }}>
            {results.tracks.map((t, i) => (
              <div key={`${t.sourceId}:${t.id}`} {...station(() => musicPlayer.play(results.tracks, i, mt('tracks')), (el) => trackMenu.openTrack(t, el), { 'data-testid': `music-search-track-${t.id}` })} style={{ display: 'flex', alignItems: 'center', gap: desktop ? 10 : 14, padding: desktop ? '6px 12px' : '8px 10px', cursor: 'pointer', boxSizing: 'border-box', ...(phone ? PHONE_ROW_GLASS : { borderRadius: desktop ? 10 : 12 }) }}>
                {(() => {
                  const sub = [t.artist, t.album].filter(Boolean).join(' · ')
                  const tools = <TrackRowTools t={t} platform={platform} testId={`music-search-track-${t.id}`} menu={trackMenu} />
                  // Telefonen: titeln över hela bredden, ikonerna på raden under (phone-row.tsx).
                  if (phone) return <PhoneSongRow title={t.title} sub={sub} tools={tools} lengthTestId={`music-search-track-${t.id}-length`} length={formatDuration(t.durationSec)} mark={<QueuedMark t={t} platform={platform} />} cover={<Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={44} radius={8} />} />
                  return (
                    <>
                      <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tv ? 52 : 40} radius={8} />
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: tv ? 19 : 14, fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
                        <div style={{ fontSize: tv ? 15 : 12, color: TV.dim }}>{sub}</div>
                      </div>
                      <QueuedMark t={t} platform={platform} />
                      {tools}
                    </>
                  )
                })()}
              </div>
            ))}
          </div>
          )}
          {trackMenu.node}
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

