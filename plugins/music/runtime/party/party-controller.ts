/**
 * Festläget på TV:n. Gästerna föreslår låtar från telefonen (värdens
 * `couch/partyroom`, 3012); här bor TV:ns halva:
 *
 * - TV:ns ström (`/api/party/events`) hålls öppen så länge festen är öppen —
 *   OCKSÅ när festsidan inte visas. Utan ström i 90 s stänger värden rummet.
 * - En gästs sökning besvaras med musikkällornas låtar. Gästen får bara titel,
 *   artist och album; låtnyckeln (`källa:id`) stannar här, och låten själv i
 *   `known` så att ett godkännande kan läggas i kön.
 * - Godkänt förslag läggs sist i kön och märks med gästens namn.
 * - Det som spelas och kön skickas till gästerna när de ändras.
 *
 * Inga omslag eller adresser lämnar TV:n: musikens adresser bär källans
 * inloggning.
 */
import { useSyncExternalStore } from 'react'
import type { Track } from '../model'
import { clientFor, listSources } from '../sources/source-store'
import { getPlayerSnapshot, musicPlayer, onPlayerChanged } from '../player/engine'

export interface PartyGuest { id: string; name: string; color: string }
export interface PartyHostItem { key: string; title: string; artist: string; album?: string | null; durationSec?: number | null }
export interface PartyPending { id: string; by: PartyGuest; item: PartyHostItem }
export interface PartyHostFrame {
  code: string
  status: 'open' | 'ended'
  title: string | null
  guests: PartyGuest[]
  searches: Array<{ requestId: string; by: PartyGuest; query: string }>
  pending: PartyPending[]
}

export interface PartyState {
  open: boolean
  code: string | null
  title: string | null
  frame: PartyHostFrame | null
  autoApprove: boolean
  /** Rummet kunde inte öppnas. Felets sort, aldrig en adress. */
  error: 'open-failed' | null
}

const MAX_RESULTS = 20
/** Låtar som TV:n har visat för gäster (de senaste); äldre förslag kan inte längre spelas. */
const MAX_KNOWN = 600
const PLAYING_DEBOUNCE_MS = 250

interface PartyIo {
  fetch: typeof fetch
  /** Öppnar TV:ns ström och lämnar ramarna till `onFrame`. Returnerar stopp. */
  connect(url: string, onFrame: (frame: PartyHostFrame) => void, onGone: () => void): () => void
}

function connectEventSource(url: string, onFrame: (f: PartyHostFrame) => void, onGone: () => void): () => void {
  const es = new EventSource(url)
  es.addEventListener('view', (e) => {
    try { onFrame(JSON.parse((e as MessageEvent<string>).data) as PartyHostFrame) } catch { /* trasig ram */ }
  })
  // EventSource försöker själv igen; ett stängt rum (404) märks på att festen
  // inte längre finns i `/api/party/state`.
  es.onerror = () => { if (es.readyState === EventSource.CLOSED) onGone() }
  return () => es.close()
}

const defaultIo: PartyIo = { fetch: (...a) => fetch(...a), connect: connectEventSource }
let io: PartyIo = defaultIo

let state: PartyState = { open: false, code: null, title: null, frame: null, autoApprove: false, error: null }
const listeners = new Set<() => void>()
let stopStream: (() => void) | null = null
let stopPlaying: (() => void) | null = null
let playingTimer: ReturnType<typeof setTimeout> | null = null
let lastPlaying = ''
const answered = new Set<string>()
const deciding = new Set<string>()
const known = new Map<string, Track>()
/** Låtnyckel -> gästens namn, för "av Sam" i kön. */
const addedBy = new Map<string, string>()

const keyOf = (t: Track) => `${t.sourceId}:${t.id}`

function set(patch: Partial<PartyState>): void {
  state = { ...state, ...patch }
  for (const l of listeners) l()
}

async function post(url: string, body: unknown): Promise<Response | null> {
  try {
    return await io.fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) })
  } catch { return null }
}

function remember(t: Track): void {
  const k = keyOf(t)
  known.delete(k)
  known.set(k, t)
  while (known.size > MAX_KNOWN) known.delete(known.keys().next().value as string)
}

function interleave<T>(lists: T[][]): T[] {
  const out: T[] = []
  for (let i = 0; lists.some((l) => i < l.length); i++) for (const l of lists) if (i < l.length) out.push(l[i])
  return out
}

async function answer(requestId: string, query: string): Promise<void> {
  const per = await Promise.allSettled(listSources().map((s) => clientFor(s).search(query, MAX_RESULTS)))
  const tracks = interleave(per.map((p) => (p.status === 'fulfilled' ? p.value.tracks : []))).slice(0, MAX_RESULTS)
  tracks.forEach(remember)
  const items: PartyHostItem[] = tracks.map((t) => ({
    key: keyOf(t), title: t.title.slice(0, 200) || '—', artist: (t.artist ?? '').slice(0, 200), album: t.album ? t.album.slice(0, 200) : null, durationSec: t.durationSec ?? null,
  }))
  await post('/api/party/answer', { requestId, items })
}

/** Godkänn eller neka ett förslag. En låt TV:n inte känner igen nekas. */
export async function decide(p: PartyPending, accept: boolean): Promise<void> {
  if (deciding.has(p.id)) return
  deciding.add(p.id)
  const track = known.get(p.item.key)
  const yes = accept && !!track
  if (yes && track) {
    addedBy.set(keyOf(track), p.by.name)
    musicPlayer.dispatch({ type: 'enqueue', track })
  }
  await post('/api/party/decide', { id: p.id, accept: yes })
  schedulePlaying()
}

function onFrame(frame: PartyHostFrame): void {
  if (frame.status === 'ended') { teardown(); return }
  set({ frame, code: frame.code, title: frame.title })
  for (const s of frame.searches) {
    if (answered.has(s.requestId)) continue
    answered.add(s.requestId)
    void answer(s.requestId, s.query)
  }
  if (state.autoApprove) for (const p of frame.pending) void decide(p, true)
}

function playingBody(): string {
  const q = getPlayerSnapshot().queue
  const tr = (t: Track) => ({ title: t.title.slice(0, 200) || '—', artist: (t.artist ?? '').slice(0, 200), addedBy: addedBy.get(keyOf(t))?.slice(0, 40) ?? null })
  return JSON.stringify({ now: q.current ? tr(q.current) : null, queue: q.upNext.slice(0, 50).map(tr) })
}

function schedulePlaying(): void {
  if (!state.open) return
  if (playingTimer) clearTimeout(playingTimer)
  playingTimer = setTimeout(() => {
    playingTimer = null
    const body = playingBody()
    if (body === lastPlaying || !state.open) return
    lastPlaying = body
    void post('/api/party/playing', JSON.parse(body))
  }, PLAYING_DEBOUNCE_MS)
}

function attach(code: string, title: string | null): void {
  stopStream?.()
  stopPlaying?.()
  set({ open: true, code, title, error: null })
  stopStream = io.connect('/api/party/events', onFrame, () => { void resumeParty() })
  stopPlaying = onPlayerChanged(schedulePlaying)
  lastPlaying = ''
  schedulePlaying()
}

function teardown(): void {
  stopStream?.(); stopStream = null
  stopPlaying?.(); stopPlaying = null
  if (playingTimer) { clearTimeout(playingTimer); playingTimer = null }
  answered.clear()
  deciding.clear()
  set({ open: false, code: null, title: null, frame: null })
}

export async function openParty(title?: string): Promise<boolean> {
  set({ error: null })
  const res = await post('/api/party/room', title ? { title } : {})
  const data = res && res.ok ? ((await res.json().catch(() => null)) as { code?: unknown } | null) : null
  if (!data || typeof data.code !== 'string') { set({ error: 'open-failed' }); return false }
  attach(data.code, title?.trim() || null)
  return true
}

export async function closeParty(): Promise<void> {
  const code = state.code
  teardown()
  try { await io.fetch(`/api/party/room${code ? `?code=${encodeURIComponent(code)}` : ''}`, { method: 'DELETE' }) } catch { /* värden stänger själv efter 90 s */ }
}

/** Pluginet startar (eller strömmen tappades): en öppen fest tas upp igen. */
export async function resumeParty(): Promise<void> {
  try {
    const res = await io.fetch('/api/party/state')
    const data = res.ok ? ((await res.json()) as { open?: boolean; code?: string; title?: string | null }) : null
    if (data?.open && typeof data.code === 'string') attach(data.code, data.title ?? null)
    else if (state.open) teardown()
  } catch { /* äldre värd eller ingen server: ingen fest */ }
}

export function setAutoApprove(on: boolean): void {
  set({ autoApprove: on })
  if (on && state.frame) for (const p of state.frame.pending) void decide(p, true)
}

export function getPartyState(): PartyState { return state }

function subscribe(l: () => void): () => void { listeners.add(l); return () => { listeners.delete(l) } }

export function useParty(): PartyState { return useSyncExternalStore(subscribe, getPartyState, getPartyState) }

// ---- tester ----------------------------------------------------------------

export function _setPartyIoForTest(next: { fetch: typeof fetch; connect(url: string): () => void } | null): void {
  io = next ? { fetch: next.fetch, connect: (url) => next.connect(url) } : defaultIo
}
export function _emitHostFrameForTest(frame: unknown): void { onFrame(frame as PartyHostFrame) }
export function _resetPartyForTest(): void {
  teardown()
  known.clear()
  addedBy.clear()
  lastPlaying = ''
  state = { open: false, code: null, title: null, frame: null, autoApprove: false, error: null }
}
