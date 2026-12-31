'use client'

/**
 * Typed client for the app's channel-index, import-job and EPG endpoints
 * (`/api/live-tv/...`). Channels and programmes never touch plugin storage —
 * this module only talks to the app over `fetch` (same origin) and hands
 * back plain data / job handles for the data layer and model to cache in
 * memory (spec 2026-09-14-live-tv-storage-v2-design.md, sections 3.1–3.3).
 */

import { timedQuery } from './tv/perf-meter'
import { getEpgLinks, hasEpgLinks, hostKeyFor, remapToRequested, type EpgLinks } from './epg-link'
import { channelEpgShiftMs, epgShiftMs, getChannelEpgShifts, groupKeysByShift, shiftTimes } from './epg-shift'
import type { M3uChannel } from './live-tv-data'
import { profileSourcesParam } from './profile-sources'
import { epgGuideFlags, noteBusyEpgJob } from './epg-guide-flags'
import type { EpgProgramme, NowNextLater } from './epg/types'

export interface IndexChannel extends M3uChannel {
  key: string
  number: number
  tvgIdResolved: string | null
}

export interface ImportResult {
  total: number
  groups: { name: string; count: number }[]
  urlTvg: string | null
  truncated: boolean
}

export interface ImportStatus {
  state: 'fetching' | 'parsing' | 'writing' | 'done' | 'error'
  received: number
  total?: number
  error?: string
  result?: ImportResult
}

export interface XtreamImportSource {
  base: string
  username: string
  password: string
  format: string
  categoryIds?: string[]
  /** Film/serier som inte ska hämtas, se `vodImportFilter`. */
  vodExcludedKeys?: string[]
  /** Kanalerna nu, biblioteket först när kategorierna är valda. */
  vodDefer?: boolean
}

/** En kanal redo att batchas till indexet — samma nyckel/nummer som appen härleder vid en jobbimport. */
export interface BatchChannel extends M3uChannel {
  key: string
  number: number
}

/** Bus for "the on-disk index changed" (import finished, migration ran, …). */
export const INDEX_CHANGED_EVENT = 'lumio-live-tv-index-changed'

export function emitIndexChanged(): void {
  window.dispatchEvent(new CustomEvent(INDEX_CHANGED_EVENT))
}

export function onIndexChanged(cb: () => void): () => void {
  const handler = () => cb()
  window.addEventListener(INDEX_CHANGED_EVENT, handler)
  return () => window.removeEventListener(INDEX_CHANGED_EVENT, handler)
}

const QUERY_PAGE_LIMIT = 5000
const LOOKUP_CHUNK_SIZE = 200
const EPG_SCHEDULE_CHUNK_SIZE = 200
const BATCH_CHUNK_SIZE = 1000

function chunk<T>(items: T[], size: number): T[][] {
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    // `sources` skickas även tom: "profilen har inga listor" är ett svar,
    // inte ett utelämnat filter som ger hela det delade indexet.
    if (value === undefined || (value === '' && key !== 'sources')) continue
    search.set(key, String(value))
  }
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

/** Utan namngiven källa: begränsa till profilens egna (se `profile-sources`). */
function scopeFor(source: string | null | undefined): string | undefined {
  return source ? undefined : profileSourcesParam()
}

/**
 * A non-OK response throws an Error carrying the HTTP status in its message
 * so callers (job polling, settings UI) can distinguish transient failures.
 */
async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  // Tiden går till prestandarutan (tv/perf-meter.ts): svaret inklusive JSON-tolkningen.
  return timedQuery(path, async () => {
    const res = await fetch(path, init)
    if (!res.ok) {
      throw new Error(`${path} returned ${res.status}`)
    }
    return (await res.json()) as T
  })
}

function postJson<T>(path: string, body: unknown): Promise<T> {
  return requestJson<T>(path, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  })
}

export async function queryChannels(opts: {
  source?: string
  group?: string
  q?: string
  offset: number
  limit: number
  signal?: AbortSignal
}): Promise<{ items: IndexChannel[]; total: number; known: boolean }> {
  const qs = buildQuery({
    source: opts.source,
    group: opts.group,
    q: opts.q,
    offset: opts.offset,
    limit: opts.limit,
    sources: scopeFor(opts.source),
  })
  const data = await requestJson<{ items?: IndexChannel[]; total?: number; known?: boolean }>(
    `/api/live-tv/query${qs}`,
    opts.signal ? { signal: opts.signal } : undefined,
  )
  return { items: data.items ?? [], total: data.total ?? 0, known: Boolean(data.known) }
}

/**
 * Pages through the index in 5 000-item pages until a short page is seen.
 *
 * `signal` avbryter BÅDE den pågående sidan och resten av slingan: ett
 * spellistbyte mitt i en 17 000-kanalers hämtning lämnade annars tre sidor kvar
 * som laddades klart, skrevs till minnescachen och kunde skriva över den nya
 * källans resultat.
 */
export async function loadAllChannels(
  source: string | null,
  onPage?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<IndexChannel[]> {
  const items: IndexChannel[] = []
  let offset = 0
  for (;;) {
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError')
    const page = await queryChannels({ source: source ?? undefined, offset, limit: QUERY_PAGE_LIMIT, signal })
    items.push(...page.items)
    onPage?.(items.length, page.total)
    if (page.items.length < QUERY_PAGE_LIMIT) break
    offset += QUERY_PAGE_LIMIT
  }
  return items
}

/** Chunks into batches of 200 keys per request (favourites, history, reminders). */
export async function lookupChannels(keys: string[]): Promise<IndexChannel[]> {
  const results: IndexChannel[] = []
  // Bara profilens påslagna listor: en avstängd spellista ska inte ge
  // tillbaka sina favoriter eller sin historik. Äldre appar ignorerar fältet.
  const sources = profileSourcesParam()
  for (const group of chunk(keys, LOOKUP_CHUNK_SIZE)) {
    const data = await postJson<{ items?: IndexChannel[] }>('/api/live-tv/lookup', { keys: group, sources })
    results.push(...(data.items ?? []))
  }
  return results
}

export async function searchChannels(q: string, limit?: number): Promise<IndexChannel[]> {
  const qs = buildQuery({ q, limit, sources: profileSourcesParam() })
  const data = await requestJson<{ items?: IndexChannel[] }>(`/api/live-tv/search${qs}`)
  return data.items ?? []
}

export async function listGroups(source: string | null): Promise<{ name: string; count: number }[]> {
  const qs = buildQuery({ source: source ?? undefined, sources: scopeFor(source) })
  const data = await requestJson<{ groups?: { name: string; count: number }[] }>(`/api/live-tv/groups${qs}`)
  return data.groups ?? []
}

export interface IndexSourceStatus {
  id: string
  channels: number
  updatedAt: number
}

/**
 * Vilka källor indexet redan känner till (enhetsöverföring:
 * `importMissingSources`).
 *
 * Appen svarar med OBJEKT — `{ sources: [{ id, channels, updatedAt }] }` —
 * inte med rena strängar. Klienten typade svaret som `string[]`, så
 * `new Set(sources).has(list.source)` var alltid falskt och VARJE m3u-/
 * Xtream-lista importerades om vid varje start på varje enhet (spec §3.4
 * säger att bara SAKNADE källor ska hämtas). `sourceIds` är därför den form
 * anroparen jämför mot; mappningen tar också emot en ren sträng, så en äldre
 * app som fortfarande svarar i det formatet inte faller igenom till samma
 * bugg åt andra hållet.
 */
export async function indexStatus(): Promise<{ sourceIds: string[]; sources: IndexSourceStatus[] }> {
  const data = await requestJson<{ sources?: Array<IndexSourceStatus | string> }>('/api/live-tv/status', { cache: 'no-store' })
  const sources = (data.sources ?? []).map((entry) => (typeof entry === 'string'
    ? { id: entry, channels: 0, updatedAt: 0 }
    : { id: String(entry.id ?? ''), channels: entry.channels ?? 0, updatedAt: entry.updatedAt ?? 0 }))
    .filter((entry) => entry.id.length > 0)
  return { sourceIds: sources.map((entry) => entry.id), sources }
}

/**
 * Skriver kanaler direkt till en källa i indexet (befintlig `/batch`-endpoint,
 * inte importjobbet) — bara migreringen av gamla, inbäddade listor använder
 * den här. `replace` gäller bara den FÖRSTA chunken; resten läggs till, annars
 * hade chunk 2+ nollat det chunk 1 just skrev.
 */
export async function batchChannels(source: string, channels: BatchChannel[], replace: boolean): Promise<void> {
  const batches = channels.length > 0 ? chunk(channels, BATCH_CHUNK_SIZE) : [[]]
  for (let i = 0; i < batches.length; i += 1) {
    await postJson('/api/live-tv/batch', { source, replace: replace && i === 0, channels: batches[i] })
  }
}

/**
 * Tömmer EN källa ur appens index (`ResetBody { source }` i `live_tv_index.rs`).
 *
 * Anropas när en spellista tas bort: raden försvann ur `lists`, men kanalerna
 * låg kvar i indexet och kom tillbaka i varje `/query` UTAN källa — "alla
 * kanaler" visade fortfarande den borttagna listan, och en ny lista med samma
 * namn ärvde dess innehåll. Utan `source` skulle endpointen tömma HELA indexet
 * (alla källor), så argumentet är obligatoriskt här.
 */
export async function resetSource(source: string): Promise<void> {
  await postJson('/api/live-tv/reset', { source })
}

/**
 * Ber appen komplettera reservlogotyper (`logoFallback`) för en källas
 * kanaler mot iptv-org-registret ("Komplettera"-knappen). Går INTE via
 * `postJson`/`requestJson`: ett fel-svar här bär appens feltext rakt i
 * kroppen (inte JSON), så den läses som text och blir felmeddelandet — annars
 * hade anroparen bara sett "returned 502" utan att veta varför.
 *
 * Avviker medvetet från filens mönster för händelsen: `resetSource` och
 * `batchChannels` sänder INTE `emitIndexChanged()` själva — det gör deras
 * anropare (`live-tv-data.ts` respektive `storage-v2-migration.ts`). Här
 * sänder funktionen den själv, eftersom indexet faktiskt är ändrat så fort
 * svaret kommer — en anropare ska alltså INTE sända den igen.
 */
export async function completeLogos(source: string): Promise<{ matched: number; total: number }> {
  const res = await fetch('/api/live-tv/logo-fallback', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ source }),
  })
  if (!res.ok) {
    const text = await res.text()
    throw new Error(text || `/api/live-tv/logo-fallback returned ${res.status}`)
  }
  const data = (await res.json()) as { matched?: number; total?: number }
  emitIndexChanged()
  return { matched: data.matched ?? 0, total: data.total ?? 0 }
}

export async function startImport(body: {
  source: string
  m3u?: { url: string }
  xtream?: XtreamImportSource
}): Promise<string> {
  const data = await postJson<{ job: string }>('/api/live-tv/import', body)
  return data.job
}

export async function importStatus(job: string): Promise<ImportStatus> {
  const qs = buildQuery({ job })
  return requestJson<ImportStatus>(`/api/live-tv/import/status${qs}`)
}

/** Polls every `pollMs` until the job reaches `done` or `error`, then resolves. */
export async function waitForJob(
  job: string,
  onProgress?: (status: ImportStatus) => void,
  pollMs = 500,
): Promise<ImportStatus> {
  for (;;) {
    const status = await importStatus(job)
    onProgress?.(status)
    if (status.state === 'done' || status.state === 'error') return status
    await new Promise<void>((resolve) => setTimeout(resolve, pollMs))
  }
}

/**
 * Ber appen hämta om EPG:t. Svaret är ett JOBB av samma modell som importen,
 * och dess `result` återanvänder `ImportResult`-formen: `total` är antalet
 * PROGRAM (inte kanaler) och kanalantalet ligger i `groups[0]`. Koppla därför
 * ALDRIG importens framstegs-UI ("Hämtar 12 000 av 17 000 kanaler…") till ett
 * EPG-jobb — samma fält betyder olika saker.
 */
/** "Rensa guidedata": appen tar bort listans sparade guide. Sant om något fanns. */
export async function clearEpg(listId: string): Promise<boolean> {
  const data = await postJson<{ removed?: boolean }>(`/api/live-tv/epg/clear?listId=${encodeURIComponent(listId)}`, {})
  return data.removed === true
}

export async function refreshEpg(
  listId: string,
  urls: string[],
  sources: string[],
  force?: boolean,
  /** Guidehistorik i dygn (tv-settings-store `guideHistoryDays`). Äldre appar ignorerar fältet. */
  historyDays?: number,
): Promise<string> {
  const data = await postJson<{ job: string; busy?: boolean }>('/api/live-tv/epg/refresh', { listId, urls, sources, force, ...(historyDays !== undefined ? { historyDays } : {}), ...epgGuideFlags() })
  if (data.busy) noteBusyEpgJob(data.job)
  return data.job
}

/** Diagnostik per EPG-adress, så som appen ser den efter senaste hämtningen. */
export interface EpgSourceStatus {
  url: string
  channels: number
  programmes: number
  error?: string
  /** Unix-ms. 0 när adressen aldrig hämtats. */
  fetchedAt: number
}

export interface EpgStatus {
  listId: string
  fetchedAt: number | null
  failedAt: number | null
  channels: number
  programmes: number
  urls: EpgSourceStatus[]
}

/**
 * Vad appens EPG-butik innehåller för en lista, per adress. Ersätter pluginets
 * egen XMLTV-cache (`epg/cache.ts`): webviewn laddade tidigare ner samma
 * tablå en gång till bara för att kunna visa "3 kanaler / 812 program" i
 * inställningarna. En saknad butik är inte ett fel utan "inget hämtat än" —
 * appen svarar med nollor, inte 404.
 */
export async function epgStatus(listId: string): Promise<EpgStatus> {
  const qs = buildQuery({ listId })
  const data = await requestJson<Partial<EpgStatus>>(`/api/live-tv/epg/status${qs}`)
  return {
    listId: data.listId ?? listId,
    fetchedAt: data.fetchedAt ?? null,
    failedAt: data.failedAt ?? null,
    channels: data.channels ?? 0,
    programmes: data.programmes ?? 0,
    urls: (data.urls ?? []).map((entry) => ({
      url: entry.url,
      channels: entry.channels ?? 0,
      programmes: entry.programmes ?? 0,
      ...(entry.error ? { error: entry.error } : {}),
      fetchedAt: entry.fetchedAt ?? 0,
    })),
  }
}

export async function epgNow(opts: {
  source?: string
  listId: string
  at?: number
}): Promise<{ at: number; fetchedAt: number | null; items: Record<string, NowNextLater>; sources?: string[] }> {
  // Förskjuten tablå (epg-shift.ts): värden frågas om tidpunkten i SIN tid, svaret flyttas tillbaka.
  const shift = epgShiftMs()
  const at = shift ? (opts.at ?? Date.now()) - shift : opts.at
  const qs = buildQuery({ source: opts.source, listId: opts.listId, at })
  const data = await requestJson<{
    at: number
    fetchedAt?: number | null
    items?: Record<string, Partial<NowNextLater>>
    /** Källorna butiken scopas till (tomt = oscopad eller ingen butik). */
    sources?: string[]
  }>(`/api/live-tv/epg/now${qs}`)
  const items = shiftedNow(data.items, shift)
  // Manuell guidekoppling (epg-link.ts) före förskjutningen per kanal, så att
  // en kopplad kanal med egen förskjutning frågas om på källans nyckel nedan.
  const links = getEpgLinks()
  if (hasEpgLinks(links)) applyNowLinks(items, links)
  // Kanaler med egen förskjutning (epg-shift.ts): bulken svarade för den
  // globala tidpunkten. Fråga om dem på sin egen; går inte det (äldre app
  // utan POST-vägen) flyttas åtminstone tiderna.
  const own = getChannelEpgShifts()
  const ownKeys = Object.keys(own).filter((key) => key in items)
  if (ownKeys.length > 0) {
    try {
      const fixed = await epgNowForKeys({ listId: opts.listId, keys: ownKeys, at: opts.at })
      for (const key of ownKeys) {
        if (fixed.items[key]) items[key] = fixed.items[key]
        else delete items[key]
      }
    } catch {
      for (const key of ownKeys) {
        const extra = own[key] * 60_000
        const value = items[key]
        items[key] = { now: shiftTimes(value.now, extra), next: shiftTimes(value.next, extra), later: shiftTimes(value.later, extra) }
      }
    }
  }
  return { at: data.at + shift, fetchedAt: data.fetchedAt ?? null, items, sources: data.sources ?? [] }
}

/**
 * Nu/Härnäst/Senare för BARA de givna nycklarna (`POST /epg/now`) — samma
 * poster som `epgNow` ger för dem. En nyckel utan program saknas i svaret.
 * Appar före vägen svarar 405/404; anroparen faller då tillbaka på `epgNow`.
 */
export async function epgNowForKeys(opts: {
  listId: string
  keys: string[]
  at?: number
}): Promise<{ at: number; fetchedAt: number | null; items: Record<string, NowNextLater> }> {
  // En fråga per förskjutning (global + kanalens egen, epg-shift.ts).
  const items: Record<string, NowNextLater> = {}
  let at = opts.at ?? Date.now()
  let fetchedAt: number | null = null
  const links = getEpgLinks()
  for (const [shift, keys] of groupKeysByShift(opts.keys)) {
    if (hostKeys(keys, links).length === 0) continue
    const data = await postJson<{
      at: number
      fetchedAt?: number | null
      items?: Record<string, Partial<NowNextLater>>
    }>('/api/live-tv/epg/now', { listId: opts.listId, keys: hostKeys(keys, links), at: atHost(opts.at, shift) })
    Object.assign(items, remapToRequested(keys, shiftedNow(data.items, shift), links))
    if (shift === epgShiftMs() || fetchedAt === null) { at = data.at + shift; fetchedAt = data.fetchedAt ?? null }
  }
  return { at, fetchedAt, items }
}

/** `at` i värdens (oförskjutna) tid; utan förskjutning oförändrat (värden tar då sin egen klocka). */
function atHost(at: number | undefined, shift: number = epgShiftMs()): number | undefined {
  return shift ? (at ?? Date.now()) - shift : at
}

/** Värdens nycklar för de efterfrågade (kopplade till källan, "Ingen guide" bort), utan dubbletter. */
function hostKeys(keys: readonly string[], links: EpgLinks): string[] {
  const out = new Set<string>()
  for (const key of keys) {
    const host = hostKeyFor(key, links)
    if (host !== null) out.add(host)
  }
  return [...out]
}

/** Bulksvaret med kopplingarna pålagda: kopplad kanal får källans post, "Ingen guide" ingen. */
function applyNowLinks(items: Record<string, NowNextLater>, links: EpgLinks): void {
  const original = { ...items }
  for (const key of links.none) delete items[key]
  for (const [key, source] of Object.entries(links.links)) {
    if (original[source]) items[key] = original[source]
    else delete items[key]
  }
}

function shiftedNow(raw: Record<string, Partial<NowNextLater>> | undefined, shift: number): Record<string, NowNextLater> {
  const items: Record<string, NowNextLater> = {}
  for (const [key, value] of Object.entries(raw ?? {})) {
    items[key] = { now: shiftTimes(value.now, shift), next: shiftTimes(value.next, shift), later: shiftTimes(value.later, shift) }
  }
  return items
}

/**
 * Tablåer per kanalnyckel. POST med JSON-kropp, inte querysträng: nyckeln är
 * `namn::url` och BÅDA delarna kan innehålla komma — en kommaseparerad
 * `keys`-parameter hade delat mitt i ett kanalnamn och tyst tappat tablån för
 * just de kanalerna. Chunkas 200 nycklar per anrop och slås ihop.
 */
export async function epgSchedule(
  listId: string,
  keys: string[],
  from: number,
  to: number,
): Promise<Record<string, EpgProgramme[]>> {
  const merged: Record<string, EpgProgramme[]> = {}
  const links = getEpgLinks()
  // Ett fönster per förskjutning (global + kanalens egen, epg-shift.ts); en
  // kopplad kanal frågas på källans nyckel (epg-link.ts).
  for (const [shift, shiftKeys] of groupKeysByShift(keys)) {
    for (const group of chunk(shiftKeys, EPG_SCHEDULE_CHUNK_SIZE)) {
      const asked = hostKeys(group, links)
      if (asked.length === 0) continue
      const data = await postJson<{ items?: Record<string, EpgProgramme[]> }>('/api/live-tv/epg/schedule', {
        listId,
        keys: asked,
        from: from - shift,
        to: to - shift,
      })
      for (const [key, list] of Object.entries(remapToRequested(group, data.items ?? {}, links))) merged[key] = shift ? list.map((p) => shiftTimes(p, shift)) : list
    }
  }
  return merged
}

export async function epgSearch(
  listId: string,
  q: string,
  from: number,
  to: number,
  limit?: number,
  /** Sök även i programbeskrivningen, som helt ord (Bevaka i tablån; app 0.1.640+). */
  opts?: { inDescription?: boolean },
): Promise<{ key: string; programme: EpgProgramme }[]> {
  const shift = epgShiftMs()
  const qs = buildQuery({ listId, q, from: from - shift, to: to - shift, limit, ...(opts?.inDescription ? { desc: 1 } : {}) })
  const data = await requestJson<{ items?: { key: string; programme: EpgProgramme }[] }>(
    `/api/live-tv/epg/search${qs}`,
  )
  // Fönstret följer den globala förskjutningen; en kanal med egen får sina
  // träffars tider flyttade med sin totala (kanterna kan skilja en timme eller två).
  const own = getChannelEpgShifts()
  return linkedHits(data.items ?? [], getEpgLinks()).map((hit) => {
    const total = own[hit.key] ? channelEpgShiftMs(hit.key, own) : shift
    return total ? { ...hit, programme: shiftTimes(hit.programme, total) } : hit
  })
}

/**
 * Sökträffar med guidekopplingarna: en träff på en källa gäller även
 * kanalerna kopplade till den; en kanal med "Ingen guide" eller kopplad
 * till en annan källa tappar sina egna (felmatchade) träffar.
 */
function linkedHits<H extends { key: string }>(hits: H[], links: EpgLinks): H[] {
  if (!hasEpgLinks(links)) return hits
  const bySource = new Map<string, string[]>()
  for (const [key, source] of Object.entries(links.links)) bySource.set(source, [...(bySource.get(source) ?? []), key])
  const out: H[] = []
  for (const hit of hits) {
    if (hostKeyFor(hit.key, links) === hit.key) out.push(hit)
    for (const key of bySource.get(hit.key) ?? []) out.push({ ...hit, key })
  }
  return out
}
