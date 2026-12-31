'use client'

import { useEffect, useState } from 'react'
import { RECORD_END_LATE_OPTIONS, RECORD_START_EARLY_OPTIONS, type RecordEndLateMin, type RecordMargins, type RecordStartEarlyMin } from '../recording-plan'

/** Timeshift-bufferten i minuter (speglas till appen, se ../timeshift.ts). */
export const TIMESHIFT_MINUTE_OPTIONS = [15, 30, 60, 120] as const
export type TimeshiftMinutesSetting = (typeof TIMESHIFT_MINUTE_OPTIONS)[number]
export function nextTimeshiftMinutes(current: TimeshiftMinutesSetting): TimeshiftMinutesSetting {
  return TIMESHIFT_MINUTE_OPTIONS[(TIMESHIFT_MINUTE_OPTIONS.indexOf(current) + 1) % TIMESHIFT_MINUTE_OPTIONS.length]
}
import { onPluginStorageChanged, readPluginJson, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from '../live-tv-data'
import { DEFAULT_START_VIEW, sanitizeStartView, type LiveTvStartView } from './start-view'
import { DEFAULT_GROUP_ORDER, sanitizeGroupOrder, type GroupOrder } from '../group-order'
import { DEFAULT_HUB_LAYOUT, sanitizeGuideCategoryLayout, sanitizeHexColor, sanitizeHubLayout, sanitizeLiveBackground, type GuideCategoryLayout, type HubLayout, type LiveBackground } from './v2-settings'
import { sanitizeHubRows, type HubRowPref } from './hub-rows'
import { sanitizeRemoteBindings, type RemoteBinding } from './remote-keys'
import { DEFAULT_LIVE_BUFFER, sanitizeLiveBuffer, type LiveBuffer } from '../live-buffer'
import { sanitizeChannelSort, type ChannelSort } from '../channel-sort'
import { sanitizeStreamQuality, type StreamQuality } from '../stream-quality'
import { sanitizePlayerMenuHidden, type PlayerMenuKey } from './player-menu-items'

export const TV_SETTINGS_KEY = 'live_tv_tv_settings_v1'
export const GUIDE_MODE_KEY = 'live_tv_guide_mode_v1'
export const ACTIVE_PLAYLIST_KEY = 'live_tv_active_playlist_v1'

export const BANNER_HIDE_OPTIONS = [2000, 4000, 6000, 0] as const
export type BannerHideMs = (typeof BANNER_HIDE_OPTIONS)[number]

/**
 * Strömbytet när kanalen hackar: sekunder innan förslaget byter av sig
 * självt. 0 = Aldrig (förslaget står kvar tills man väljer Byt nu).
 */
export const FALLBACK_AFTER_OPTIONS = [0, 3, 5, 10, 15] as const
export type FallbackAfterS = (typeof FALLBACK_AFTER_OPTIONS)[number]
export function nextFallbackAfter(current: FallbackAfterS): FallbackAfterS {
  return FALLBACK_AFTER_OPTIONS[(FALLBACK_AFTER_OPTIONS.indexOf(current) + 1) % FALLBACK_AFTER_OPTIONS.length]
}

/** Antal kanaler i Senaste kanaler (förut fast 20). Lagringen håller alltid det största. */
export const HISTORY_LIMIT_OPTIONS = [10, 20, 30, 50] as const
export type HistoryLimit = (typeof HISTORY_LIMIT_OPTIONS)[number]
export function nextHistoryLimit(current: HistoryLimit): HistoryLimit {
  return HISTORY_LIMIT_OPTIONS[(HISTORY_LIMIT_OPTIONS.indexOf(current) + 1) % HISTORY_LIMIT_OPTIONS.length]
}

/** Hur ofta spellistorna hämtas om i bakgrunden, i timmar; 0 = aldrig (2026-12-13). */
/** Guidehistorik i dygn (2026-12-13): 0 = bara de senaste sex timmarna, som förut. */
export const GUIDE_HISTORY_DAYS_OPTIONS = [0, 1, 3, 7] as const
export type GuideHistoryDays = (typeof GUIDE_HISTORY_DAYS_OPTIONS)[number]
export function nextGuideHistoryDays(current: GuideHistoryDays): GuideHistoryDays {
  return GUIDE_HISTORY_DAYS_OPTIONS[(GUIDE_HISTORY_DAYS_OPTIONS.indexOf(current) + 1) % GUIDE_HISTORY_DAYS_OPTIONS.length]
}
export const LIST_REFRESH_HOURS_OPTIONS = [6, 12, 24, 48, 0] as const
export type ListRefreshHours = (typeof LIST_REFRESH_HOURS_OPTIONS)[number]
export function nextListRefreshHours(current: ListRefreshHours): ListRefreshHours {
  return LIST_REFRESH_HOURS_OPTIONS[(LIST_REFRESH_HOURS_OPTIONS.indexOf(current) + 1) % LIST_REFRESH_HOURS_OPTIONS.length]
}

/** Zoomsteg i Timeline-vyn (den städade guiden, skrivbord/TV). */
export type TimelineZoom = '2h' | '6h' | 'day'
const TIMELINE_ZOOMS: TimelineZoom[] = ['2h', '6h', 'day']

/** Telefonens kategorival: dropdown (standard, Jerry 2026-12-20) eller rullande chiprad. */
export type PhoneGroupFilterMode = 'chips' | 'dropdown'

export interface TvSettings {
  previewEnabled: boolean
  startOnLastChannel: boolean
  numericZap: boolean
  bannerHideMs: BannerHideMs
  /** Telefon (fas 3): håll skärmen vaken medan spelaren är öppen. */
  keepAwake: boolean
  /** Telefon (fas 3): rotation till liggande öppnar fullskärm. */
  fullscreenOnRotate: boolean
  /** Den städade guiden (skrivbord/TV): senast valda kategori i kontrollraden. */
  guideCategory: string | null
  /** Den städade guiden: zoomsteget i Timeline-vyn. */
  timelineZoom: TimelineZoom
  /** Den städade guiden: infobannern i Now/Next-vyn av/på. */
  nowNextDetails: boolean
  /**
   * Ikonraden med etiketter under ikonerna (Jerry 2026-09-29: "luftig").
   * Av = den gamla smala raden med bara ikoner.
   */
  railLabels: boolean
  /**
   * NÄR ETIKETTERNA SYNS (Jerry 2026-12-17: "dölj namnen tills man står på
   * en"). `focus` = bara på posten med fokus (standard), `always` = alla,
   * `off` = den smala raden utan etiketter. `railLabels` följer det här valet
   * (sant för focus och always: raden behåller sin bredd och hoppar inte).
   */
  railLabelMode: RailLabelMode
  /** Vyn Live TV öppnar i när den öppnas utan mål (se `start-view.ts`). Hem är standard. */
  startView: LiveTvStartView
  /** Föreslå en annan källa när kanalen hackar (Jerry 2026-10-14). Av = ingen fråga alls. */
  streamFallback: boolean
  /**
   * Städade kanalnamn (Live TV-listan 2026-12-13): utan "SE:", "| FHD",
   * landskod sist och stiliserade bokstäver. Bara visningen — se
   * `channel-name-tidy.ts`. Av = källans namn som de är.
   */
  tidyNames: boolean
  /** Live TV:s inställningar bakom profilens PIN (2026-12-13). */
  pinForSettings: boolean
  /** Hur många kanaler Senaste kanaler visar (och slår upp utanför den laddade listan). */
  historyLimit: HistoryLimit
  listRefreshHours: ListRefreshHours
  /** Hämta om en spellista när man byter till den (live-tv-data.ts `refreshListOnSwitch`). */
  listRefreshOnSwitch: boolean
  /** Loopande listor: ▼ på guidens sista kanal går till första, ▲ på första till sista (guide-pin.tsx). */
  wrapLists: boolean
  /** Telefonens kategorival i guiden och kanallistan: rullande chiprad eller en dropdown i glas (mobile/group-filter-phone.tsx). */
  phoneGroupFilter: PhoneGroupFilterMode
  /** Kategorierna på TV och desktop, i kanalsidan och i spelarens guide: chiprad (standard) eller dropdown (hub-experience.tsx, player2/guide-grid-sheet.tsx). */
  playerGuideCategories: PhoneGroupFilterMode
  /** Prestandarutan över alla Live TV-ytor: bilder per sekund, längsta bildruta, antal element, frågetid (perf-hud.tsx). */
  perfMeter: boolean
  /** Byt till matchen en minut före avspark medan en kanal spelas (sport/sport-auto-switch.ts). */
  sportAutoSwitch: boolean
  /** Egen gruppordning (gruppordningen 'custom', group-order.ts). */
  groupCustomOrder: string[]
  /** Visa bara favoriter: guide, zapp och hubb visar bara favoritkanalerna (när det finns några). */
  favouritesOnly: boolean
  /** Spara guiden utan beskrivningar (stora guider, TV-boxar med lite minne). */
  skipDescriptions: boolean
  /** Matcha kanaler mot guiden bara på sitt eget tvg-id (av = lös namnmatchning). */
  idOnlyMatch: boolean
  /** Infofältet visar föregående och nästa kanal med vad som går där nu. */
  infoNeighbours: boolean
  /** Mindre förhandsvisning överst i guiden, så fler rader får plats. */
  compactPreview: boolean
  /** Poster som döljs i spelarens alternativmeny (⋯). */
  playerMenuHidden: PlayerMenuKey[]
  /** Fast videokvalitet för HLS-kanaler (stream-quality.ts). */
  streamQuality: StreamQuality
  /** Tunnlad uppspelning på Android (stream-quality.ts). */
  tunneling: boolean
  /** Hur många dygn bakåt guiden visar (repriser), se GUIDE_HISTORY_DAYS_OPTIONS. */
  guideHistoryDays: GuideHistoryDays
  /** Surround till förstärkaren (mpv `audio-spdif`), se audio-passthrough.ts. */
  audioPassthrough: boolean
  /** Öppna kanaler i den externa spelaren (VLC m.fl.) i stället för Lumovis (2026-12-13). */
  alwaysExternal: boolean
  /** Kanalernas visningsordning (`channel-sort.ts`); numren ändras inte. */
  channelSort: ChannelSort
  /** Sekunder innan förslaget byter självt; 0 = Aldrig. */
  streamFallbackAfterS: FallbackAfterS
  /** Livebufferten (`live-buffer.ts`): hur mycket spelaren fyller på efter ett stopp. */
  liveBuffer: LiveBuffer
  /** Tipset om stabil buffert har avböjts — fråga inte igen. */
  liveBufferHintDismissed: boolean
  /**
   * Ordningen grupperna listas i (chipraden, grupplistorna, rutnätet,
   * guidens filter, kurateringen). Spellistans ordning är standard — förut
   * var det alltid flest kanaler först (se `group-order.ts`).
   */
  groupOrder: GroupOrder
  /** Kanaler-vyns layout (handoff v2): Klassisk är standard, Upplevelse = Hem v3. */
  hubLayout: HubLayout
  /** Guidens kategorier: kolumn till vänster (standard) eller chips ovanför listan. */
  guideCategoryLayout: GuideCategoryLayout
  /** Tipset "Kanalen är fäst …" har visats (guidens fäst kanal) — visas bara första gången. */
  guidePinHintSeen: boolean
  /** Färgton från bild i guidens hero och Upplevelses bakgrund. */
  heroTint: boolean
  /** Genreraden under kategorierna i Kanaler (Upplevelse), 2026-12-02. På som standard. */
  hubGenres: boolean
  /** Bakgrundstonen i Kanaler och guiden (Skiffer/Grafit/Natt). `TV.bg` rörs inte. */
  liveBackground: LiveBackground
  /** Egen bakgrundsfärg (`#rrggbb`) som går före `liveBackground`; `null` = förvalet gäller. */
  liveBgColor: string | null
  /** Egen färg på ikonraden och korten (`#rrggbb`); `null` = dagens utseende. */
  liveSurfaceColor: string | null
  /** Upplevelses hemrader: ordning, dolda och egna listor som rader (`hub-rows.ts`). */
  hubRows: HubRowPref[]
  /** Fjärrens knappar: kort tryck och håll per knapp (`remote-keys.ts`). */
  remoteKeys: RemoteBinding[]
  /** Dölj sidomenyn på TV: rälsen glider fram med vänster vid kanten (tv-rail.tsx). */
  railHidden: boolean
  /** Dölj första raden på Live TV:s Hem (TV) — eget val, skilt från appens (tv-home-stage läser data-lt-hero-full). */
  heroFull: boolean
  /** Inspelning (live-tv 0.20.0): knappen i spelaren, menyvalet i guiden och rälsposten. */
  recordingEnabled: boolean
  /** Minuter före programstart som inspelningen börjar. */
  recordStartEarlyMin: RecordStartEarlyMin
  /** Minuter efter programslut som inspelningen fortsätter. */
  recordEndLateMin: RecordEndLateMin
  /** Notis när en inspelning startar och blir klar. */
  recordNotify: boolean
  /** Timeshift: pausa och spola i direktsändning (mpv-motorn). */
  timeshiftEnabled: boolean
  /** Bakre buffert i minuter. */
  timeshiftMinutes: TimeshiftMinutesSetting
}

const DEFAULTS: TvSettings = {
  previewEnabled: true,
  startOnLastChannel: false,
  numericZap: true,
  bannerHideMs: 4000,
  keepAwake: true,
  fullscreenOnRotate: true,
  guideCategory: null,
  timelineZoom: 'day',
  nowNextDetails: true,
  railLabels: true,
  railLabelMode: 'focus',
  startView: DEFAULT_START_VIEW,
  streamFallback: true,
  tidyNames: true,
  pinForSettings: false,
  historyLimit: 20,
  listRefreshHours: 24,
  listRefreshOnSwitch: false,
  wrapLists: false,
  phoneGroupFilter: 'dropdown',
  playerGuideCategories: 'chips',
  perfMeter: false,
  sportAutoSwitch: false,
  groupCustomOrder: [],
  favouritesOnly: false,
  skipDescriptions: false,
  idOnlyMatch: false,
  infoNeighbours: true,
  compactPreview: false,
  playerMenuHidden: [],
  streamQuality: 'auto',
  tunneling: false,
  guideHistoryDays: 0,
  audioPassthrough: false,
  alwaysExternal: false,
  channelSort: 'playlist',
  streamFallbackAfterS: 5,
  liveBuffer: DEFAULT_LIVE_BUFFER,
  liveBufferHintDismissed: false,
  groupOrder: DEFAULT_GROUP_ORDER,
  hubLayout: DEFAULT_HUB_LAYOUT,
  guideCategoryLayout: 'column',
  guidePinHintSeen: false,
  // Av som standard: Jerry vill inte ha en tonad gradient bakom Live TV (2026-10-30).
  heroTint: false,
  hubGenres: true,
  liveBackground: 'slate',
  liveBgColor: null,
  liveSurfaceColor: null,
  hubRows: sanitizeHubRows(undefined),
  remoteKeys: sanitizeRemoteBindings(undefined),
  railHidden: false,
  heroFull: false,
  recordingEnabled: true,
  recordStartEarlyMin: 1,
  recordEndLateMin: 5,
  recordNotify: true,
  timeshiftEnabled: true,
  timeshiftMinutes: 30,
}

function sanitize(raw: unknown): TvSettings {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Record<keyof TvSettings, unknown>>
  const banner = (BANNER_HIDE_OPTIONS as readonly number[]).includes(r.bannerHideMs as number) ? (r.bannerHideMs as BannerHideMs) : DEFAULTS.bannerHideMs
  const timelineZoom = TIMELINE_ZOOMS.includes(r.timelineZoom as TimelineZoom) ? (r.timelineZoom as TimelineZoom) : DEFAULTS.timelineZoom
  return {
    previewEnabled: typeof r.previewEnabled === 'boolean' ? r.previewEnabled : DEFAULTS.previewEnabled,
    startOnLastChannel: typeof r.startOnLastChannel === 'boolean' ? r.startOnLastChannel : DEFAULTS.startOnLastChannel,
    numericZap: typeof r.numericZap === 'boolean' ? r.numericZap : DEFAULTS.numericZap,
    bannerHideMs: banner,
    keepAwake: typeof r.keepAwake === 'boolean' ? r.keepAwake : DEFAULTS.keepAwake,
    fullscreenOnRotate: typeof r.fullscreenOnRotate === 'boolean' ? r.fullscreenOnRotate : DEFAULTS.fullscreenOnRotate,
    guideCategory: typeof r.guideCategory === 'string' && r.guideCategory ? r.guideCategory : DEFAULTS.guideCategory,
    timelineZoom,
    nowNextDetails: typeof r.nowNextDetails === 'boolean' ? r.nowNextDetails : DEFAULTS.nowNextDetails,
    railLabels: railLabelModeOf(r) !== 'off',
    railLabelMode: railLabelModeOf(r),
    startView: sanitizeStartView(r.startView),
    streamFallback: typeof r.streamFallback === 'boolean' ? r.streamFallback : DEFAULTS.streamFallback,
    tidyNames: typeof r.tidyNames === 'boolean' ? r.tidyNames : DEFAULTS.tidyNames,
    pinForSettings: typeof r.pinForSettings === 'boolean' ? r.pinForSettings : DEFAULTS.pinForSettings,
    channelSort: sanitizeChannelSort(r.channelSort),
    historyLimit: (HISTORY_LIMIT_OPTIONS as readonly number[]).includes(r.historyLimit as number) ? (r.historyLimit as HistoryLimit) : DEFAULTS.historyLimit,
    audioPassthrough: r.audioPassthrough === true,
    alwaysExternal: r.alwaysExternal === true,
    guideHistoryDays: (GUIDE_HISTORY_DAYS_OPTIONS as readonly number[]).includes(r.guideHistoryDays as number) ? (r.guideHistoryDays as GuideHistoryDays) : DEFAULTS.guideHistoryDays,
    listRefreshHours: (LIST_REFRESH_HOURS_OPTIONS as readonly number[]).includes(r.listRefreshHours as number) ? (r.listRefreshHours as ListRefreshHours) : DEFAULTS.listRefreshHours,
    listRefreshOnSwitch: r.listRefreshOnSwitch === true,
    wrapLists: r.wrapLists === true,
    phoneGroupFilter: r.phoneGroupFilter === 'chips' ? 'chips' : 'dropdown',
    playerGuideCategories: r.playerGuideCategories === 'dropdown' ? 'dropdown' : 'chips',
    perfMeter: r.perfMeter === true,
    sportAutoSwitch: r.sportAutoSwitch === true,
    groupCustomOrder: Array.isArray(r.groupCustomOrder) ? [...new Set((r.groupCustomOrder as unknown[]).filter((g): g is string => typeof g === 'string' && g.length > 0))].slice(0, 2000) : [],
    favouritesOnly: r.favouritesOnly === true,
    skipDescriptions: r.skipDescriptions === true,
    idOnlyMatch: r.idOnlyMatch === true,
    infoNeighbours: r.infoNeighbours !== false,
    compactPreview: r.compactPreview === true,
    playerMenuHidden: sanitizePlayerMenuHidden(r.playerMenuHidden),
    streamQuality: sanitizeStreamQuality(r.streamQuality),
    tunneling: r.tunneling === true,
    streamFallbackAfterS: (FALLBACK_AFTER_OPTIONS as readonly number[]).includes(r.streamFallbackAfterS as number) ? (r.streamFallbackAfterS as FallbackAfterS) : DEFAULTS.streamFallbackAfterS,
    liveBuffer: sanitizeLiveBuffer(r.liveBuffer),
    liveBufferHintDismissed: r.liveBufferHintDismissed === true,
    groupOrder: sanitizeGroupOrder(r.groupOrder),
    hubLayout: sanitizeHubLayout(r.hubLayout),
    guideCategoryLayout: sanitizeGuideCategoryLayout(r.guideCategoryLayout),
    guidePinHintSeen: r.guidePinHintSeen === true,
    heroTint: typeof r.heroTint === 'boolean' ? r.heroTint : DEFAULTS.heroTint,
    hubGenres: typeof r.hubGenres === 'boolean' ? r.hubGenres : DEFAULTS.hubGenres,
    liveBackground: sanitizeLiveBackground(r.liveBackground),
    liveBgColor: sanitizeHexColor(r.liveBgColor),
    liveSurfaceColor: sanitizeHexColor(r.liveSurfaceColor),
    hubRows: sanitizeHubRows(r.hubRows),
    remoteKeys: sanitizeRemoteBindings(r.remoteKeys),
    railHidden: typeof r.railHidden === 'boolean' ? r.railHidden : DEFAULTS.railHidden,
    heroFull: typeof r.heroFull === 'boolean' ? r.heroFull : DEFAULTS.heroFull,
    recordingEnabled: typeof r.recordingEnabled === 'boolean' ? r.recordingEnabled : DEFAULTS.recordingEnabled,
    recordStartEarlyMin: (RECORD_START_EARLY_OPTIONS as readonly number[]).includes(r.recordStartEarlyMin as number) ? (r.recordStartEarlyMin as RecordStartEarlyMin) : DEFAULTS.recordStartEarlyMin,
    recordEndLateMin: (RECORD_END_LATE_OPTIONS as readonly number[]).includes(r.recordEndLateMin as number) ? (r.recordEndLateMin as RecordEndLateMin) : DEFAULTS.recordEndLateMin,
    recordNotify: typeof r.recordNotify === 'boolean' ? r.recordNotify : DEFAULTS.recordNotify,
    timeshiftEnabled: typeof r.timeshiftEnabled === 'boolean' ? r.timeshiftEnabled : DEFAULTS.timeshiftEnabled,
    timeshiftMinutes: (TIMESHIFT_MINUTE_OPTIONS as readonly number[]).includes(r.timeshiftMinutes as number) ? (r.timeshiftMinutes as TimeshiftMinutesSetting) : DEFAULTS.timeshiftMinutes,
  }
}

/** Marginalerna som `recording-plan.ts` räknar med. */
export function recordMargins(s: Pick<TvSettings, 'recordStartEarlyMin' | 'recordEndLateMin'>): RecordMargins {
  return { startEarlyMin: s.recordStartEarlyMin, endLateMin: s.recordEndLateMin }
}
export function nextRecordStartEarly(current: RecordStartEarlyMin): RecordStartEarlyMin {
  return RECORD_START_EARLY_OPTIONS[(RECORD_START_EARLY_OPTIONS.indexOf(current) + 1) % RECORD_START_EARLY_OPTIONS.length]
}
export function nextRecordEndLate(current: RecordEndLateMin): RecordEndLateMin {
  return RECORD_END_LATE_OPTIONS[(RECORD_END_LATE_OPTIONS.indexOf(current) + 1) % RECORD_END_LATE_OPTIONS.length]
}

export type RailLabelMode = 'focus' | 'always' | 'off'
export const RAIL_LABEL_MODES: readonly RailLabelMode[] = ['focus', 'always', 'off']
/** Sparat val; annars det gamla av/på-valet (av fortsätter vara av), annars standard. */
function railLabelModeOf(r: Partial<Record<keyof TvSettings, unknown>>): RailLabelMode {
  if (RAIL_LABEL_MODES.includes(r.railLabelMode as RailLabelMode)) return r.railLabelMode as RailLabelMode
  return r.railLabels === false ? 'off' : 'focus'
}
export function nextRailLabelMode(current: RailLabelMode): RailLabelMode {
  return RAIL_LABEL_MODES[(RAIL_LABEL_MODES.indexOf(current) + 1) % RAIL_LABEL_MODES.length]!
}

export function nextPhoneGroupFilter(current: PhoneGroupFilterMode): PhoneGroupFilterMode {
  return current === 'dropdown' ? 'chips' : 'dropdown'
}

export function getTvSettings(): TvSettings {
  return sanitize(readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, TV_SETTINGS_KEY, DEFAULTS))
}
export function setTvSettings(patch: Partial<TvSettings>): TvSettings {
  const merged = { ...getTvSettings(), ...patch }
  // Ett gammalt av/på-val i patchen (äldre anropare) blir ett läge.
  if (patch.railLabels !== undefined && patch.railLabelMode === undefined) merged.railLabelMode = patch.railLabels ? 'focus' : 'off'
  const next = sanitize(merged)
  writePluginJson(LIVE_TV_PLUGIN_ID, TV_SETTINGS_KEY, next)
  return next
}
export function onTvSettingsChanged(listener: () => void): () => void {
  return onPluginStorageChanged(LIVE_TV_PLUGIN_ID, TV_SETTINGS_KEY, listener)
}
export function useTvSettings(): TvSettings {
  const [value, setValue] = useState(getTvSettings)
  useEffect(() => onPluginStorageChanged(LIVE_TV_PLUGIN_ID, TV_SETTINGS_KEY, () => setValue(getTvSettings())), [])
  return value
}

/**
 * Guidens lägen. `'grid'` är skrivbordets tablå porterad till TV-trädet
 * (`tv-guide-grid.tsx`, spec 4.3) och ligger SIST i listan: ordningen här styr
 * inget i gränssnittet, men en sparad nyckel som inte finns i listan faller
 * tillbaka till `'now'` — därför måste varje nytt läge läggas till här, inte
 * bara i segmentväxeln.
 *
 * `'nownext'` och `'timeline'` är den städade guidens (skrivbord/TV) egna
 * lägen (spec "Beslut", Lägen). De gamla `'now'`/`'tl'`/`'playlists'` lever
 * kvar eftersom LAN/fjärr och telefonen fortsätter skriva dem — normalisering
 * mellan uppsättningarna sker vid LÄSNING i `guide-surface.ts` (skrivbord/TV)
 * respektive `mobile/guide-phone.ts` (telefon), inte här.
 */
export type GuideMode = 'now' | 'tl' | 'playlists' | 'grid' | 'nownext' | 'timeline' | 'list'
const GUIDE_MODES: GuideMode[] = ['now', 'tl', 'playlists', 'grid', 'nownext', 'timeline', 'list']
export function getGuideMode(): GuideMode {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, GUIDE_MODE_KEY, 'now')
  return GUIDE_MODES.includes(raw as GuideMode) ? (raw as GuideMode) : 'now'
}
export function setGuideMode(mode: GuideMode): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, GUIDE_MODE_KEY, mode)
}
export function useGuideMode(): GuideMode {
  const [value, setValue] = useState(getGuideMode)
  useEffect(() => onPluginStorageChanged(LIVE_TV_PLUGIN_ID, GUIDE_MODE_KEY, () => setValue(getGuideMode())), [])
  return value
}

export function getActivePlaylistId(): string | null {
  const raw = readPluginJson<unknown>(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, null)
  return typeof raw === 'string' && raw ? raw : null
}
export function setActivePlaylistId(id: string | null): void {
  writePluginJson(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, id)
}
export function onActivePlaylistChanged(listener: () => void): () => void {
  return onPluginStorageChanged(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, listener)
}
