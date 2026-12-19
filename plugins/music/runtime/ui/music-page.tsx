import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { lockBodyScroll, requestBrowseBack, unlockBodyScroll, useTvMode, type BrowsePageProps } from '@/lib/plugin-sdk'
import { Icons, TV, TvFocusStyle, station } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { usePhoneSurface } from '../../../_shared/tv-kit/hooks/usePhoneSurface'
import type { Album, Playlist } from '../model'
import { AlbumView } from './album-view'
import type { Platform } from './cover'
import { useLayers } from './layers'
import { MusicHome } from './music-home'
import { MusicStyles } from './music-styles'
import { MiniPlayer, PHONE_LAYOUT_CSS } from './mini-player'
import { NowPlaying, setNowPlayingMode } from './now-playing'
import { useBackdropCover } from './backdrop-store'
import { HomeRowsSettings } from './home-rows-settings'
import { SettingsLayout, isSettingsSection } from './settings-layout'
import { CoverBackdrop, coverUrl } from './cover'
import { MusicToast } from './toast'
import { QueueEmpty, QueuePanel } from './queue-panel'
import { SourcesSettings } from './sources-settings'
import { SpotifyImport } from './spotify-import'
import { PartyView } from './party-view'
import { LOCAL_SOURCE_ID } from '../playlists/local-playlists'
import { getPlayerSnapshot, usePlayerField } from '../player/engine'
import { markMusicPageMounted } from './page-presence'
import { PAGE_FILL_ATTR, PAGE_FILL_RULE, PageFill, useHostFrame } from './page-fill'
import { isMusicSection, type MusicSection, onMusicQueueRequest, onMusicSubBack, setMusicSubDepth, onNowPlayingRequest, setMusicFrom, setMusicSection, useMusicFrameActive, useMusicNav, setNowPlayingOpen, setMusicSubPageOpen, setMusicQueuePageOpen } from './music-nav'
import { musicBack } from './music-frame'
import { SCROLL_ATTR, UNSCALED_ATTR, UNSCALE_CSS } from './unscale'
import type { ArtistEntry } from '../library/catalog'
import { ArtistView } from './artist-view'
import { SearchSection } from './sections/search-page'
import { SectionPage, type SectionProps } from './sections/section-shell'
import { StatsSection } from './sections/stats-page'
import { PlaylistsSection } from './sections/playlists-page'
import { RadioSection } from './sections/radio-page'
import { DownloadsSection } from './sections/downloads-page'
import { AudioSection } from './sections/audio-page'
import { AlbumsSection } from './sections/albums-page'
import { ArtistsSection } from './sections/artists-page'
import { SongsSection } from './sections/songs-page'

type Sub =
  | { view: 'album' | 'playlist'; id: string; sourceId: string; /** Titel och artist från kortet: albumsidan hittar samma skiva på en annan server om källan är nere. */ hint?: { title: string; artist: string } }
  | { view: 'sources' }
  | { view: 'import' }
  | { view: 'party' }
  | { view: 'artist'; entry: ArtistEntry }
  | { view: 'queue' }

export function MusicPage({ params, onNavigate }: BrowsePageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const isTv = useTvMode()
  const phone = usePhoneSurface(rootRef) && !isTv
  const { mt } = useMusicText()
  const platform: Platform = isTv ? 'tv' : phone ? 'phone' : 'desktop'
  // TV: Bakåt på hemvyn lämnar sidan — tillbaka till sidan man kom ifrån
  // (`from`, t.ex. Live TV:s räls), annars till appens startsida.
  const from = params?.from
  // Samma regel som menyns Tillbaka (musicBack): ramen runt bibliotekshemmet
  // och en Live TV som saknas går ut via värden.
  const leave = () => musicBack(onNavigate, requestBrowseBack, from ?? null)
  // Musikens meny (ramen) väljer sektion; sidan visar den. Bakåt på TV går
  // från en sektion till Hem först, sedan ut.
  const nav = useMusicNav()
  const frameActive = useMusicFrameActive()
  const sectionRef = useRef(nav.section)
  sectionRef.current = nav.section
  const rootBack = () => { if (sectionRef.current !== 'home') setMusicSection('home'); else leave() }
  const { pushLayer } = useLayers(rootRef, isTv ? rootBack : undefined)
  // TV i ramen (Live TV:s räls runt sidan): sidan fyller skärmen bredvid
  // rälsen. Värdens låda märks medan sidan visas, som Live TV:s `data-lt-bleed`.
  const framed = useHostFrame()
  const fill = framed && isTv
  // Skrivbordet ritas i riktiga pixlar och rullar själv (unscale.ts).
  const unscaled = !isTv && !phone
  useLayoutEffect(() => {
    if (!fill) return
    const page = rootRef.current?.closest<HTMLElement>('[data-tv-browse-page]')
    if (!page) return
    page.setAttribute(PAGE_FILL_ATTR, '1')
    return () => page.removeAttribute(PAGE_FILL_ATTR)
  }, [fill])
  // Undersidor som en stack: varje öppnad sida är ett lager, så Bakåt går ett steg.
  const [stack, setStack] = useState<Sub[]>([])
  const top = stack[stack.length - 1]

  const closers = useRef<Array<() => void>>([])
  const npOpenRef = useRef(false)
  const open = (sub: Sub) => {
    setStack((s) => [...s, sub])
    const close = () => { off(); closers.current = closers.current.filter((c) => c !== close); setStack((s) => s.slice(0, -1)) }
    const off = pushLayer(close)
    closers.current.push(close)
  }
  /** Stäng den översta undersidan (t.ex. när en spellista tagits bort). */
  const closeTopPage = () => { closers.current[closers.current.length - 1]?.() }
  // Menyns Tillbaka stänger den översta undersidan (Spelas nu först, om den står öppen).
  useEffect(() => { setMusicSubDepth(stack.length + (npOpenRef.current ? 1 : 0)); return () => setMusicSubDepth(0) })
  useEffect(() => { setMusicSubPageOpen(stack.length > 0) }, [stack.length])
  useEffect(() => () => setMusicSubPageOpen(false), [])
  const subBack = useRef<() => void>(() => {})
  useEffect(() => onMusicSubBack(() => subBack.current()), [])
  const openAlbum = (a: Album) => open({ view: 'album', id: a.id, sourceId: a.sourceId, ...(a.title ? { hint: { title: a.title, artist: a.artist ?? '' } } : {}) })
  const openPlaylist = (p: Playlist) => open({ view: 'playlist', id: p.id, sourceId: p.sourceId })
  const openSources = () => open({ view: 'sources' })
  const openImport = () => open({ view: 'import' })
  const openParty = () => open({ view: 'party' })
  const openArtist = (entry: ArtistEntry) => open({ view: 'artist', entry })
  // Importen klar: importsidan byts mot den nya spellistan (Bakåt går till Källor).
  const openImported = (id: string) => { closeTopPage(); open({ view: 'playlist', id, sourceId: LOCAL_SOURCE_ID }) }

  // Spelas nu och kön är egna lager ovanpå undersidorna (Bakåt: kö → Spelas nu).
  const [npOpen, setNpOpen] = useState(false)
  const [queueOpen, setQueueOpen] = useState(false)
  const openLayer = (set: (v: boolean) => void) => {
    set(true)
    const off = pushLayer(() => { off(); set(false) })
    return off
  }
  const layerOffs = useRef<{ np?: () => void; queue?: () => void }>({})
  const openNowPlaying = () => { layerOffs.current.np = openLayer(setNpOpen) }
  const closeNowPlaying = () => { layerOffs.current.queue?.(); setQueueOpen(false); layerOffs.current.np?.(); setNpOpen(false) }
  const openQueue = () => { layerOffs.current.queue = openLayer(setQueueOpen) }
  const closeQueue = () => { layerOffs.current.queue?.(); setQueueOpen(false) }
  npOpenRef.current = npOpen
  useEffect(() => { setNowPlayingOpen(npOpen); return () => setNowPlayingOpen(false) }, [npOpen])
  subBack.current = () => { if (npOpen) closeNowPlaying(); else closeTopPage() }
  const hasCurrent = usePlayerField((p) => p.queue.current !== null)
  useEffect(() => { if (npOpen && !hasCurrent) closeNowPlaying() })
  // Skrivbordet: Spelas nu är en vy med Kö/Text som flikar; ingen egen kö-panel.
  const desktop = platform === 'desktop'
  const pageCover = useBackdropCover()
  const phoneCoverUrl = phone && pageCover ? coverUrl(pageCover.sourceId, pageCover.coverId, 96) : null
  const [npSide, setNpSide] = useState<'queue' | 'lyrics' | 'closed'>('queue')
  const showLyrics = () => { if (desktop) setNpSide('lyrics'); else setNowPlayingMode('split'); if (!npOpen) openNowPlaying() }
  const showQueue = () => { if (!npOpen) openNowPlaying(); if (desktop) setNpSide('queue'); else if (!queueOpen) openQueue() }
  // Skrivbordet: Spelas nu öppnas i coverflow (panelen stängd), från minispelaren och från en Spela-knapp.
  const showNowPlaying = () => { if (desktop) setNpSide('closed'); if (!npOpen) openNowPlaying() }
  const mini = <MiniPlayer platform={platform} onOpen={showNowPlaying} onOpenLyrics={showLyrics} onOpenQueue={platform === 'tv' ? () => queueReq.current() : showQueue} covered={npOpen} />
  const npReq = useRef<(fromRail: boolean) => void>(() => {})
  npReq.current = (fromRail) => {
    if (!getPlayerSnapshot().queue.current) return
    if (!fromRail) { if (desktop) showNowPlaying(); return }
    // Från menyns Spelas-post: öppna (alla plattformar) och lägg fokus på play/paus, också när spelaren redan står öppen.
    showNowPlaying()
    setTimeout(() => document.querySelector<HTMLElement>('[data-testid="music-np-toggle"]')?.focus({ preventScroll: true }), 0)
  }
  useEffect(() => onNowPlayingRequest((fromRail) => npReq.current(fromRail)), [])
  // Krysset i coverflow: till albumet som spelas. Står dess sida redan överst stängs bara Spelas nu.
  const toPlayingAlbum = (t: { albumId?: string; sourceId: string; album: string; artist: string }) => {
    closeNowPlaying()
    if (!t.albumId) return
    if (top && top.view === 'album' && top.id === t.albumId && top.sourceId === t.sourceId) return
    openAlbum({ id: t.albumId, sourceId: t.sourceId, title: t.album, artist: t.artist })
  }
  useEffect(() => markMusicPageMounted(), [])
  /*
    DOKUMENTET FÅR INTE RULLA BAKOM TELEFONSIDAN (Jerry 2026-12-16, mätt på en
    S21: "spelaren följer med om man scrollar uppåt, och fastnar där"). Värdens
    <main> har 112 px bottenluft för flikraden, så dokumentet var 112 px högre
    än skärmen och gick att dra uppåt — då följde hela sidans låda med, och med
    den minispelaren och flikraden. Musiksidan rullar själv (PHONE_LAYOUT_CSS);
    värdens rullås håller dokumentet stilla så länge sidan visas.
  */
  useEffect(() => {
    if (!phone) return
    window.scrollTo?.(0, 0)
    lockBodyScroll()
    return () => unlockBodyScroll()
  }, [phone])

  // Varifrån sidan öppnades (Tillbaka i menyn) och en sektion i länken.
  useEffect(() => {
    setMusicFrom(params?.from ?? null)
    if (isMusicSection(params?.section)) setMusicSection(params.section)
  }, [params?.from, params?.section]) // eslint-disable-line react-hooks/exhaustive-deps
  // Ett val i menyn tömmer stacken: Album när en albumsida står öppen går till listan.
  const seenSeq = useRef(nav.seq)
  useEffect(() => {
    if (nav.seq === seenSeq.current) return
    seenSeq.current = nav.seq
    if (npOpen) closeNowPlaying()
    for (const close of [...closers.current].reverse()) close()
  }, [nav.seq]) // eslint-disable-line react-hooks/exhaustive-deps
  /*
    MENYNS KÖ ÄR EN EGEN SIDA (Jerry 2026-12-19: "Kö hoppade till Playing, det
    ska den inte. Kö ska bli aktivt i menyn, du ska vara kvar där"). Sidan visar
    det man själv köat, eller beskedet att inget är köat. Spelas nu stängs om
    den står öppen, så man hamnar på kösidan och inte bakom spelaren.
  */
  const queueReq = useRef<() => void>(() => {})
  queueReq.current = () => {
    if (npOpen) closeNowPlaying()
    if (top?.view !== 'queue') open({ view: 'queue' })
  }
  const queueOnTop = top?.view === 'queue'
  useEffect(() => { setMusicQueuePageOpen(queueOnTop); return () => setMusicQueuePageOpen(false) }, [queueOnTop])
  useEffect(() => onMusicQueueRequest(() => queueReq.current()), [])

  // Länk in (global mini-spelare, djuplänk): ?album=&source= / ?playlist=&source=
  // öppnar den sidan som ett lager ovanpå hemmet; ?np=1 öppnar Spelas nu om
  // något ligger i kön. Läses en gång per länk.
  const linkKey = params ? JSON.stringify(params) : ''
  useEffect(() => {
    if (!params) return
    const source = params.source
    if (source && params.album) open({ view: 'album', id: params.album, sourceId: source })
    else if (source && params.playlist) open({ view: 'playlist', id: params.playlist, sourceId: source })
    if (params.np === '1' && getPlayerSnapshot().queue.current && !npOpen) openNowPlaying()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [linkKey])

  /*
    NY SIDA BÖRJAR ÖVERST (Jerry 2026-12-18: "gick in på songs, hamnade långt
    ner"). Hemmet ligger kvar monterat under en undersida och rullytan delas,
    så Songs ärvde hemmets läge. Vid varje sidbyte rullas sidan, dess egen
    rullyta och värdens rullyta (närmaste [data-scroll] utanför) till toppen —
    före målningen, så det aldrig syns en bildruta längre ner.
  */
  useLayoutEffect(() => {
    const root = rootRef.current
    if (!root) return
    root.scrollTop = 0
    const own = root.querySelector<HTMLElement>(`:scope > [${SCROLL_ATTR}]`)
    if (own) own.scrollTop = 0
    const host = root.parentElement?.closest<HTMLElement>('[data-scroll]')
    if (host) host.scrollTop = 0
  }, [nav.section])

  // Nytt lager: fokus till dess data-init (TV), annars överst.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const t = setTimeout(() => {
      const init = root.querySelector<HTMLElement>('[data-init]')
      if (isTv && init) init.focus({ preventScroll: false })
      root.scrollTo?.({ top: 0 })
      root.querySelector<HTMLElement>(`:scope > [${SCROLL_ATTR}]`)?.scrollTo?.({ top: 0 })
    }, 0)
    return () => clearTimeout(t)
  }, [stack.length, isTv])

  return (
    <div
      ref={rootRef}
      data-music-root=""
      data-live-tv-tv-root=""
      data-lt-phone={phone ? '1' : undefined}
      {...(unscaled ? { [UNSCALED_ATTR]: 'page' } : null)}
      // Ingen egen bakgrund: appens sida syns igenom, så det inte blir en skarv
      // under menyknappen. Flexkolumn: en vy med `margin: auto` hamnar mitt på
      // sidan, och faller tillbaka till toppen när den är högre än sidan.
      // `isolation`: albumsidans bakgrund (z-index -1) stannar ovanför appens sida.
      style={{ minHeight: '100%', display: 'flex', flexDirection: 'column', color: TV.text, fontFamily: TV.font, position: 'relative', isolation: 'isolate',
      }}
    >
      {/* Skrivbord OCH TV (Jerry 2026-12-16: "tv-läget, bakgrunden ändras ej efter album, bara rail-menyn"). TV får omslaget utan oskärpa, se CoverBackdrop. */}
      {(desktop || platform === 'tv') && pageCover ? <CoverBackdrop sourceId={pageCover.sourceId} coverId={pageCover.coverId} platform={platform} /> : null}
      <TvFocusStyle />
      <MusicStyles />
      {unscaled ? <style data-music-unscale="">{UNSCALE_CSS}</style> : null}
      {phone ? <style data-music-phone-layout="">{PHONE_LAYOUT_CSS}</style> : null}
      {/*
        TELEFONEN TAR FÄRG AV ALBUMET (Jerry 2026-12-16), på samma sätt som skrivbordet: omslaget
        suddat bakom hela sidan med en mörk toning ovanpå, och samma bild i remsan över statusraden.
        En ren färgton (omslagets medelfärg) provades först på hans telefon och blev grå — ett
        färgglatt omslag jämnar ut sig. Bilden är 64 px och ligger still, så den kostar lite att rulla över.
      */}
      {phone && phoneCoverUrl ? (
        <div data-testid="music-phone-backdrop" aria-hidden="true" style={{ position: 'fixed', inset: 0, zIndex: -1, pointerEvents: 'none', overflow: 'hidden' }}>
          {/* Samma recept som Spelas nu:s bakgrund (NpBackdrop i now-playing.tsx), så sidan och Spelas nu har samma färg (Jerry 2026-12-16: "bakgrundsfärgen kan ju tas från den"). */}
          <div style={{ position: 'absolute', inset: '-15%', backgroundImage: `url("${phoneCoverUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.9, filter: 'blur(110px) saturate(1.2)' }} />
          <div style={{ position: 'absolute', inset: 0, background: 'linear-gradient(180deg, rgba(0,0,0,0.3) 0%, rgba(0,0,0,0.78) 100%)' }} />
        </div>
      ) : null}
      {phone ? (
        <div data-music-status-scrim="" aria-hidden="true" style={{ overflow: 'hidden' }}>
          {phoneCoverUrl ? <>
            <div style={{ position: 'absolute', left: '-15vw', right: '-15vw', top: '-15vh', height: '130vh', backgroundImage: `url("${phoneCoverUrl}")`, backgroundSize: 'cover', backgroundPosition: 'center', opacity: 0.9, filter: 'blur(110px) saturate(1.2)' }} />
            <div style={{ position: 'absolute', inset: 0, background: 'rgba(0,0,0,0.3)' }} />
          </> : null}
        </div>
      ) : null}
      {fill ? <style data-music-fill-rule="">{PAGE_FILL_RULE}</style> : null}
      <PageFill.Provider value={fill}>
      {top && platform !== 'tv' && !(desktop && frameActive) ? (
        // Mus och pekskärm: en synlig väg tillbaka (TV har fjärrens Bakåt).
        <div {...station(closeTopPage, undefined, { 'data-testid': 'music-sub-back', 'aria-label': mt('back'), ...(phone ? { 'data-music-sub-back': '' } : {}) })}
          // Telefon: ritningens runda pil utan text (Jerry 2026-12-16). Skrivbordet utan egen meny har kvar pillret med texten.
          style={{ position: 'absolute', top: phone ? 12 : 24, left: phone ? 12 : 24, zIndex: 6, height: 44, ...(phone ? { width: 44, justifyContent: 'center', padding: 0 } : { padding: '0 16px 0 10px' }), boxSizing: 'border-box', borderRadius: 999, display: 'inline-flex', alignItems: 'center', gap: 4, cursor: 'pointer',
            background: 'rgba(20,20,24,0.55)', backdropFilter: 'blur(16px)', WebkitBackdropFilter: 'blur(16px)', border: `1px solid ${TV.lineCard}`, color: TV.text, fontSize: 15, fontWeight: 600 }}>
          <Icons.ChevronLeft size={phone ? 22 : 20} />{phone ? null : mt('back')}
        </div>
      ) : null}
      <div {...{ [SCROLL_ATTR]: '' }} style={{ display: 'contents' }}>
      {/* Rotvyn står kvar (dold) under en undersida, så sökningen, laddade
          sidor och platsen finns kvar när man går tillbaka. */}
      <div data-music-root-view="" style={{ display: top ? 'none' : 'contents' }}>
        {nav.section === 'home' ? (
          <MusicHome platform={platform} framed={frameActive} openAlbum={openAlbum} openPlaylist={openPlaylist} openSources={openSources} openParty={openParty} pushLayer={pushLayer} />
        ) : isSettingsSection(nav.section) ? (
          <SettingsLayout platform={platform} active={nav.section}>
            {nav.section === 'sources' ? (
              <SourcesSettings platform={platform} pushLayer={pushLayer} openImport={openImport} onSourceAdded={() => setMusicSection('home')} hideScrobble={frameActive} inSettings />
            ) : nav.section === 'audio' ? (
              <AudioSection platform={platform} openAlbum={openAlbum} openPlaylist={openPlaylist} openSources={openSources} pushLayer={pushLayer} />
            ) : (
              <HomeRowsSettings platform={platform} pushLayer={pushLayer} />
            )}
          </SettingsLayout>
        ) : (
          <Section section={nav.section} props={{ platform, openAlbum, openPlaylist, openSources, pushLayer }} openArtist={openArtist} />
        )}
      </div>
      {!top ? null : top.view === 'sources' ? (
        <SourcesSettings platform={platform} pushLayer={pushLayer} openImport={openImport} onSourceAdded={closeTopPage} hideScrobble={frameActive} />
      ) : top.view === 'party' ? (
        <PartyView platform={platform} />
      ) : top.view === 'import' ? (
        <SpotifyImport platform={platform} onCreated={openImported} />
      ) : top.view === 'queue' ? (
        <QueuePage platform={platform} pushLayer={pushLayer} />
      ) : top.view === 'artist' ? (
        <ArtistView key={top.entry.name} entry={top.entry} platform={platform} openAlbum={openAlbum} openFullscreen={showNowPlaying} />
      ) : (
        <AlbumView key={`${top.view}:${top.sourceId}:${top.id}`} kind={top.view} id={top.id} sourceId={top.sourceId} hint={top.hint} platform={platform} pushLayer={pushLayer} onClose={closeTopPage} openLyrics={showLyrics} openFullscreen={showNowPlaying} />
      )}
      {/* Spelaren står sist på sidan och fäster i botten, på skrivbord och TV lika (TV hade förut ett pill uppe till höger). */}
      {mini}
      {/* Luft för minispelaren, så sista raden alltid går att rulla förbi den. flexShrink 0: i den rullande
          flexkolumnen klämdes luften annars ihop till 0 (mätt på en S21 2026-12-16) och spelaren låg över innehållet. */}
      {platform === 'phone' ? <div aria-hidden="true" data-music-mini-room="" style={{ height: 84, flexShrink: 0 }} /> : null}
      </div>
      {npOpen ? (
        <NowPlaying platform={platform} onClose={closeNowPlaying} onOpenQueue={showQueue} queueOpen={queueOpen} onCloseQueue={closeQueue} pushLayer={pushLayer} side={desktop ? npSide : undefined} onSide={setNpSide}
          onGoToAlbum={(t) => { if (t.albumId) toPlayingAlbum(t) }}
          onCloseToAlbum={toPlayingAlbum}
          onOpenAlbum={(a) => { closeNowPlaying(); openAlbum(a) }}
          onStartParty={() => { closeNowPlaying(); openParty() }}>
          {desktop || queueOpen ? <QueuePanel platform={platform} onClose={closeQueue} pushLayer={pushLayer} docked={desktop || platform === 'tv'} /> : null}
        </NowPlaying>
      ) : null}
      <MusicToast tv={isTv} />
      </PageFill.Provider>
    </div>
  )
}

/** Menyns sektioner utom Hem och Källor. */
function Section({ section, props, openArtist }: { section: Exclude<MusicSection, 'home' | 'sources' | 'audio' | 'layout'>; props: SectionProps; openArtist(a: ArtistEntry): void }) {
  switch (section) {
    case 'search': return <SearchSection {...props} />
    case 'stats': return <StatsSection {...props} />
    case 'albums': return <AlbumsSection {...props} />
    case 'artists': return <ArtistsSection {...props} openArtist={openArtist} />
    case 'songs': return <SongsSection {...props} />
    case 'playlists': return <PlaylistsSection {...props} />
    case 'radio': return <RadioSection {...props} />
    case 'downloads': return <DownloadsSection {...props} />
  }
}

/** Kösidan: det man själv köat, eller tomma köns besked med + Lägg till låtar. TV: fokus på första raden eller knappen. */
function QueuePage({ platform, pushLayer }: { platform: Platform; pushLayer: (close: () => void) => () => void }) {
  const { mt } = useMusicText()
  const hasOwn = usePlayerField((p) => p.queue.upNext.some((t) => t.queued === true))
  // En tick efter sidans lagerfokus (första [data-init] i roten, som annars är det dolda hemmets kort).
  useEffect(() => {
    if (platform !== 'tv') return
    let inner: ReturnType<typeof setTimeout> | undefined
    const outer = setTimeout(() => { inner = setTimeout(() => document.querySelector<HTMLElement>('[data-testid="music-queue-page"] [data-testid="music-queue-row-0"], [data-testid="music-queue-add-songs"]')?.focus({ preventScroll: true }), 0) }, 0)
    return () => { clearTimeout(outer); if (inner) clearTimeout(inner) }
  }, [platform])
  return (
    <div data-testid="music-queue-page" style={{ display: 'contents' }}>
      <SectionPage id="queue" underBack title={mt('queue')} platform={platform}>
        {hasOwn ? <QueuePanel platform={platform} onClose={() => {}} pushLayer={pushLayer} page /> : <QueueEmpty platform={platform} init />}
      </SectionPage>
    </div>
  )
}
