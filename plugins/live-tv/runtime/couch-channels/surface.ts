/**
 * Soffläge: organisera kanaler från telefonen (2026-12-13).
 *
 * Telefonen får aldrig kanalnycklar: en nyckel är `namn::url`, och en
 * Xtream-URL bär kontots inloggning. Varje kanal går ut som `ref`, en kort
 * hash av nyckeln, och tabellen ref → nyckel finns bara här på TV:n. Ett
 * kommando med en ref som TV:n inte känner (appen startades om) kvitteras
 * `stale`, och telefonen hämtar listan igen.
 *
 * Samma rena funktioner som TV:ns egna vyer: gruppordningen (`moveGroup`,
 * `sortGroups`), kurateringen per spellista och favoriterna.
 */
import type { CouchAck, ChannelsCommand, ChannelsQuery, CouchChannelGroup, CouchChannelRow, CouchChannels } from '@/lib/plugin-sdk'
import { moveGroup, sortGroups, type GroupOrder } from '../group-order'
import { hiddenByCuration } from '../list-curation'
import { channelKey, type ListCuration, type LiveTvList } from '../live-tv-data'
import type { IndexChannel } from '../index-client'

export const CHANNELS_PAGE = 100
const REF_CAP = 20_000

export type ChannelsDeps = {
  /** Påslagna spellistor. */
  lists(): LiveTvList[]
  title(list: LiveTvList, all: readonly LiveTvList[]): string
  groups(source: string): Promise<{ name: string; count: number }[]>
  query(opts: { source: string; group?: string; q?: string; offset: number; limit: number }): Promise<{ items: IndexChannel[]; total: number }>
  lookup(keys: string[]): Promise<IndexChannel[]>
  pins(): string[]
  setPins(keys: string[]): void
  hiddenChannels(): string[]
  names(): Record<string, string>
  setChannelHidden(key: string, hidden: boolean): void
  settings(): { favouritesOnly: boolean; groupOrder: GroupOrder; groupCustomOrder: string[] }
  setSettings(patch: Partial<{ favouritesOnly: boolean; groupOrder: GroupOrder; groupCustomOrder: string[] }>): void
  setCuration(listId: string, curation: ListCuration | undefined): void
}

// FNV-1a i två varianter (32 bitar var) → 13–14 tecken i bas 36. Kollisioner
// mellan två kanaler på samma TV är i praktiken uteslutna.
function fnv(s: string, seed: number): number {
  let h = seed >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h >>> 0
}
export function refFor(key: string): string {
  return fnv(key, 0x811c9dc5).toString(36) + fnv(key, 0x9747b28c).toString(36)
}

const refs = new Map<string, string>()
function remember(key: string): string {
  const ref = refFor(key)
  if (!refs.has(ref)) {
    if (refs.size >= REF_CAP) refs.clear()
    refs.set(ref, key)
  }
  return ref
}
export function __resetChannelRefsForTests(): void { refs.clear() }

/** Logotyper bara som vanliga http(s)-adresser utan inloggning i sig. */
function safeLogo(logo: string | null | undefined): string | null {
  if (!logo) return null
  try {
    const u = new URL(logo)
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return null
    if (u.username || u.password) return null
    if (/(^|[?&])(password|pass|token)=/i.test(u.search)) return null
    return u.href
  } catch { return null }
}

export function channelsSnapshot(d: ChannelsDeps): CouchChannels | null {
  const all = d.lists()
  if (!all.length) return null
  const s = d.settings()
  return {
    lists: all.map((l) => ({ id: l.id, label: d.title(l, all) })),
    favouritesOnly: s.favouritesOnly,
    customOrder: s.groupOrder === 'custom',
  }
}

const listById = (d: ChannelsDeps, id: string) => d.lists().find((l) => l.id === id) ?? null
const sourceOf = (l: LiveTvList) => l.source ?? l.url ?? null

/** Grupperna i den ordning TV:n visar dem, med dolda markerade. */
async function orderedGroups(d: ChannelsDeps, list: LiveTvList): Promise<CouchChannelGroup[]> {
  const source = sourceOf(list)
  if (!source) return []
  const raw = await d.groups(source)
  const s = d.settings()
  const hidden = hiddenByCuration(list.curation)
  const sorted = sortGroups(raw.map((g, i) => ({ ...g, firstIndex: i })), s.groupOrder, s.groupCustomOrder)
  return sorted.map((g) => ({ name: g.name, count: g.count, hidden: hidden(g.name) }))
}

function row(c: IndexChannel, pins: Set<string>, hidden: Set<string>, names: Record<string, string>): CouchChannelRow {
  const key = channelKey(c)
  return {
    ref: remember(key),
    name: names[key] ?? c.name,
    logo: safeLogo(c.logo),
    group: c.group ?? '',
    fav: pins.has(key),
    hidden: hidden.has(key),
  }
}

export async function answerChannelsQuery(q: ChannelsQuery, d: ChannelsDeps): Promise<unknown> {
  switch (q.type) {
    case 'ch-groups': {
      const list = listById(d, q.listId)
      if (!list) return { error: 'no-list' }
      return { groups: await orderedGroups(d, list) }
    }
    case 'ch-channels': {
      const list = listById(d, q.listId)
      const source = list ? sourceOf(list) : null
      if (!list || !source) return { error: 'no-list' }
      const page = await d.query({ source, ...(q.group ? { group: q.group } : {}), ...(q.q ? { q: q.q } : {}), offset: q.offset, limit: CHANNELS_PAGE })
      const pins = new Set(d.pins())
      const hidden = new Set(d.hiddenChannels())
      const names = d.names()
      return { items: page.items.map((c) => row(c, pins, hidden, names)), total: page.total }
    }
    case 'ch-favs': {
      const keys = d.pins()
      if (!keys.length) return { items: [], total: 0 }
      const found = new Map((await d.lookup(keys)).map((c) => [channelKey(c), c]))
      const pins = new Set(keys)
      const hidden = new Set(d.hiddenChannels())
      const names = d.names()
      const items = keys.flatMap((k) => { const c = found.get(k); return c ? [row(c, pins, hidden, names)] : [] })
      return { items, total: items.length }
    }
  }
}

export async function runChannelsCommand(cmd: ChannelsCommand, d: ChannelsDeps): Promise<CouchAck | void> {
  switch (cmd.type) {
    case 'ch-favs-only':
      d.setSettings({ favouritesOnly: cmd.on })
      return
    case 'ch-group-order-reset':
      d.setSettings({ groupCustomOrder: [], groupOrder: 'playlist' })
      return
    case 'ch-group-hidden': {
      const list = listById(d, cmd.listId)
      if (!list) return { id: cmd.id, ok: false, error: 'no-list' }
      const cur: ListCuration = list.curation ?? { hidden: [], merges: [] }
      const rest = cur.hidden.filter((g) => g !== cmd.group)
      d.setCuration(list.id, { ...cur, hidden: cmd.on ? [...rest, cmd.group] : rest })
      return
    }
    case 'ch-group-move': {
      const list = listById(d, cmd.listId)
      if (!list) return { id: cmd.id, ok: false, error: 'no-list' }
      // Som Ordna grupper på TV:n: flytten sker bland grupperna som visas.
      const shown = (await orderedGroups(d, list)).filter((g) => !g.hidden).map((g) => g.name)
      if (!shown.includes(cmd.group)) return { id: cmd.id, ok: false, error: 'no-group' }
      d.setSettings({ groupCustomOrder: moveGroup(shown, cmd.group, cmd.dir), groupOrder: 'custom' })
      return
    }
    case 'ch-fav':
    case 'ch-hidden':
    case 'ch-fav-move': {
      const key = refs.get(cmd.ref)
      if (!key) return { id: cmd.id, ok: false, error: 'stale' }
      if (cmd.type === 'ch-hidden') { d.setChannelHidden(key, cmd.on); return }
      const pins = d.pins()
      if (cmd.type === 'ch-fav') {
        const rest = pins.filter((k) => k !== key)
        d.setPins(cmd.on ? [...rest, key] : rest)
        return
      }
      const i = pins.indexOf(key)
      const j = i + cmd.dir
      if (i < 0 || j < 0 || j >= pins.length) return
      const next = [...pins]
      next.splice(i, 1)
      next.splice(j, 0, key)
      d.setPins(next)
      return
    }
  }
}
