'use client'

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ComponentType, type CSSProperties, type ReactNode, type RefObject } from 'react'
import { TV_TYPE_SCALE_CSS } from './tv-type-scale'
import { getTvGlassMenu, requestBrowseBack, useTvMode, type BrowsePageProps, type TvGlassMenuAction, type TvGlassMenuTarget } from '@/lib/plugin-sdk'
import { channelKey, type M3uChannel } from '../live-tv-data'
import { useLiveTvModel, type LiveTvModel } from '../live-tv-model'
import { LIVE_TV_BROWSE_PAGE_ID, LIVE_TV_SPORT_PAGE_ID, encodeChannelParams, type PlayRequest } from '../live-tv-shell'
import { channelFromParams } from './channel-detail'
import { PinGate } from '../live-tv-ui'
import { activeProfileHasPin, isPlaybackGated, isPlayLocked, isSettingsUnlockedThisSession, isUnlockedThisSession, markSettingsUnlockedThisSession, markUnlockedThisSession, pinSupportAvailable, toggleChannelLock, verifyActiveProfilePin } from '../channel-locks'
import { useNarrowSurface } from '../hooks/useNarrowSurface'
import { usePhoneSurface } from '../hooks/usePhoneSurface'
import { useSwipeBack } from '../hooks/useSwipeBack'
import { useTvText, type TvStringKey } from './tv-strings'
import { isDesktopTauri } from './guide-surface'
import { TV, TvFocusStyle, dp, station, Icons } from './tv-ui'
import { liveColorVars, liveColors } from './v2-tokens'
import { TvRail, shellRailActive, externalRailTarget, MUSIC_PLUGIN_ID } from './tv-rail'
import { usePluginPresent } from '../../../_shared/plugin-presence'
import { TvHoldAffordance } from './tv-hold-affordance'
import { getTvSettings, useTvSettings, type TvSettings } from './tv-settings-store'
import { PerfHud } from './perf-hud'
import { recordChannelWatch } from '../channel-history'
import { externalPlayerFn } from '../external-player'
import { addToFirstFree, getMultiviewState, setMultiviewState, useMultiviewImmersive } from './tv-multiview-store'
import { createZapBuffer, resolveZap } from './tv-zap'
import { useRemoteKeys, type RemoteKeysState } from './use-remote-keys'
import { useTextPrompt } from './tv-text-entry'
import { CHANNEL_NUMBER_MAX, setChannelHidden, setChannelName, setChannelNumber, sourceName } from '../channel-overrides'
import { releaseAllSurfaces } from './video-surface'
import { cutoutClipPath, useSurfaceCutouts, type SurfaceCutout } from './surface-cutouts'
import { buildTvPlayerProps } from './tv-player-props'
import { peekDetachedPlayer, publishShellPlayer, releaseShellPlayer, usePlayerHostAvailable, type HostedPlayerProps } from './player-host'
import { showRecordingsTab, useRecordings } from '../recordings'
import { useFeatureLocked } from '../supporter'
import { PlusLockedPanel } from './plus-lock-panel'
import { multiviewFor, usePlayerSport } from '../sport/tv/player-sport'
import type { LiveTvPlayerTvProps } from './tv-player-types'
import { TV_VIEWS } from './tv-views'
import { resolveStartView, startRootView } from './start-view'
import { MobileTabBar } from './mobile/mobile-tab-bar'
import { useVodCategories } from '../hooks/useVodLibrary'
import { getVodMode } from '../vod-data'
import { VOD_READY_EVENT, maybeAutoScanVod, vodHomeStatus, type VodHomeState } from '../vod-autoscan'
import { onVodCategoryChoiceChanged } from '../vod-category-filter'
import { hasVodIndex, markVodHomeRedirect, shouldRedirectToVodHome, vodHiddenForActivePlaylist, vodHomeTarget } from '../vod-home'
import { MobileSheet } from './mobile/mobile-sheet'
import { PickerPanel } from './picker-panel'
import { formatEpgShift, getChannelEpgShifts, setChannelEpgShift } from '../epg-shift'
import { epgLinkFor, epgLinkSuggestions, setEpgLink, type EpgLinkChoice } from '../epg-link'
import { shellToastStyle } from './shell-toast'

/**
 * TV-SKALETS BAKGRUND MED HÅL.
 *
 * Normalt målas `TV.bg` direkt på skalets rot. Men mpv/media3 ritar sina
 * extraytor i en vy UNDER webbvyn, så en heltäckande bakgrund gör multivyns
 * rutor svarta (ljud utan bild — uppmätt på riktig maskin). Medan minst en
 * nativ yta lever blir roten därför genomskinlig och bakgrunden ritas här i
 * stället, med ett `clip-path`-hål per ytrektangel.
 *
 * KOORDINATRYMD: hålen kommer in i SKÄRMpixlar
 * (`getBoundingClientRect`), men `clip-path` räknas i elementets EGNA
 * layoutpixlar — och TV-scenen skalar hela sidan med en `transform`
 * (`lib/tv-scene.ts` i appen). Elementet mäter sig därför självt och räknar om
 * hålen: skalan är mätt bredd / layoutbredd, vilket ger 1 utanför scenen och
 * rätt tal inuti den. Samma fälla som en gång gjorde HTML-ytans fixed-portal
 * dubbelskalad, se `video-surface.ts`.
 */
function useLocalHoleClip(ref: RefObject<HTMLElement | null>, cutouts: SurfaceCutout[]): string {
  const [clip, setClip] = useState<string>(() => cutoutClipPath([]))
  useLayoutEffect(() => {
    const measure = () => {
      const el = ref.current
      if (!el) return
      const box = el.getBoundingClientRect()
      const scale = el.offsetWidth > 0 && box.width > 0 ? box.width / el.offsetWidth : 1
      setClip(cutoutClipPath(cutouts.map((cutout) => ({
        left: (cutout.left - box.left) / scale,
        top: (cutout.top - box.top) / scale,
        width: cutout.width / scale,
        height: cutout.height / scale,
        radius: cutout.radius / scale,
      }))))
    }
    measure()
    if (typeof window === 'undefined') return
    window.addEventListener('resize', measure)
    return () => window.removeEventListener('resize', measure)
  }, [ref, cutouts])
  return clip
}

function SurfaceBackdrop({ cutouts, background }: { cutouts: SurfaceCutout[]; background: string }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const clip = useLocalHoleClip(ref, cutouts)
  return (
    <div
      ref={ref}
      data-live-tv-backdrop=""
      aria-hidden="true"
      style={{ position: 'fixed', inset: 0, background, pointerEvents: 'none', zIndex: -1, clipPath: clip, WebkitClipPath: clip }}
    />
  )
}

/** Per kanal räcker ±3 h i halvtimmar — hela ±12 h finns i den globala inställningen. */
const CHANNEL_EPG_SHIFT_CHOICES: number[] = Array.from({ length: 13 }, (_, i) => -180 + i * 30)

export type TvView = 'hub' | 'guide' | 'favs' | 'channel' | 'search' | 'multi' | 'library' | 'title' | 'cast' | 'settings' | 'sport' | 'recordings' | 'preparing'
const VIEWS: TvView[] = ['hub', 'guide', 'favs', 'channel', 'search', 'multi', 'library', 'title', 'cast', 'settings', 'sport', 'recordings', 'preparing']

/**
 * En VOD-uppspelning i APPENS spelare, inte Live TV:s.
 *
 * Kanalspelaren saknar tidslinje, längd och position — den är byggd för
 * kanaler. En film behöver spolning och återupptagning, och appens
 * `VideoPlayerModal` har allt det plus Trakt och fortsätt-titta. Strömmen är
 * fortfarande panelens: `url` går rakt in, ingen källupplösning på vägen.
 */
export interface StreamPlayRequest {
  url: string
  title: string
  tmdbId?: string | null
  mediaType?: 'movie' | 'tv'
  posterUrl?: string | null
  backdropUrl?: string | null
  year?: number | null
  season?: number
  episode?: number
  /** Inspelningens reklampauser (sekunder) — spelarens "Hoppa över reklam". */
  adBreaks?: { start: number; end: number }[]
  /** Live TV-innehåll utan TMDb-titel (inspelning): barnprofilens Live TV-val styr i appens spelare. */
  sourceKind?: 'liveTv'
}

export interface TvNav {
  view: TvView
  params: Record<string, string>
  go(view: TvView, params?: Record<string, string>): void
  back(): void
  play(request: PlayRequest): void
  /** VOD: spela i appens vanliga spelare (tidslinje, återupptagning). */
  playStream(request: StreamPlayRequest): void
  openChannel(channel: M3uChannel, programmeStart?: number): void
  openMenu(target: TvGlassMenuTarget): void
  channelMenu(channel: M3uChannel, element: HTMLElement, extra?: TvGlassMenuAction[]): void
  addToMultiview(channel: M3uChannel): void
  /**
   * Bakåt-lager. `allowZap`: lagret är ett vysteg (guidens Bakåt-kedja), inget
   * öppet fönster — sifferzappen ska fungera medan det ligger kvar.
   */
  pushLayer(close: () => void, opts?: { allowZap?: boolean }): () => void
  toast(text: string): void
  playerOpen: boolean
}

export interface TvViewProps {
  model: LiveTvModel; nav: TvNav; params: Record<string, string>; settings: TvSettings; phone: boolean
  /** Sport som egen sida (`sportOnly`): vyn är ingen sektion i Live TV och ska inte säga det. */
  standalone?: boolean
}

/**
 * Vad PIN-grinden väntar på.
 *
 * Både uppspelning av en låst kanal OCH lås/upplåsning från glasmenyn går
 * genom SAMMA grind: `channelMenu` växlade tidigare låset rakt av, vilket lät
 * vem som helst låsa upp en kanal med två knapptryck och därmed göra hela
 * föräldrakontrollen verkningslös (`tv-channel.tsx` och `tv-settings.tsx`
 * kräver PIN i båda riktningarna — menyn måste göra likadant).
 */
type PendingGate =
  | { kind: 'play'; request: PlayRequest }
  | { kind: 'lock'; channel: M3uChannel }

type PlayerProps = {
  channel: M3uChannel
  onClose: () => void
  /** Minispelaren (telefon): spelaren ritas som en ruta ovanför flikraden. */
  mini?: boolean
  /** Spelarens Bakåt krymper i stället för att stänga (bara telefon). */
  onMinimize?: () => void
  /** Tryck på minirutan: tillbaka till helskärm. */
  onExpand?: () => void
  listId?: string | null
  epgUrls?: string[]
  onSwitchChannel?: (channel: M3uChannel) => void
  tv?: LiveTvPlayerTvProps
}
type PlayerComponent = ComponentType<PlayerProps>

/**
 * Hem när biblioteket inte finns (vod-autoscan.ts `vodHomeState`): pågår
 * något öppnas förberedelsesidan (tv-vod-preparing.tsx) med förloppet; annars
 * ett besked som säger vad användaren kan göra.
 */
const VOD_HOME_PREPARING = new Set<VodHomeState>(['importing', 'indexing', 'failed', 'waiting'])
const VOD_HOME_TEXT: Record<Exclude<VodHomeState, 'ready' | 'importing' | 'indexing' | 'failed' | 'waiting'>, TvStringKey> = {
  hidden: 'vodHomeHidden', 'no-playlist': 'vodHomeNoPlaylist', 'no-vod': 'vodHomeNoVod', choose: 'vodHomeChoose',
}

/** Vyerna som målas i v2-tonen (Kanaler, guiden och deras grannar i rälsen). */
const V2_BG_VIEWS = new Set<TvView>(['hub', 'guide', 'library', 'multi', 'favs', 'settings', 'search', 'recordings', 'preparing'])

/**
 * Vyn minirutans "förstora" öppnar när man är utanför Live TV. Alltid med en
 * uttrycklig vy: en sidbegäran utan params studsar vidare till Hem när det är
 * startvyn (vod-home.ts), och då blev kanalen en ruta igen. Vyer som kräver
 * egna params (kanal, titel, person) byts mot Kanaler.
 */
const EXPAND_RETURN_VIEWS = new Set<TvView>(['hub', 'guide', 'favs', 'search', 'sport', 'recordings', 'settings'])

const BACK_KEYS = new Set(['Escape', 'Backspace', 'GoBack', 'BrowserBack'])
/** Värdens Android-bakåtbrygga ber om menyn med den här händelsen när den inte ser någon öppen yta. */
const HOST_OPEN_MENU_EVENT = 'lumio-tv-open-menu'
const ZAP_TIMEOUT_MS = 1500

export { RAIL_ITEM_NARROW, RAIL_ITEM_WIDE, RAIL_W_DESKTOP, RAIL_W_NARROW, RAIL_W_TV } from './tv-rail'

/**
 * Vyn för sidans params. Helt utan params (menyvalet, kallstart rakt in i
 * Live TV) gäller startvyn ur inställningarna; Hem ritas som Kanaler medan
 * omdirigeringen till VOD-hemmet pågår (se "LIVE TV ÖPPNAR I HEM" nedan).
 */
function viewFromParams(params: Record<string, string> | undefined, root: TvView): TvView {
  if (params === undefined) return root
  const raw = params.view
  if (raw && (VIEWS as string[]).includes(raw)) return raw as TvView
  if (!raw && params.url) return 'channel'
  return 'hub'
}

/**
 * Sportsidans vyer. Allt annat Live TV har (kanaler, guide, favoriter …) bor
 * kvar i Live TV — en länk dit från sporten är en länk IN i Live TV.
 */
const SPORT_ONLY_VIEWS: TvView[] = ['sport', 'multi']

function sportOnlyViewFromParams(params?: Record<string, string>): TvView {
  const raw = params?.view as TvView | undefined
  return raw && SPORT_ONLY_VIEWS.includes(raw) ? raw : 'sport'
}

export interface LiveTvTvShellProps extends BrowsePageProps {
  /**
   * SPORT SOM EGEN SIDA (menyvalet "Sport", Jerry 2026-10-11).
   *
   * Samma skal, samma inställningar, samma rotstil och samma sportvy som inne
   * i Live TV — men utan ikonrad och flikrad, och med Sport som rot: Bakåt i
   * roten lämnar sidan som vilken bläddringssida som helst, och en stängd
   * spelare landar på Sport. Multivyn stannar på sidan; övriga vyer öppnas i
   * Live TV.
   */
  sportOnly?: boolean
}

/**
 * Skalets bottenmarginal mot Androids systemfält på BREDA ytor (surfplatta,
 * DeX, fönster). Telefonen tar den själv i flikraden och innehållets luft.
 * Utan den gick skalet ända ner under aktivitetsfältet på en Galaxy Tab i
 * DeX: guidens remsa med "Watch now" låg halvt under (Discord 2026-12-04).
 * På Android TV och datorn är båda värdena 0 — ingenting flyttas.
 */
export function shellBottomInset(phone: boolean): string | undefined {
  return phone ? undefined : 'max(env(safe-area-inset-bottom, 0px), var(--android-inset-bottom, 0px))'
}

export function LiveTvTvShell({ params, onNavigate, sportOnly = false }: LiveTvTvShellProps) {
  const { tt, locale } = useTvText()
  const model = useLiveTvModel()
  const settings = useTvSettings()
  // Inspelningslistan hålls varm medan Live TV är öppet: hold-OK-menyn läser den synkront.
  const { list: recordingList } = useRecordings(false)
  // Plus (supporter.ts): sportläget och inspelning. Okänd status/äldre värd = öppet.
  const sportLocked = useFeatureLocked('sportsMode')
  const recordingsLocked = useFeatureLocked('liveTvRecording')
  const musicPresent = usePluginPresent(MUSIC_PLUGIN_ID)
  // Hål i skalets bakgrund åt nativa videoytor (multivy, förhandsvisningar).
  // Tom lista = ingen nativ yta lever, och skalet målas precis som förut.
  const cutouts = useSurfaceCutouts()
  const hasCutouts = cutouts.length > 0
  // Minispelarens hål går genom innehållet också (`clipContent`): kort och
  // affischer under rutan hade annars täckt videon bakom webbvyn.
  const contentCutouts = useMemo(() => cutouts.filter((cutout) => cutout.clipContent), [cutouts])
  // Startvyn (inställningen "Startvy"). "Dölj VOD helt" läses vid varje
  // rendering — den kan ändras på inställningssidan medan skalet lever.
  const vodHidden = vodHiddenForActivePlaylist()
  const startView = resolveStartView(settings.startView, vodHidden)
  const rootView: TvView = startRootView(settings.startView, vodHidden)
  const view = sportOnly ? sportOnlyViewFromParams(params) : viewFromParams(params, rootView)
  // v2-tonen bakom Live TV:s egna vyer (Jerry 2026-10-30: "samma bakgrund som de nya"); sport, kanalsidan och spelaren förblir svarta.
  // En egen bakgrundsfärg (Utseende) går före Skiffer/Grafit/Natt. Färgerna läggs
  // också som CSS-variabler på roten (`--lt-bg/--lt-card/--lt-rail`) så att
  // kort och ikonrad i alla vyer följer utan att färgen skickas runt.
  const shellBg = V2_BG_VIEWS.has(view) ? liveColors(settings).bg : TV.bg
  const viewParams = useMemo(() => params ?? {}, [params])
  const viewParamsRef = useRef(viewParams)
  viewParamsRef.current = viewParams

  /**
   * Minirutan som spelade vidare utanför Live TV (player-host.tsx): skalet tar
   * över den här, i miniläge — eller i helskärm om man tryckte på rutan.
   * Bara telefoner lämnar en ruta efter sig, så `adopted` betyder telefon
   * även innan `usePhoneSurface` hunnit mäta.
   */
  const [adopted] = useState(peekDetachedPlayer)
  const [Player, setPlayer] = useState<PlayerComponent | null>(() => (adopted ? (adopted.Player as unknown as PlayerComponent) : null))
  const [active, setActive] = useState<PlayRequest | null>(() => (adopted ? (adopted.request as PlayRequest) : null))
  /**
   * MINISPELAREN (telefon, Jerry 2026-12-09). Bakåt ur en kanal krymper
   * spelaren till en ruta ovanför flikraden i stället för att stänga den; man
   * bläddrar vidare medan kanalen spelar. Läget hör till EN uppspelning:
   * `miniFor` pekar på begäran som krympts, så en ny kanal (ny begäran) alltid
   * öppnar i helskärm utan att någon behöver nollställa något.
   */
  const [miniFor, setMiniFor] = useState<PlayRequest | null>(() => (adopted && !adopted.expand ? (adopted.request as PlayRequest) : null))
  const mini = active !== null && miniFor === active
  const miniRef = useRef(mini)
  miniRef.current = mini
  /** Sätts när `leavePlayerForMultiview` finns (den bygger på `go`). */
  const leaveForMultiRef = useRef<() => void>(() => {})
  // Appens spelare laddas först när en VOD-titel faktiskt spelas — den drar in
  // hela uppspelningskedjan och ska inte kosta något för den som bara zappar.
  const [stream, setStream] = useState<StreamPlayRequest | null>(null)
  const [StreamPlayer, setStreamPlayer] = useState<ComponentType<Record<string, unknown>> | null>(null)
  const [pending, setPending] = useState<PendingGate | null>(null)
  const [menu, setMenu] = useState<TvGlassMenuTarget | null>(null)
  // Guidens tid för EN kanal (epg-shift.ts): hållmenyn öppnar väljaren.
  const [epgShiftFor, setEpgShiftFor] = useState<{ key: string; name: string; element: HTMLElement } | null>(null)
  // Guide för kanalen (epg-link.ts): `query` är en sökning i stället för kanalens eget namn.
  const [epgLinkTarget, setEpgLinkTarget] = useState<{ key: string; name: string; element: HTMLElement; query?: string } | null>(null)
  const [zapDigits, setZapDigits] = useState('')
  const [toastText, setToastText] = useState<string | null>(null)
  const layersRef = useRef<Array<() => void>>([])
  const zapThroughRef = useRef(new Set<() => void>())
  const mainRef = useRef<HTMLElement | null>(null)
  const contentClipPath = useLocalHoleClip(mainRef, contentCutouts)
  const contentClip = contentCutouts.length > 0 ? contentClipPath : null
  const rootRef = useRef<HTMLDivElement | null>(null)
  const TvGlassMenu = getTvGlassMenu()
  /**
   * TV-läget lever kvar HÄR och bara här, för de tre affordanser som inte
   * ska finnas på en TV: skärmtangentbord mot riktigt textfält (P4/P7),
   * "…"-knappen vid hovring (P3) och Bakåt-posten i ikonraden (P3).
   * Vyerna, vad de heter och hur de navigeras är identiska på alla ytor.
   */
  const isTv = useTvMode()
  /**
   * Smal yta = värdens MÄTNING av scenlådan, aldrig ett eget fönstertal:
   * designbredden går aldrig under 1280 (se useNarrowSurface). I TV-läge
   * finns ingen låda, så flaggan är falsk där av sig själv — `isTv`-gardet
   * är ändå med så en kvarglömd låda aldrig kan krympa TV-raden.
   */
  const narrow = useNarrowSurface(rootRef) && !isTv
  /**
   * Telefon = värdens mätning av lådan, aldrig ett eget breddtal — precis som
   * `narrow` ovan. En telefon är ALLTID också smal (spec), men det omvända
   * gäller inte: ett smalt SKRIVBORDSFÖNSTER är `narrow` utan att vara
   * `phone`, och ska fortsatt få fas 1:s komprimerade rad, inte flik-raden.
   *
   * Det här är skalets ENDA anrop av `usePhoneSurface`: vyerna och deras
   * underkomponenter får `phone` som prop härifrån (`TvViewProps`), så att
   * hela trädet svarar på samma mätning.
   */
  const phone = usePhoneSurface(rootRef) && !isTv
  const hostAvailable = usePlayerHostAvailable()
  /**
   * TV-rester bort på skrivbordet (spec "Beslut", TV-rester): den städade
   * guiden ritas i skrivbordsappen (Tauri), inte i TV-läget och inte på
   * telefonen — TV behåller glöd, håll-OK och glasmenyn (fjärren behöver
   * dem). Attributet är bara en CSS-krok (`TvFocusStyle`); routinggrinden
   * för själva guiden är `useNewGuideSurface` i `guide-surface.ts`.
   */
  const desktopSurface = isDesktopTauri() && !isTv && !phone
  // Etiketter under ikonerna kan stängas av i pluginets inställningar — då
  // gäller den gamla smala raden. Smalläget har aldrig etiketter.
  const railLabels = settings.railLabels && !narrow

  /**
   * More-arket (telefon): flik-raden har fyra vyer; multivy och inställningar
   * ligger i ett bottenark bakom "Mer". Arket registrerar sig självt som
   * lager i Bakåt-kedjan via `pushLayer` (se `MobileSheet`).
   */
  const [moreOpen, setMoreOpen] = useState(false)

  /**
   * Fokus på vyns startstation vid varje vybyte.
   *
   * Värdens fokusmotor flyttar fokus till [data-init] när en SIDA monteras,
   * men ikonraden byter bara pluginets egen vy — värdsidan monteras aldrig om.
   * Utan det här blev fokus kvar på ikonradens knapp: uppmätt i tv-sim gav
   * "Kanalguide" från raden en guide där ingen rad var vald, så toppbandet
   * stod kvar på "Ingen programinformation" tills användaren pilade in i
   * listan själv.
   *
   * Två rAF: raden renderas först efter att vyn monterat, och [data-init]
   * finns inte i första passet. Står fokus redan inne i vyn (värden hann
   * före, eller vyn flyttade fokus själv) rör vi ingenting.
   */
  useEffect(() => {
    if (active) return
    let frame = 0
    const focusInit = () => {
      const main = mainRef.current
      if (!main) return
      if (document.activeElement && main.contains(document.activeElement)) return
      main.querySelector<HTMLElement>('[data-init]')?.focus({ preventScroll: true })
    }
    frame = window.requestAnimationFrame(() => { frame = window.requestAnimationFrame(focusInit) })
    return () => window.cancelAnimationFrame(frame)
  // `hubLayout`: byts Kanalers layout medan vyn visas monteras en ny vy — samma startfokus.
  }, [view, active, settings.hubLayout])

  useEffect(() => {
    if (!active || Player) return
    let cancelled = false
    // Castet: LiveTvPlayer accepterar ännu inte `tv` (Task 16), men PlayerComponent
    // deklarerar den som valfri — samma FunctionComponent/ReactNode-mismatch som
    // redan finns i live-tv-shell.tsx:s motsvarande laddning.
    void import('../live-tv-player').then((mod) => { if (!cancelled) setPlayer(() => mod.LiveTvPlayer as PlayerComponent) }).catch(() => { if (!cancelled) setActive(null) })
    return () => { cancelled = true }
  }, [active, Player])

  useEffect(() => {
    if (!stream || StreamPlayer) return
    let cancelled = false
    void import('@/lib/plugin-sdk')
      .then((mod) => {
        const component = (mod as unknown as { VideoPlayerModal?: ComponentType<Record<string, unknown>> }).VideoPlayerModal
        if (cancelled) return
        // En äldre app utan exporten ska inte lämna en död skärm: släpp
        // begäran så vyn står kvar som den var.
        if (component) setStreamPlayer(() => component)
        else setStream(null)
      })
      .catch(() => { if (!cancelled) setStream(null) })
    return () => { cancelled = true }
  }, [stream, StreamPlayer])

  const playStream = useCallback((request: StreamPlayRequest) => {
    // Appens spelare tar hela skärmen: minispelaren får inte spela under den.
    if (miniRef.current) setActive(null)
    setStream(request)
  }, [])

  /**
   * Ska telefonens flik-rad ha en Bibliotek-flik?
   *
   * Bara när spellistan faktiskt har film eller serier, och bara när läget inte
   * är `off`. En tom flik kostar bredd för den som bara har kanaler, och `off`
   * betyder uttryckligen att VOD inte ska synas i Live TV.
   */
  const vodCats = useVodCategories(phone ? model.activeSource : null)
  const showLibraryTab = phone && vodCats.total > 0 && getVodMode(model.activePlaylistId) !== 'off'

  const go = useCallback((next: TvView, extra: Record<string, string> = {}) => {
    const target: Record<string, string> = { view: next, ...extra }
    // Samma sida med samma params är värdens "stäng"-växling (browseToggleAction):
    // omklick på den aktiva räls-/flikposten får aldrig lämna Live TV.
    const current: Record<string, string> = { ...viewParamsRef.current, view }
    const tk = Object.keys(target)
    if (tk.length === Object.keys(current).length && tk.every((k) => current[k] === target[k])) return
    // Sportsidan behåller sina egna vyer; resten är Live TV:s.
    const pageId = sportOnly && SPORT_ONLY_VIEWS.includes(next) ? LIVE_TV_SPORT_PAGE_ID : LIVE_TV_BROWSE_PAGE_ID
    // Multivyn behöver den enda nativa ytan: minispelaren lämnar plats med
    // samma två-rutorsväntan som spelaren (`leavePlayerForMultiview`).
    if (next === 'multi' && miniRef.current) { leaveForMultiRef.current(); return }
    onNavigate({ pageId, params: target })
  }, [onNavigate, view, sportOnly])

  /*
    LIVE TV ÖPPNAR I HEM (Jerry 2026-10-10). Menyvalet öppnar sidan utan
    params; finns ett VOD-index går vi vidare till appens hem med rälsen som
    ram. Saknas det visas Kanaler (och P5 startar indexeringen). Spärren
    hindrar att värdens reserv och vi studsar mellan varandra.
  */
  // Bara när värden öppnar sidan helt utan params (undefined). Medan kollen pågår ritas ingen vy: hubben hade annars startat sina
  // kanal-/EPG-laddningar bara för att kastas vid omdirigeringen.
  // "Dölj VOD helt" (VOD-läget 'off'): aldrig Hem och ingen autoindexering — Kanaler direkt.
  // Sportsidan öppnas också utan params, men den är aldrig Live TV:s hem.
  // Startvyn avgör: bara Hem omdirigerar, en annan startvy ritas direkt.
  // Multiview i helskärm: ikonraden göms (tv-multiview.tsx).
  const mvFull = useMultiviewImmersive()
  const [redirectCheck, setRedirectCheck] = useState(() => !sportOnly && params === undefined && startView === 'home' && shouldRedirectToVodHome(params, Date.now()))
  useEffect(() => {
    if (!redirectCheck) return
    let cancelled = false
    void hasVodIndex().then((ok) => {
      if (cancelled) return
      if (!ok) { setRedirectCheck(false); void maybeAutoScanVod(); return }
      markVodHomeRedirect(Date.now())
      onNavigate(vodHomeTarget())
    })
    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const toast = useCallback((text: string, ms = 1800) => {
    setToastText(text)
    window.setTimeout(() => setToastText((current) => (current === text ? null : current)), ms)
  }, [])

  /**
   * Hem = VOD-startsidan i kärnan när indexet finns, annars ett besked som
   * säger vad Hem väntar på — och kanalerna kvar. Ett misslyckat eller aldrig
   * startat bibliotek får ett nytt försök direkt (användaren bad om det).
   */
  const goVodHome = useCallback(() => {
    if (vodHiddenForActivePlaylist()) { toast(tt('vodHomeHidden')); return }
    void hasVodIndex().then(async (ok) => {
      if (ok) { onNavigate(vodHomeTarget()); return }
      const { state } = await vodHomeStatus()
      if (state === 'ready') { onNavigate(vodHomeTarget()); return }
      // Pågår något visas sidan med förloppet (den startar också om ett misslyckat försök).
      if (VOD_HOME_PREPARING.has(state)) { go('preparing'); return }
      // Beskeden säger vad användaren kan göra: de får stå kvar längre än ett kvitto.
      toast(tt(VOD_HOME_TEXT[state as keyof typeof VOD_HOME_TEXT]), 4000)
    })
  }, [onNavigate, toast, tt, go])

  // Ett kategorival startar indexeringen direkt, och medan skalet är öppet prövas
  // biblioteket igen var femte minut (katalogen kan ha hämtats klart, eller ett
  // misslyckat försök ha väntat färdigt). Kostar två lokala anrop.
  useEffect(() => {
    if (sportOnly) return
    const off = onVodCategoryChoiceChanged(() => { void maybeAutoScanVod({ force: true }) })
    const timer = window.setInterval(() => { void maybeAutoScanVod() }, 5 * 60_000)
    // Genomgången blev färdig: på förberedelsesidan går vi vidare till film och
    // serier, annars ett besked om att Hem nu går att öppna (annars märks det aldrig).
    const onReady = () => { if (view === 'preparing') onNavigate(vodHomeTarget()); else toast(tt('vodHomeReady'), 6000) }
    window.addEventListener(VOD_READY_EVENT, onReady)
    return () => { off(); window.clearInterval(timer); window.removeEventListener(VOD_READY_EVENT, onReady) }
  }, [sportOnly, toast, tt, view, onNavigate])

  /**
   * Färskaste modellen i en ref.
   *
   * `useLiveTvModel()` returnerar ett NYTT objekt varje rendering, och
   * `model.locked` är dessutom en ny `Set` per anrop (channel-locks.ts). Låg
   * de i beroendelistorna bytte `play`, `channelMenu` och därmed hela `nav`
   * identitet vid varje minuttick — och varje lager som har `nav` i sin
   * effekt (kanalväljaren, hubbens spellistmeny) körde om sin öppningseffekt,
   * läste om "vem öppnade mig" från det fokus som råkade gälla just då och
   * flyttade fokus tillbaka till [data-init]. Ref:en håller nav stabil.
   */
  const modelRef = useRef(model)
  useEffect(() => { modelRef.current = model })

  /**
   * Väntande vybyte till multivyn (se `leavePlayerForMultiview`). Ligger före
   * `play` så att en ny uppspelning kan avbryta det.
   */
  const pendingMultiRef = useRef<number[]>([])
  const cancelPendingMulti = useCallback(() => {
    for (const id of pendingMultiRef.current) window.cancelAnimationFrame(id)
    pendingMultiRef.current = []
  }, [])
  useEffect(() => cancelPendingMulti, [cancelPendingMulti])

  /**
   * Starta uppspelningen. "Öppna alltid i annan spelare" (2026-12-13) skickar
   * strömmen till VLC m.fl. i stället; går det inte öppnas Lumovis spelare,
   * så kanalen aldrig bara uteblir. Anropas först efter PIN-grinden.
   */
  const startPlayback = useCallback((request: PlayRequest) => {
    const externalPlayer = externalPlayerFn()
    if (getTvSettings().alwaysExternal && externalPlayer) {
      externalPlayer(request.url ?? request.channel.url).then(
        () => { if (!request.url) recordChannelWatch(request.channel) },
        () => { toast(tt('externalPlayerFailed')); void releaseAllSurfaces().finally(() => setActive(request)) },
      )
      return
    }
    void releaseAllSurfaces().finally(() => setActive(request))
  }, [toast, tt])

  const play = useCallback((request: PlayRequest) => {
    cancelPendingMulti()
    const locked = isPlayLocked(request.channel, modelRef.current.locked)
    if (locked && !isUnlockedThisSession() && pinSupportAvailable() && activeProfileHasPin()) {
      setPending({ kind: 'play', request })
      return
    }
    startPlayback(request)
  }, [cancelPendingMulti, startPlayback])

  /*
    SPORTENS HEMRADER: ett kort öppnar Sport-sidan med matchens bästa kanal
    och `autoplay=1`. Kanalen startar här, EN gång, och sedan ersätts sidans
    params med bara vyn — står autoplay kvar startar spelaren om vid nästa
    montering (Bakåt in på sidan, omladdning). Stängd spelare landar på Sport
    som vanligt. Live TV:s egna hemrader (favorit- och senaste kanaler,
    home-rows/channel-home-rows.tsx) gör samma sak på Live TV-sidan. Uppspelningen
    går genom `play`, alltså PIN-grinden för låsta kanaler.
  */
  const autoplayedRef = useRef<string | null>(null)
  useEffect(() => {
    if (params?.autoplay !== '1') return
    const key = JSON.stringify(params)
    if (autoplayedRef.current === key) return
    autoplayedRef.current = key
    const channel = channelFromParams(params, modelRef.current.byUrl)
    if (channel) play({ channel })
    onNavigate({ pageId: sportOnly ? LIVE_TV_SPORT_PAGE_ID : LIVE_TV_BROWSE_PAGE_ID, params: { view } })
  }, [sportOnly, params, play, onNavigate, view])

  const openChannel = useCallback((channel: M3uChannel, programmeStart?: number) => {
    go('channel', { ...encodeChannelParams(channel), ...(programmeStart ? { programme: String(programmeStart) } : {}) })
  }, [go])

  const addToMultiview = useCallback((channel: M3uChannel) => {
    setMultiviewState(addToFirstFree(getMultiviewState(), channelKey(channel)))
    toast(tt('addedToMultiview'))
  }, [toast, tt])

  /**
   * Lås/upplås från glasmenyn kräver PIN i BÅDA riktningarna — grinden är den
   * enda kontrollen som finns, och utan den räckte "håll OK → Lås upp" för att
   * gå förbi föräldrakontrollen helt. Saknas PIN-stöd (äldre app) eller har
   * profilen ingen PIN finns inget att verifiera mot, och låset växlas direkt
   * precis som i `tv-settings.tsx`.
   */
  const requestLockToggle = useCallback((channel: M3uChannel) => {
    if (!pinSupportAvailable() || !activeProfileHasPin()) { toggleChannelLock(channel); return }
    setPending({ kind: 'lock', channel })
  }, [])

  const channelMenu = useCallback((channel: M3uChannel, element: HTMLElement, extra: TvGlassMenuAction[] = []) => {
    const model = modelRef.current
    const key = channelKey(channel)
    const pinned = model.pinnedSet.has(key)
    // Hållmenyns Lås/Lås upp gäller kanalens eget lås, inte gruppens.
    const locked = model.lockedChannels.has(key)
    setMenu({
      title: channel.name,
      element,
      actions: [
        { key: 'play', label: tt('watchNow'), run: () => play({ channel }) },
        { key: 'pin', label: pinned ? tt('menuRemoveFavourite') : tt('menuAddFavourite'), run: () => model.togglePin(channel) },
        { key: 'info', label: tt('menuChannelDetails'), run: () => openChannel(channel) },
        { key: 'multi', label: tt('menuAddMultiview'), run: () => addToMultiview(channel) },
        // Extern spelare (2026-12-13): inte för en spärrad kanal — VLC frågar
        // inte efter PIN. Saknas i SDK:n i äldre byggen.
        ...(externalPlayerFn() && !isPlaybackGated(channel, model.locked)
          ? [{ key: 'external', label: tt('menuOpenExternal'), run: () => { externalPlayerFn()?.(channel.url).catch(() => toast(tt('externalPlayerFailed'))) } }]
          : []),
        ...extra,
        // Dölj och byt namn (channel-overrides.ts). Visa igen och återställ
        // namnet under Inställningar → Innehåll.
        ...(keyboardRef.current.available
          ? [
              { key: 'rename', label: tt('menuRenameChannel'), run: () => keyboardRef.current.ask(tt('renameChannelTitle'), channel.name, (value) => setChannelName(key, value.trim() === sourceName(channel) ? null : value)) },
              // Eget kanalnummer (2026-12-13): visas i stället för listans och
              // zappas till med sifferknapparna. Tomt fält tar bort det.
              { key: 'number', label: tt('menuChannelNumber'), run: () => keyboardRef.current.ask(tt('channelNumberTitle'), String(model.ownChannelNumber(channel) ?? ''), (value) => {
                const trimmed = value.trim()
                if (!trimmed) { setChannelNumber(key, null); return }
                const n = /^\d+$/.test(trimmed) ? Number(trimmed) : NaN
                if (!Number.isInteger(n) || n < 1 || n > CHANNEL_NUMBER_MAX) { toast(tt('channelNumberInvalid')); return }
                setChannelNumber(key, n)
              }, 'number') },
            ]
          : []),
        { key: 'epg-shift', label: tt('menuChannelEpgShift'), run: () => setEpgShiftFor({ key, name: channel.name, element }) },
        { key: 'epg-link', label: tt('menuChannelGuide'), run: () => setEpgLinkTarget({ key, name: channel.name, element }) },
        { key: 'hide', label: tt('menuHideChannel'), run: () => { setChannelHidden(key, true); toast(tt('channelHiddenToast', { name: channel.name })) } },
        ...(pinSupportAvailable() && activeProfileHasPin()
          ? [{ key: 'lock', label: locked ? tt('menuUnlock') : tt('menuLock'), run: () => requestLockToggle(channel) }]
          : []),
      ],
    })
  }, [tt, play, openChannel, addToMultiview, requestLockToggle, toast])

  const pushLayer = useCallback((close: () => void, opts?: { allowZap?: boolean }) => {
    layersRef.current.push(close)
    if (opts?.allowZap) zapThroughRef.current.add(close)
    return () => {
      layersRef.current = layersRef.current.filter((c) => c !== close)
      zapThroughRef.current.delete(close)
    }
  }, [])

  // Byt namn på en kanal (hållmenyn): TV:ns skärmtangentbord, annars en liten dialog.
  const keyboard = useTextPrompt({ pushLayer })
  const keyboardRef = useRef(keyboard)
  keyboardRef.current = keyboard

  /** Det som spelades när kanalinfo öppnades ur spelaren, och vyn man stod i. */
  const resumeAfterDetails = useRef<{ request: PlayRequest; view: TvView; params: Record<string, string> } | null>(null)
  // Lämnar man kanalens sida på annat sätt (rälsen, Watch now) finns inget att gå tillbaka till.
  useEffect(() => { if (view !== 'channel') resumeAfterDetails.current = null }, [view])
  const back = useCallback(() => {
    // Glasmenyn ligger ÖVERST. Tangentvägen når aldrig hit medan den är öppen
    // (lyssnaren nedan står tillbaka — värdens meny äger sin egen Back), men
    // pekarvägen gör det: Bakåt-posten i raden anropar `back()` direkt, och
    // utan den här nivån stängde ett klick vyn BAKOM en öppen meny och lämnade
    // menyn hängande över en ny sida.
    if (menu) { setMenu(null); return }
    // PIN-grinden ligger över spelaren (den öppnas utan att röra `active`).
    if (pending) { setPending(null); return }
    // Spelaren äger Bakåt före lagren. Vyernas lager (guidens lägesstack,
    // listornas nivå 2) står KVAR registrerade medan spelaren är öppen —
    // av- och återregistrering runt uppspelningen kastade om deras ordning
    // (barnets effekt kör före förälderns), så Bakåt efter spelningen hoppade
    // fel nivå. Här stängs spelaren först; lagren rörs inte.
    // Bakåt STÄNGER kanalen, också på telefonen — bara PiP-knappen krymper
    // den till minirutan (Jerry 2026-12-09). I miniläget går Bakåt vidare
    // till vyerna medan kanalen spelar.
    if (active && !mini) {
      setActive(null)
      return
    }
    const top = layersRef.current[layersRef.current.length - 1]
    if (top) { top(); return }
    // Sportsidans rot är Sport: multivyn backar dit, och Sport självt lämnar
    // sidan via värdens Bakåt — aldrig till Live TV:s hubb.
    if (sportOnly) {
      if (view !== 'sport') { go('sport'); return }
      requestBrowseBack()
      return
    }
    if (view === 'channel') {
      // Öppnad ur spelaren (Mer → Kanalinfo): tillbaka till vyn man stod i och till kanalen
      // man tittade på — inte till guiden (Jerry på Mi Boxen 2026-12-27).
      const resume = resumeAfterDetails.current
      resumeAfterDetails.current = null
      if (resume) {
        const { view: _view, ...rest } = resume.params
        void _view
        go(resume.view, rest)
        play(resume.request)
        return
      }
      go('guide')
      return
    }
    // Roten är startvyn (Kanaler för Hem): Bakåt landar där, och därifrån
    // lämnas Live TV — samma regel som sportsidan har med Sport som rot.
    if (view !== rootView) { go(rootView); return }
    requestBrowseBack()
  }, [menu, pending, active, mini, phone, view, go, sportOnly, rootView, play])

  // Back i capture-fas. Värdens glasmeny sköter sin egen Back, därför avstår
  // skalet medan den är öppen. På telefon är kanalmenyn i stället skalets EGET
  // bottenark (`MobileSheet`, utan egen lyssnare) — då tar skalet Back och
  // `back()` stänger arket som sin första nivå.
  //
  // Spelaren äger Back helt medan den är öppen (Fix round 1, Task 16-review):
  // med `active !== null` renderas `<Player>`, som har sin egen capture-fas-
  // lyssnare (och, i TV-läge, TV-kromets — se tv-player-chrome.tsx). Tre
  // capture-lyssnare på SAMMA `window`-mål kan inte lita på registrerings-
  // ordning (spelarens lyssnare läggs om varje gång dess beroenden ändras),
  // så skalet stannar helt utanför i stället för att kapplöpa om trycket.
  // `back()` självt rörs inte — det kan fortfarande kallas programmatiskt
  // (t.ex. från en vy) och har redan en `if (active) { setActive(null); … }`
  // -gren för den vägen.
  //
  // MEN: spelaren äger Back först när den FAKTISKT är monterad. `active` sätts
  // direkt, medan `<Player>` laddas med en dynamisk import — under de
  // millisekunderna (långsam disk, kall runtime) fanns ingen Back-lyssnare
  // alls, och trycket föll igenom till värdsidan bakom. Därför `active &&
  // Player`: medan importen pågår tar skalet Back och stänger `active`.
  //
  // UNDANTAG: PIN-grinden. Kanalbyte till en LÅST kanal öppnar grinden UTAN
  // att röra `active` (spelaren blir kvar bakom den, se `play` ovan) — då
  // måste skalet ta Back SJÄLVT trots att spelaren är monterad, annars finns
  // ingen väg att avbryta grinden (kromet står tillbaka helt när
  // `tv.gateOpen`, se tv-player-chrome.tsx, och `PinGate` hanterar bara
  // Escape på sitt eget fält — inte Backspace). Kollas FÖRE `active &&
  // Player`-grenen, och före INPUT/TEXTAREA-undantaget: PIN-fältet ÄR ett
  // input, men Back ska ändå avbryta grinden oavsett fokus.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!BACK_KEYS.has(event.key)) return
      if (menu && !phone) return
      if (pending) {
        event.preventDefault()
        event.stopPropagation()
        back()
        return
      }
      if (active && Player && !mini) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      // Värdens egna paneler (TV-tangentbordet) stänger sig själva.
      if (target?.closest?.('[data-live-tv-host-ui]')) return
      // Likaså värdens lager UTANFÖR skalet: appens sidomeny över sportsidan
      // stängde annars både menyn och sidan på ett tryck (Jerry 2026-10-11).
      if (target?.closest?.('[data-panel-root]') && !rootRef.current?.contains(target)) return
      event.preventDefault()
      event.stopPropagation()
      back()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [back, menu, phone, active, mini, Player, pending])

  // HELSKÄRM PÅ TV (Jerry 2026-10-31). Värdens sidlåda (`[data-tv-browse-page]`)
  // står 36 px under skärmens överkant och slutar 16 px ovanför nederkanten
  // (sektionens -mt-6/space-y-marginaler och kolumnens pb), så Live TV fick
  // ett svart band upptill och nertill och rälsen nådde inte kanterna. Lådan
  // är en rullbehållare, så negativa marginaler i skalet hade klippts. Medan
  // skalet visas på TV märks lådan i stället, och regeln i renderingen lägger
  // den över hela scenen. Märket tas bort när skalet lämnas; skrivbord och
  // telefon rörs inte.
  const bleed = isTv && !phone
  useLayoutEffect(() => {
    if (!bleed) return
    const page = rootRef.current?.closest<HTMLElement>('[data-tv-browse-page]')
    if (!page) return
    page.setAttribute('data-lt-bleed', '1')
    return () => page.removeAttribute('data-lt-bleed')
  }, [bleed])

  // ANDROID-FJÄRRENS BAKÅT (Mi Box S, Jerry 2026-10-31: "Bakåt — till toppen"
  // gjorde ingenting). Tangenten når aldrig webbvyn: aktiviteten frågar
  // värdens brygga (lib/android-back-button.ts), som bara skickar Escape när
  // den ser en "öppen yta" (spelare, detaljsida, panel, dialog). Live TV är
  // ingen sådan, så bryggan bad om menyn (`lumio-tv-open-menu`) — och i Live TV
  // finns ingen värdmeny som svarar. Medan skalet syns tar det därför emot
  // den begäran som Bakåt: samma Escape som bryggan skickar för öppna ytor,
  // på det fokuserade elementet, så hela den vanliga kedjan (lager, spelare,
  // PIN-grind, vyer, till sist ut ur Live TV) gäller oförändrad. Capture på
  // window går före värdens egen lyssnare, som stoppas — annars hade värdens
  // meny öppnats ovanpå samtidigt.
  useEffect(() => {
    if (phone) return
    const onOpenMenu = (event: Event) => {
      const root = rootRef.current
      if (!root || !root.isConnected || root.getClientRects().length === 0) return
      event.stopImmediatePropagation()
      const active = document.activeElement
      const target = active instanceof HTMLElement && active !== document.body ? active : document.body
      for (const type of ['keydown', 'keyup'] as const) {
        target.dispatchEvent(new KeyboardEvent(type, { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }))
      }
    }
    window.addEventListener(HOST_OPEN_MENU_EVENT, onOpenMenu, true)
    return () => window.removeEventListener(HOST_OPEN_MENU_EVENT, onOpenMenu, true)
  }, [phone])

  // Nummertangenter: favoriter 1–N först, sedan listnummer.
  const favourites = model.favouriteChannels
  const channels = model.channels
  // Senaste versionen av allt onCommit behöver, i en ref: bufferten skapas EN
  // gång (nedan) så en pågående zapp-timer aldrig kapas av ett orelaterat
  // omrender. `favourites`/`channels` byter identitet vid varje minuttick och
  // hade annars gjort om bufferten — och nollställt dess timer — innan
  // 1500 ms hunnit gå.
  const zapDepsRef = useRef({ favourites, channels, play, toast, tt })
  useEffect(() => { zapDepsRef.current = { favourites, channels, play, toast, tt } })
  const zapRef = useRef<ReturnType<typeof createZapBuffer> | null>(null)
  useEffect(() => {
    const buffer = createZapBuffer({
      timeoutMs: ZAP_TIMEOUT_MS,
      onChange: setZapDigits,
      onCommit: (digits) => {
        const { favourites, channels, play, toast, tt } = zapDepsRef.current
        const model = modelRef.current
        // Numret slås upp — listan kan visas sorterad (channel-sort.ts).
        const hit = resolveZap(digits, favourites, channels, { numberOf: model.channelNumber, ownNumberOf: model.ownChannelNumber })
        if (hit) play({ channel: hit })
        else toast(tt('zapMiss', { n: digits }))
      },
    })
    zapRef.current = buffer
    return () => { buffer.dispose(); zapRef.current = null }
  }, [])
  useEffect(() => {
    // Telefonen har inga sifferknappar för zapp (systemtangentbordet skriver i fält).
    if (!settings.numericZap || phone) return
    const onKey = (event: KeyboardEvent) => {
      if (menu || layersRef.current.some((close) => !zapThroughRef.current.has(close))) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA')) return
      // Värdens egna redigerbara ytor (spec §5). Sätts oavsett läge: en TV har
      // inga contenteditable-fält, så undantaget är inert där.
      if (target?.closest?.('[contenteditable]:not([contenteditable="false"])')) return
      if (target?.closest?.('[data-live-tv-keyboard]')) return
      if (/^[0-9]$/.test(event.key)) {
        event.preventDefault()
        event.stopPropagation()
        zapRef.current?.push(event.key)
      } else if (event.key === 'Enter' && zapDigits) {
        event.preventDefault()
        event.stopPropagation()
        zapRef.current?.commit()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [settings.numericZap, menu, zapDigits, phone])

  // Starta på senaste kanalen: bara när hubben öppnas utan parametrar.
  const startedRef = useRef(false)
  useEffect(() => {
    if (startedRef.current || !settings.startOnLastChannel || view !== 'hub' || params?.url) return
    const last = model.history[0]
    const channel = last ? model.byUrl.get(last.url) : null
    if (!channel) return
    startedRef.current = true
    play({ channel })
  }, [settings.startOnLastChannel, view, params, model.history, model.byUrl, play])

  const nav: TvNav = useMemo(() => ({
    view, params: viewParams, go, back, play, playStream, openChannel, openMenu: setMenu, channelMenu, addToMultiview, pushLayer, toast, playerOpen: active !== null,
  }), [view, viewParams, go, back, play, openChannel, channelMenu, addToMultiview, pushLayer, toast, active])

  /**
   * Kantsvepet tar ETT steg i Bakåt-kedjan — det hoppar inte till hubben som
   * skrivbordssidorna gjorde (spec §4.1). `back` är samma funktion som
   * tangenten och ikonradens Bakåt-post kör, så gesten kan aldrig komma ur fas
   * med dem. Hooken no-oppar själv i TV-läge.
   *
   * `enabled`: glasmenyn och PIN-grinden täcker skärmen men ligger kvar i
   * sidans DOM — utan flaggan hade ett drag bakom dem navigerat undan sidan
   * under dem. Glasmenyn äger dessutom sin egen Back. Telefonens kanalark
   * är däremot skalets eget lager: där tar svepet ett steg och stänger arket.
   */
  useSwipeBack(back, (!menu || phone) && pending === null)

  // Matcher-lådans "Öppna i Multiview": rutorna fylls med de valda kanalerna
  // och spelaren stängs. Telefonen får bara källväljaren (spelararket), men
  // samma fördröjda hämtning — aldrig något anrop under uppspelningsstarten.
  //
  // MULTIVYN INIFRÅN SPELAREN: först stängs spelaren, sedan — två bildrutor
  // senare — byts vyn. I samma rendering monterades multivyns nativa ytor
  // medan spelaren revs (mpv-playing släpps, hela #root går från dold till
  // synlig, mpv_close på väg) och rutorna mättes mitt i den omläggningen:
  // ljud men ingen bild i alla rutor, medan exakt samma vy monterad utan en
  // spelare som rivs samtidigt (lämna multivyn, gå in igen) visade bilden
  // (Jerry 2026-10-11). Väntan gör vägen identisk med den som fungerar.
  const leavePlayerForMultiview = useCallback(() => {
    cancelPendingMulti()
    setActive(null)
    const first = window.requestAnimationFrame(() => {
      const second = window.requestAnimationFrame(() => {
        pendingMultiRef.current = []
        go('multi')
      })
      pendingMultiRef.current = [second]
    })
    pendingMultiRef.current = [first]
  }, [go, cancelPendingMulti])
  leaveForMultiRef.current = leavePlayerForMultiview
  const openSportMultiview = useCallback((keys: string[]) => {
    setMultiviewState(multiviewFor(keys))
    leavePlayerForMultiview()
  }, [leavePlayerForMultiview])
  // Sportkrommet i spelaren är sportläget (Plus): låst → ingen nyckel att slå upp, inget krom.
  const playerSportUnlocked = usePlayerSport({ playingKey: active !== null && !sportLocked ? channelKey(active.channel) : null, model, play, openMultiview: openSportMultiview })
  const playerSport = sportLocked ? undefined : playerSportUnlocked

  // FJÄRRENS KNAPPAR (remote-keys.ts). Skalets egna åtgärder; spelarens
  // (minigiude, meny, favorit, paus, kanal upp/ner) tar kromet via
  // `REMOTE_ACTION_EVENT`. Samma spärrar som sifferzappen: glasmeny, lager,
  // PIN-grind och textfält.
  const remoteRef = useRef<RemoteKeysState>({ bindings: [], playerOpen: false, blocked: () => true, run: () => {} })
  remoteRef.current = {
    bindings: settings.remoteKeys,
    playerOpen: active !== null,
    blocked: (target) => {
      if (menu || pending || layersRef.current.some((close) => !zapThroughRef.current.has(close))) return true
      const el = target instanceof HTMLElement ? target : null
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return true
      return !!el?.closest?.('[data-live-tv-keyboard], [data-live-tv-host-ui]')
    },
    run: (action) => {
      const leave = (to: TvView) => { setActive(null); go(to) }
      switch (action) {
        case 'lastChannel': {
          const playing = active ? channelKey(active.channel) : null
          const entry = model.history.find((h) => h.key !== playing)
          const channel = entry ? model.byKey.get(entry.key) ?? model.byUrl.get(entry.url) : undefined
          if (channel) play({ channel })
          return
        }
        case 'guide':
        case 'miniGuide': leave('guide'); return
        case 'search': leave('search'); return
        // En ny nyckel varje gång: sökvyn börjar lyssna även om den redan är öppen.
        case 'voiceSearch': setActive(null); go('search', { voice: String(Date.now()) }); return
        case 'favourites': leave('favs'); return
        case 'sport': leave('sport'); return
        case 'home': leave(rootView); return
        case 'multiview': if (active) leavePlayerForMultiview(); else go('multi'); return
        default: return
      }
    },
  }
  useRemoteKeys(isTv && !phone, remoteRef)

  const View = TV_VIEWS[view]
  // Inställningarna bakom PIN (tv-settings-store `pinForSettings`), en gång per session.
  const [settingsUnlocked, setSettingsUnlocked] = useState(isSettingsUnlockedThisSession)
  const settingsGated = view === 'settings' && settings.pinForSettings && !settingsUnlocked && pinSupportAvailable() && activeProfileHasPin()
  const activeChannel: M3uChannel | null = active
    ? active.url ? { ...active.channel, url: active.url, name: active.label ?? active.channel.name } : active.channel
    : null

  const tvPlayerProps: LiveTvPlayerTvProps | undefined = activeChannel
    ? buildTvPlayerProps({
        model,
        settings,
        channel: activeChannel,
        locale,
        phone,
        // Kanalbyte till en LÅST kanal lämnar `active` orörd och öppnar
        // grinden ovanpå spelaren (se `play` ovan) — kromet måste då stå
        // tillbaka helt (Enter/Back) så att PIN-grinden äger dem.
        gateOpen: pending !== null,
        // Kanalinfo ur spelaren: kom ihåg vad som spelades och var man stod, så att Bakåt
        // från kanalens sida tar en tillbaka till kanalen (se `back`).
        onOpenChannelDetails: () => { resumeAfterDetails.current = active ? { request: active, view, params: viewParamsRef.current } : null; setActive(null); openChannel(activeChannel) },
        onOpenMultiview: leavePlayerForMultiview,
        onOpenGuide: () => { setActive(null); go('guide') },
        onAddToMultiview: addToMultiview,
        // Kanalbyte inifrån spelaren (ChannelUp/Down, mini-guiden) går genom
        // `play` — inte `setActive` — så att en LÅST kanal möter PIN-grinden.
        // `play` lämnar `active` orörd tills grinden är klar, så spelaren
        // blinkar inte bort under bytet.
        // Kategorin följer med kanalbytet, så att listan inte släpper den.
        onSwitchChannel: (channel) => play({ channel, group: active?.group }),
        sport: playerSport,
        // Kategorin uppspelningen startades ur (Channels-fliken); annars,
        // ur guiden, guidens lagrade kategori.
        category: active?.group !== undefined ? active.group : view === 'guide' ? settings.guideCategory : null,
        replay: Boolean(active?.url),
      })
    : undefined

  const playerProps: PlayerProps | null = activeChannel && Player
    ? {
        channel: activeChannel,
        onClose: () => setActive(null),
        ...(phone || adopted ? { mini, onMinimize: () => setMiniFor(active), onExpand: () => setMiniFor(null) } : {}),
        listId: model.epgListId,
        epgUrls: model.epgUrls,
        onSwitchChannel: (channel: M3uChannel) => play({ channel }),
        tv: tvPlayerProps,
      }
    : null

  // Spelaren ritas av värden när den finns, så att den överlever att skalet
  // avmonteras (player-host.tsx). Varje rendering publicerar färska props.
  useLayoutEffect(() => {
    if (!hostAvailable) return
    publishShellPlayer(playerProps && Player
      ? { Player: Player as unknown as ComponentType<HostedPlayerProps>, props: playerProps as unknown as HostedPlayerProps, request: active, page: { pageId: sportOnly ? LIVE_TV_SPORT_PAGE_ID : LIVE_TV_BROWSE_PAGE_ID, params: { view: EXPAND_RETURN_VIEWS.has(view) ? view : 'hub' } } }
      : null)
  })
  const keepAliveRef = useRef(false)
  keepAliveRef.current = phone || adopted !== null
  useLayoutEffect(() => () => releaseShellPlayer(keepAliveRef.current), [])

  return (
    <div
      ref={rootRef}
      data-live-tv-tv-root=""
      // `position: relative` alltid: "…"-knappen (P3) ligger absolut placerad
      // i ROTENS koordinatrum, och utan en positionerad rot hade den räknats
      // mot en godtycklig förfader i värdens träd. Det skapar ingen
      // stackningskontext och påverkar inte de `position: fixed`-lager som
      // ligger i skalet (toasts, paneler).
      //
      // `zIndex: 0` bara när hål finns: DÅ blir roten en stackningskontext, så
      // att bakgrundens `zIndex: -1` hamnar under skalets innehåll men inte
      // rymmer ut ur pluginet.
      // `data-lt-phone`: telefonens CSS-krok (fokusring/hovring av, se
      // `TvFocusStyle`). Telefonen ritas i äkta px (skala 1 under 640 px),
      // därför en egen grundstorlek i stället för scenens 22 designpixlar.
      {...(phone ? { 'data-lt-phone': '1' } : {})}
      // `data-live-tv-desktop`: skrivbordets CSS-krok (tunn fokuskant i
      // stället för glöden, se `TvFocusStyle`) — bara i skrivbordsappen.
      {...(desktopSurface ? { 'data-live-tv-desktop': '1' } : {})}
      data-bg={shellBg}
      style={{ ...(liveColorVars(settings) as CSSProperties), display: 'flex', position: 'relative', height: '100%', minHeight: 0, boxSizing: 'border-box', paddingBottom: shellBottomInset(phone), background: hasCutouts ? 'transparent' : shellBg, color: TV.text, fontFamily: TV.font, fontSize: phone ? 15 : dp(22), lineHeight: phone ? 1.4 : 1.3, ...(hasCutouts ? { zIndex: 0 } : null) }}
    >
      {hasCutouts ? <SurfaceBackdrop cutouts={cutouts} background={shellBg} /> : null}
      <TvFocusStyle />
      {bleed ? <style>{'[data-lt-bleed="1"] { position: fixed !important; inset: 0 !important; width: auto !important; height: auto !important; margin: 0 !important; }'}</style> : null}
      {/* TV:ns textstorlekar och luft (tv-type-scale.ts) — bara TV-läge, aldrig telefonen. */}
      {isTv && !phone ? <style data-lt-type-scale="">{TV_TYPE_SCALE_CSS}</style> : null}
      {phone || sportOnly || (view === 'multi' && mvFull) ? null : (
        <TvRail
          active={shellRailActive(view, redirectCheck)}
          isTv={isTv}
          narrow={narrow}
          labels={railLabels}
          labelMode={settings.railLabelMode}
          showRecordings={settings.recordingEnabled}
          onSelect={(key) => {
            const external = externalRailTarget(key)
            if (external) onNavigate(external)
            else if (key === 'back') requestBrowseBack()
            else if (key === 'home') goVodHome()
            else go(key as TvView)
          }}
        />
      )}
      <main ref={mainRef} style={{ flex: 1, minWidth: 0, minHeight: 0, position: 'relative', display: 'flex', flexDirection: 'column', ...(contentClip ? { clipPath: contentClip, WebkitClipPath: contentClip } : null) }}>
        {redirectCheck
          ? null
          : view === 'sport' && sportLocked
            // Sportvyn nådd ändå (startvy, fjärrens sportknapp, sportsidan): förklaringen i stället.
            ? <PlusLockedPanel feature="sportsMode" phone={phone} />
            : settingsGated
              // Inställningarna bakom PIN (pinForSettings): grinden i stället för vyn.
              ? (
                <PinGate
                  open
                  title={tt('enterPin')}
                  wrongText={tt('pinWrong')}
                  lockedOutText={tt('pinLockedOut')}
                  unlockLabel={tt('unlock')}
                  cancelLabel={tt('cancel')}
                  onVerify={verifyActiveProfilePin}
                  onClose={back}
                  onUnlocked={() => { markSettingsUnlockedThisSession(); setSettingsUnlocked(true) }}
                />
              )
              : <View key={view} model={model} nav={nav} params={viewParams} settings={settings} phone={phone} standalone={sportOnly} />}
      </main>
      {/* Flik-raden (telefon): borta medan spelaren är öppen — den ligger
          `position: fixed` och hade annars legat över bilden. */}
      {phone && !sportOnly && (active === null || mini) ? <MobileTabBar view={view} onGo={(v) => (v === 'home' ? goVodHome() : go(v))} onMore={() => setMoreOpen(true)} showLibrary={showLibraryTab} /> : null}
      {phone && moreOpen ? (
        <MobileSheet
          title={tt('moreActions')}
          items={[
            { key: 'favs', label: tt('sheetFavourites'), run: () => go('favs') },
            ...(showRecordingsTab(settings.recordingEnabled, recordingsLocked, recordingList) ? [{ key: 'recordings', label: tt('sheetRecordings'), run: () => go('recordings') }] : []),
            { key: 'multi', label: tt('sheetMultiview'), run: () => go('multi') },
            ...(musicPresent ? [{ key: 'music', label: tt('sheetMusic'), run: () => onNavigate({ pageId: 'music' }) }] : []),
            { key: 'settings', label: tt('sheetSettings'), run: () => go('settings') },
          ]}
          onClose={() => setMoreOpen(false)}
          pushLayer={pushLayer}
          testId="more-sheet"
        />
      ) : null}

      {playerProps && Player && !hostAvailable ? <Player {...playerProps} /> : null}
      {/* VOD i appens spelare. Den lägger sig över hela appen, som när man
          spelar en ström från detaljsidan — Live TV står kvar under och är
          tillbaka när man stänger. */}
      {stream && StreamPlayer ? (
        <div data-testid="tv-stream-player" data-live-tv-layer="">
          <StreamPlayer
            url={stream.url}
            title={stream.title}
            mediaTitle={stream.title}
            tmdbId={stream.tmdbId ?? undefined}
            mediaType={stream.mediaType ?? 'movie'}
            mediaId={stream.tmdbId ? `${stream.mediaType === 'tv' ? 'tv' : 'movie'}-${stream.tmdbId}` : undefined}
            posterUrl={stream.posterUrl ?? undefined}
            backdropUrl={stream.backdropUrl ?? undefined}
            year={stream.year ?? undefined}
            season={stream.season}
            episode={stream.episode}
            adBreaks={stream.adBreaks}
            {...(stream.sourceKind ? { sourceKind: stream.sourceKind } : {})}
            onClose={() => setStream(null)}
          />
        </div>
      ) : null}
      <PinGate
        open={pending !== null}
        title={tt('enterPin')}
        wrongText={tt('pinWrong')}
        lockedOutText={tt('pinLockedOut')}
        unlockLabel={tt('unlock')}
        cancelLabel={tt('cancel')}
        onVerify={verifyActiveProfilePin}
        onClose={() => setPending(null)}
        onUnlocked={() => {
          const gate = pending
          setPending(null)
          if (!gate) return
          if (gate.kind === 'lock') { toggleChannelLock(gate.channel); return }
          // Sessionsupplåsningen gäller bara uppspelningsgrinden: att ha
          // bevisat sin PIN för att LÅSA en kanal ska inte öppna alla andra
          // låsta kanaler resten av sessionen.
          markUnlockedThisSession()
          startPlayback(gate.request)
        }}
      />
      {/* EN "…"-knapp för hela skalet, placerad över den hovrade stationen.
          Ligger i ROTENS koordinatrum (roten är `position: relative` ovan) —
          scenlådans transform gäller båda, så måtten förblir designpixlar. */}
      {/* `key={view}` monterar om knappen vid vybyte: stationen den pekade på
          är borta ur DOM:en, och en knapp kvar i luften pekar på ingenting. */}
      {/* Aldrig på telefon: där finns ingen hovring, och långtrycket är vägen
          till kanalmenyn (spec §5). */}
      <TvHoldAffordance key={view} rootRef={rootRef} enabled={!isTv && !phone} />
      {/* Kanalmenyn: värdens glasmeny är TV-scenens; på telefon landar SAMMA
          `menu`-mål i ett bottenark. `back()` läser `menu` först och stänger
          den där — arket registrerar sig dessutom som lager via `pushLayer`,
          men `back()` returnerar efter `setMenu(null)` och når aldrig lagrets
          close i samma anrop. */}
      {keyboard.node}
      {menu ? (
        phone
          ? <MobileSheet title={menu.title} items={menu.actions} onClose={() => setMenu(null)} pushLayer={pushLayer} testId="channel-sheet" />
          : TvGlassMenu ? <TvGlassMenu target={menu} onClose={() => setMenu(null)} /> : null
      ) : null}
      {/* Sifferzappningens ruta hör till fjärr/tangentbord — inte telefonen. */}
      {epgShiftFor ? (() => {
        const current = getChannelEpgShifts()[epgShiftFor.key] ?? 0
        return (
          <PickerPanel
            nav={{ pushLayer }}
            title={`${tt('menuChannelEpgShift')} · ${epgShiftFor.name}`}
            testId="channel-epg-shift-picker"
            opener={epgShiftFor.element}
            chips={<div style={{ fontSize: phone ? 14 : dp(17), color: TV.muted, lineHeight: 1.4 }}>{tt('channelEpgShiftHint')}</div>}
            onClose={() => setEpgShiftFor(null)}
            rows={(close) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? 0 : dp(6) }}>
                {CHANNEL_EPG_SHIFT_CHOICES.map((min) => (
                  <div key={min} data-testid={`channel-epg-shift-${min}`} {...station(() => { setChannelEpgShift(epgShiftFor.key, min); close() })} {...(min === current ? { 'data-init': '' } : {})}
                    style={{ minHeight: phone ? 48 : dp(56), padding: phone ? '0 14px' : `0 ${dp(18)}px`, borderRadius: phone ? 0 : dp(10), background: min === current ? TV.s06 : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: phone ? 15 : dp(19), cursor: 'pointer' }}>
                    <span>{min === 0 ? tt('channelEpgShiftNone') : formatEpgShift(min)}</span>
                    {min === current ? <span style={{ color: TV.acc }}>✓</span> : null}
                  </div>
                ))}
              </div>
            )}
          />
        )
      })() : null}
      {epgLinkTarget ? (() => {
        const current = epgLinkFor(epgLinkTarget.key)
        const all = model.channels.map((c) => ({ key: channelKey(c), name: c.name }))
        const suggestions = epgLinkSuggestions(epgLinkTarget.key, epgLinkTarget.query ?? epgLinkTarget.name, all)
        const linked = current.kind === 'channel' && !suggestions.some((c) => c.key === current.key)
          ? [all.find((c) => c.key === current.key) ?? { key: current.key, name: current.key.slice(0, Math.max(0, current.key.lastIndexOf('::'))) || current.key }]
          : []
        const isCurrent = (choice: EpgLinkChoice) => choice.kind === current.kind && (choice.kind !== 'channel' || (current.kind === 'channel' && choice.key === current.key))
        const rowStyle = (on: boolean) => ({ minHeight: phone ? 48 : dp(56), padding: phone ? '0 14px' : `0 ${dp(18)}px`, borderRadius: phone ? 0 : dp(10), background: on ? TV.s06 : 'transparent', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: phone ? 10 : dp(12), fontSize: phone ? 15 : dp(19), cursor: 'pointer' } as const)
        const choices: { id: string; label: string; choice: EpgLinkChoice }[] = [
          { id: 'auto', label: tt('channelGuideAuto'), choice: { kind: 'auto' } },
          { id: 'none', label: tt('channelGuideNone'), choice: { kind: 'none' } },
          ...[...linked, ...suggestions].map((c) => ({ id: `ch-${c.key}`, label: c.name, choice: { kind: 'channel', key: c.key } as EpgLinkChoice })),
        ]
        return (
          <PickerPanel
            nav={{ pushLayer }}
            title={`${tt('menuChannelGuide')} · ${epgLinkTarget.name}`}
            testId="channel-epg-link-picker"
            opener={epgLinkTarget.element}
            chips={<div style={{ fontSize: phone ? 14 : dp(17), color: TV.muted, lineHeight: 1.4 }}>{tt('channelGuideHint')}</div>}
            onClose={() => setEpgLinkTarget(null)}
            rows={(close) => (
              <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? 0 : dp(6) }}>
                {keyboardRef.current.available ? (
                  <div data-testid="channel-epg-link-search" {...station(() => keyboardRef.current.ask(tt('channelGuideSearch'), epgLinkTarget.query ?? '', (value) => setEpgLinkTarget((t) => (t ? { ...t, query: value.trim() || undefined } : t))))} style={{ ...rowStyle(false), color: TV.muted }}>
                    <span>{epgLinkTarget.query ? `${tt('channelGuideSearch')} ${epgLinkTarget.query}` : tt('channelGuideSearch')}</span>
                  </div>
                ) : null}
                {choices.map(({ id, label, choice }) => {
                  const on = isCurrent(choice)
                  return (
                    <div key={id} data-testid={`channel-epg-link-${id}`} {...station(() => { setEpgLink(epgLinkTarget.key, choice); close() })} {...(on ? { 'data-init': '' } : {})} style={rowStyle(on)}>
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
                      {on ? <span style={{ color: TV.acc }}>✓</span> : null}
                    </div>
                  )
                })}
              </div>
            )}
          />
        )
      })() : null}
      {zapDigits && !phone ? (
        <div data-testid="zap-digits" style={{ position: 'fixed', top: dp(36), right: dp(48), zIndex: 80, padding: `${dp(10)}px ${dp(22)}px`, borderRadius: dp(12), background: TV.glass, fontSize: dp(34), fontWeight: 600, letterSpacing: '0.1em' }}>{zapDigits}</div>
      ) : null}
      {toastText ? (
        <div role="status" data-live-tv-layer="" data-testid="shell-toast" style={shellToastStyle({ phone, tabBar: phone && !sportOnly && (active === null || mini) })}>{toastText}</div>
      ) : null}
      <PerfHud fontPx={isTv ? 20 : 12} />
    </div>
  )
}
