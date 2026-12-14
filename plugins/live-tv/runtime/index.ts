import { startListUserAgentSync } from './list-user-agents'
import { startAndroidTvChannelRow } from './android-tv-row'
import { gatedMount, installSupporterApi, type SupporterApiLike } from './supporter'
import { createElement, type ComponentType } from 'react'
import * as sdk from '@/lib/plugin-sdk'
import { type BrowsePageProps, type LumioPlugin } from '@/lib/plugin-sdk'
import { getLiveTvHideHero, onLiveTvHideHeroChanged } from './live-tv-data'
import { LiveTvSettingsSection } from './live-tv-settings-section'
import { LiveTvHomeOverride } from './live-tv-home-override'
import { KidsLiveTvPageGate } from './kids-gate'
import { LiveTvRemindersMount } from './live-tv-reminders-mount'
import { LiveTvPlayerHost } from './tv/player-host'
import { SportGoalMount } from './sport/sport-goal-mount'
import { SportCouchMount } from './sport/couch/sport-couch-mount'
import { CouchChannelsMount } from './couch-channels/mount'
import { LiveTvTvShell } from './tv/tv-shell'
import { LiveTvSportPage, SPORT_PAGE_ID } from './sport/sport-page'
import { registerSportHomeRows } from './sport/home-rows/register'
import { registerChannelHomeRows } from './home-rows/channel-home-rows'
import { getVodStreams } from './vod-streams'
import { useEpgNowNextLater } from './hooks/useEpgNowNextLater'
import { useEpgLoadStatus } from './hooks/useEpgLoadStatus'
import { useChannelSchedule } from './hooks/useChannelSchedule'
import { vodLibraryProvider } from './vod-library-provider'
import { LiveTvLibraryFrame } from './tv/live-tv-library-frame'
import { LIVE_TV_FRAME_ID } from './vod-home'
import { detectHlsPlaylistProxy } from './hls-playlist-proxy'
import { ensureVodChoiceMigrated } from './vod-category-filter'
import { vodStatus } from './vod-client'
import { registerAllStalkerLogins } from './stalker-logins'
import { announcePlugin } from '../../_shared/plugin-presence'

declare global {
  interface Window {
    __LumioLiveTvEpg?: {
      useEpgNowNextLater: typeof useEpgNowNextLater
      useEpgLoadStatus: typeof useEpgLoadStatus
      useChannelSchedule: typeof useChannelSchedule
      version: string
    }
  }
}

if (typeof window !== 'undefined') {
  window.__LumioLiveTvEpg = {
    useEpgNowNextLater,
      useEpgLoadStatus,
      useChannelSchedule,
    version: '0.26.14',
  }
  // Notify late-mounting consumers (e.g. core home-row badges that rendered
  // before the plugin runtime finished loading). The wrapper hook in core
  // listens for this event and re-renders.
  try {
    window.dispatchEvent(new CustomEvent('lumio-live-tv-bridge-ready'))
  } catch {
    // CustomEvent unavailable — fine, the polling fallback will pick it up.
  }
}

const LIVE_TV_BROWSE_PAGE_ID = 'live-tv-browse'

// EN YTA, TRE INMATNINGSVÄGAR (0.6.0).
//
// Här grenade sidan förut på `useTvMode()`: TV fick `tv/`-trädet, skrivbordet
// och telefonen fick hubben, EPG-sidan och kanalsidan. Två parallella
// implementationer av samma sju vyer — varje funktion byggd, testad och
// felsökt två gånger. Grenen är borta: `LiveTvTvShell` renderas överallt,
// och det som faktiskt skiljer ytorna åt är bara INMATNINGEN (fjärr,
// mus, finger) och SKALAN.
//
// `useTvMode()` finns kvar INNE i skalet, för exakt tre skillnader som är
// affordanser och inte vyer: skärmtangentbordet mot ett riktigt textfält,
// "…"-knappen vid hovring, och Bakåt-posten i ikonraden. Ingen av dem ritas
// i TV-läge — TV-designen är godkänd och ska inte ändras.
//
// SKALAN äger värden. `tvSceneBox: true` på sidbidraget nedan ber om TV:ns
// designrymd: appen lindar sidan i en scenlåda (`components/tv/tv-scene-box`)
// som skalar 1080-designpixlar till innehållsytan, medan appens sidomeny och
// rubrik ligger kvar utanför i skärmpixlar. I TV-läge finns ingen låda —
// body-scenen äger skalan där, och två scener hade skalat två gånger.
//
// Sidans params är oförändrade: `view` (hub, guide, favs, channel, search,
// multi, settings) och en direktlänkad kanal via `url`; skalet tolkar dem i
// `viewFromParams`.
export function LiveTvBrowsePage(props: BrowsePageProps) {
  return createElement(KidsLiveTvPageGate, null, createElement(LiveTvTvShell, props))
}

/**
 * Barnprofil med Live TV avstängt: sidans och hubbens yta byts mot ett
 * meddelande (runtime/kids-gate.tsx). Vanlig profil: rakt igenom.
 */
function kidsGated<P extends object>(Inner: ComponentType<P>): ComponentType<P> {
  const Gated = (props: P) => createElement(KidsLiveTvPageGate, null, createElement(Inner, props))
  Gated.displayName = `KidsGated(${Inner.displayName || Inner.name || 'Page'})`
  return Gated
}
const GatedLiveTvHomeOverride = kidsGated(LiveTvHomeOverride)
const GatedLiveTvSportPage = kidsGated(LiveTvSportPage)

export const LiveTvPlugin: LumioPlugin = {
  id: 'com.lumio.live-tv',
  name: { en: 'Live TV', sv: 'Live TV', de: 'Live-TV', fr: 'TV en direct', es: 'TV en directo' },
  version: '0.26.14',
  description: {
    en: 'Manage M3U sources, browse live TV channels, and see EPG (now/next) inside Lumio.',
    sv: 'Hantera M3U-källor, bläddra bland live-TV-kanaler och se EPG (nu/härnäst) i Lumio.',
    de: 'Verwalte M3U-Quellen, durchsuche Live-TV-Sender und sieh das Programm (jetzt/als Nächstes) in Lumio.',
    fr: 'Gérez vos sources M3U, parcourez les chaînes de TV en direct et consultez le guide (maintenant/ensuite) dans Lumio.',
    es: 'Gestiona fuentes M3U, explora canales de TV en directo y consulta la guía (ahora/después) en Lumio.',
  },
  preinstalled: true,

  register(ctx) {
    // Musik frågar om Live TV finns innan Tillbaka går hit (music-frame.tsx).
    announcePlugin('com.lumio.live-tv')
    // Supporternivån (Lumovi): inspelning och sport är Plus. Saknas fältet
    // (äldre värd) är allt öppet — supporter.ts.
    installSupporterApi((ctx as unknown as { supporter?: SupporterApiLike }).supporter)
    // Finns appens HLS-spellisteproxy? Svaret behövs före första kanalstarten
    // (Auto väljer HLS bara med proxyn, se live-format.ts).
    void detectHlsPlaylistProxy()
    // Kategorivalet för film och serier: källor som redan finns räknas som
    // valda innan någon ny hinner komma in (vod-category-filter.ts).
    if (typeof window !== 'undefined') void ensureVodChoiceMigrated(vodStatus).catch(() => {})
    // Stalker-portaler: värdens brygga behöver portal + MAC på den här enheten
    // (stalker-logins.ts). Tyst om värden saknar bryggan (äldre app).
    if (typeof window !== 'undefined') void registerAllStalkerLogins()
    // User-Agent per spellista: appens egna hämtningar behöver strängarna (list-user-agents.ts).
    startListUserAgentSync()
    // Favoritkanalerna som en kanal på Android TV:s startskärm (android-tv-row.ts).
    // Värden gör ingenting utanför en Android TV; äldre värdar saknar bryggan.
    startAndroidTvChannelRow()
    // Påminnelser om kommande program, oavsett var i appen man står.
    ctx.registerBootstrap({ id: 'live-tv-reminders', Mount: LiveTvRemindersMount })
    // Kanalspelaren ritas här, inte i skalet: minirutan spelar vidare när man
    // lämnar Live TV och bläddrar i resten av appen (tv/player-host.tsx).
    ctx.registerBootstrap({ id: 'live-tv-player-host', Mount: LiveTvPlayerHost })
    // Sportläget är Plus: målnotiserna och sportens Soffläge-yta monteras bara när det är öppet.
    ctx.registerBootstrap({ id: 'live-tv-sport-goals', Mount: gatedMount('sportsMode', SportGoalMount) })
    ctx.registerBootstrap({ id: 'live-tv-sport-couch', Mount: gatedMount('sportsMode', SportCouchMount) })
    // Organisera kanaler från telefonen (Soffläge); ingen Plus-spärr.
    ctx.registerBootstrap({ id: 'live-tv-couch-channels', Mount: CouchChannelsMount })
    ctx.registerSettingsSection({
      id: 'm3u',
      label: { en: 'Live TV', sv: 'Live TV', de: 'Live-TV', fr: 'TV en direct', es: 'TV en directo' },
      Section: LiveTvSettingsSection,
    })
    ctx.registerHomeOverride({
      id: 'live-tv-home',
      label: { en: 'Live TV', sv: 'Live TV', de: 'Live-TV', fr: 'TV en direct', es: 'TV en directo' },
      View: GatedLiveTvHomeOverride,
    })
    // hideHero läses av appar från 0.1.57; typen saknas i äldre SDK, därför
    // castet. Vid ändring i inställningarna knuffas registret så heron
    // uppdateras direkt (funktionen finns bara i nyare appar — valfri).
    ctx.registerBrowsePage({
      id: LIVE_TV_BROWSE_PAGE_ID,
      label: { en: 'Live TV', sv: 'Live TV', de: 'Live-TV', fr: 'TV en direct', es: 'TV en directo' },
      Page: LiveTvBrowsePage,
      hideHero: () => getLiveTvHideHero(),
      // Värdens scenlåda runt sidan (app 0.1.597). Äldre appar känner inte
      // fältet, hoppar över det och ritar sidan oskalad — därför är
      // minAppVersion höjd i plugin.json i stället för att gissa här.
      tvSceneBox: true,
    } as Parameters<typeof ctx.registerBrowsePage>[0])
    /*
      SPORT SOM EGET MENYVAL. Samma sportvy som i Live TV, öppnad som egen sida
      (ingen ikonrad, egen spelare, Bakåt lämnar sidan). Av som standard —
      användaren slår på den i menyredigeraren. Sidan och menyvalet delar id:
      värdens nya menyer gör nyckeln till sidans id och läser aldrig `target`.
      Menyvalet är valfritt som de andra senare facken: en äldre värd utan
      `registerMainMenuItem` får sidan men inget val.
    */
    ctx.registerBrowsePage({
      id: SPORT_PAGE_ID,
      label: { en: 'Sport', sv: 'Sport', de: 'Sport', fr: 'Sport', es: 'Deportes' },
      Page: GatedLiveTvSportPage,
      hideHero: true,
      tvSceneBox: true,
    } as Parameters<typeof ctx.registerBrowsePage>[0])
    const registerMenuItem = (ctx as unknown as {
      registerMainMenuItem?: (item: { id: string; label: { en: string; sv: string; de?: string; fr?: string; es?: string }; target: { pageId: string }; defaultEnabled?: boolean }) => void
    }).registerMainMenuItem
    if (typeof registerMenuItem === 'function') {
      registerMenuItem.call(ctx, {
        id: SPORT_PAGE_ID,
        label: { en: 'Sport', sv: 'Sport', de: 'Sport', fr: 'Sport', es: 'Deportes' },
        target: { pageId: SPORT_PAGE_ID },
        defaultEnabled: false,
      })
    }
    // Sportens hemrader (Live nu, Mina lag, I kväll, Zappa live, Liga, Resultat) som
    // källor i appens radväljare. Valfritt fack: en äldre värd får sporten utan dem.
    registerSportHomeRows(ctx)
    // Favorit- och senaste kanaler som hemrader (home-rows/channel-home-rows.tsx).
    registerChannelHomeRows(ctx)
    /**
     * Spellistans film och serier som en strömkälla i appens detaljvy.
     *
     * Biblioteket öppnar `movie-<tmdb>`/`tv-<tmdb>` och appen ritar sin
     * vanliga TMDB-sida; Spela-knappen där frågar registrerade leverantörer,
     * inte pluginet. Utan den här registreringen hade detaljvyn varit ett
     * uppslagsverk man inte kunde spela ur.
     *
     * Registreringen är VALFRI: `registerMediaStreamCatalogProvider` kom i en
     * senare SDK, och ett äldre värd ska köra biblioteket ändå — utan
     * Spela-knapp, men med allt annat.
     */
    /*
      VOD SOM BIBLIOTEKSKÄLLA.

      Registreringen är VALFRI på samma sätt som strömkatalogen nedan:
      `registerLibraryProvider` kom i en senare SDK, och ett äldre värd ska
      köra Live TV ändå — utan biblioteksläge, med allt annat.

      Leverantören gör ingenting av sig själv. Källan finns först när någon
      startar en genomgång; tills dess är det här bara ett erbjudande.
    */
    const registerLibrary = (ctx as unknown as {
      registerLibraryProvider?: (provider: unknown) => void
    }).registerLibraryProvider
    if (typeof registerLibrary === 'function') registerLibrary.call(ctx, vodLibraryProvider)

    /*
      RAMEN RUNT VOD-HEMMET (app 0.1.624+). Valfri som biblioteksleverantören:
      en äldre värd saknar facket och öppnar då VOD-hemmet utan räls.
    */
    const registerFrame = (ctx as unknown as {
      registerLibraryFrame?: (frame: { id: string; Frame: unknown }) => void
    }).registerLibraryFrame
    if (typeof registerFrame === 'function') registerFrame.call(ctx, { id: LIVE_TV_FRAME_ID, Frame: LiveTvLibraryFrame })

    const registerStreams = (ctx as unknown as {
      registerMediaStreamCatalogProvider?: (provider: {
        id: string
        label: { en: string; sv: string; de?: string; fr?: string; es?: string }
        pluginId?: string
        getStreams: (query: {
          mediaType: 'movie' | 'tv'
          tmdbId?: string | null
          season?: number | null
          episode?: number | null
        }) => Promise<{ id: string; label: string; directUrl: string }[]>
      }) => void
    }).registerMediaStreamCatalogProvider
    if (typeof registerStreams === 'function') {
      registerStreams({
        id: 'live-tv-vod',
        label: { en: 'Playlist library', sv: 'Spellistans bibliotek', de: 'Playlist-Bibliothek', fr: 'Bibliothèque de la playlist', es: 'Biblioteca de la lista' },
        pluginId: 'com.lumio.live-tv',
        getStreams: (query) => getVodStreams(query),
      })
    }
    if (typeof window !== 'undefined') {
      onLiveTvHideHeroChanged(() => {
        const notify = (sdk as unknown as { notifyPluginRegistryChanged?: () => void }).notifyPluginRegistryChanged
        if (typeof notify === 'function') notify()
      })
    }
  },
}
