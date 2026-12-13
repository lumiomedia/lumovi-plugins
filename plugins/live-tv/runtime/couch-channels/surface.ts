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
import { moveGroup, sortGroups, withRawOrder, type GroupOrder } from '../group-order'
import { channelKey, type ListCuration, type LiveTvList } from '../live-tv-data'
import type { IndexChannel } from '../index-client'

export const CHANNELS_PAGE = 100
const REF_CAP = 20_000
/** Kanaler per medlemsgrupp när en ihopslagning bläddras. */
const MERGE_LIMIT = 2_000

export type ChannelsDeps = {
  /** Påslagna spellistor. */
  lists(): LiveTvList[]
  groups(source: string): Promise<{ name: string; count: number }[]>
  /** Källans spellisteordning (indexets gruppsvar är i bokstavsordning). */
  rawOrder(source: string): ReadonlyMap<string, number> | undefined
  /** Landskoden för en grupp (landsfiltret), eller null. */
  countryOf(group: string): string | null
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

/**
 * Spellistans namn för telefonen: användarens eget, annars bara värdnamnet.
 * Aldrig appens vanliga titel, som skiljer två konton hos samma värd åt med
 * Xtream-användarnamnet, och aldrig en råadress.
 */
export function phoneListLabel(list: LiveTvList, all: readonly LiveTvList[]): string {
  const own = list.label?.trim()
  if (own) return own
  const hostOf = (l: LiveTvList) => {
    for (const raw of [l.url, l.source]) {
      if (!raw) continue
      try { const h = new URL(raw).hostname; if (h) return h } catch { /* nästa */ }
    }
    return null
  }
  const host = hostOf(list)
  const index = all.findIndex((l) => l.id === list.id) + 1
  if (!host) return `#${index}`
  const same = all.filter((l) => !l.label?.trim() && hostOf(l) === host)
  return same.length < 2 ? host : `${host} (${same.findIndex((l) => l.id === list.id) + 1})`
}

export function channelsSnapshot(d: ChannelsDeps): CouchChannels | null {
  const all = d.lists()
  if (!all.length) return null
  const s = d.settings()
  return {
    lists: all.map((l) => ({ id: l.id, label: phoneListLabel(l, all) })),
    favouritesOnly: s.favouritesOnly,
    customOrder: s.groupOrder === 'custom',
  }
}

const listById = (d: ChannelsDeps, id: string) => d.lists().find((l) => l.id === id) ?? null
const sourceOf = (l: LiveTvList) => l.source ?? l.url ?? null

type PhoneGroup = CouchChannelGroup & { members: string[]; firstIndex?: number }

/**
 * Grupperna som TV:n visar dem: ihopslagningar under sitt namn (på den
 * tidigaste medlemmens plats), spellistans ordning ur källans registrerade
 * ordning, och dolda markerade. `locked`: telefonen kan inte ändra synligheten
 * (ihopslagning, eller dold av landsfiltret) — det görs på TV:n.
 */
async function curatedGroups(d: ChannelsDeps, list: LiveTvList): Promise<PhoneGroup[]> {
  const source = sourceOf(list)
  if (!source) return []
  const raw = withRawOrder(await d.groups(source), d.rawOrder(source))
  const cur = list.curation
  const hiddenSet = new Set(cur?.hidden ?? [])
  const countries = cur?.countries?.length ? new Set(cur.countries) : null
  const mergeOf = new Map<string, string>()
  for (const m of cur?.merges ?? []) for (const g of m.groups) mergeOf.set(g, m.name)
  const out = new Map<string, PhoneGroup>()
  for (const g of raw) {
    const merged = mergeOf.get(g.name)
    const name = merged ?? g.name
    const entry = out.get(name)
    if (entry) {
      entry.count += g.count
      entry.members.push(g.name)
      if (g.firstIndex !== undefined && (entry.firstIndex === undefined || g.firstIndex < entry.firstIndex)) entry.firstIndex = g.firstIndex
      continue
    }
    const country = merged ? null : d.countryOf(g.name)
    const byCountry = !!countries && country !== null && !countries.has(country)
    const hidden = !merged && (hiddenSet.has(g.name) || byCountry)
    out.set(name, {
      name, count: g.count, hidden, members: [g.name], firstIndex: g.firstIndex,
      ...(merged || (byCountry && !hiddenSet.has(g.name)) ? { locked: true } : {}),
    })
  }
  const s = d.settings()
  return sortGroups([...out.values()], s.groupOrder, s.groupCustomOrder)
}

const publicGroup = ({ name, count, hidden, locked }: PhoneGroup): CouchChannelGroup => ({ name, count, hidden, ...(locked ? { locked } : {}) })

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
      return { groups: (await curatedGroups(d, list)).map(publicGroup) }
    }
    case 'ch-channels': {
      const list = listById(d, q.listId)
      const source = list ? sourceOf(list) : null
      if (!list || !source) return { error: 'no-list' }
      // En ihopslagning finns inte i indexet: medlemmarna hämtas och bläddras här.
      const merge = q.group && !q.q ? list.curation?.merges.find((m) => m.name === q.group) : undefined
      const page = merge
        ? await (async () => {
            const all: IndexChannel[] = []
            for (const g of merge.groups) all.push(...(await d.query({ source, group: g, offset: 0, limit: MERGE_LIMIT })).items)
            return { items: all.slice(q.offset, q.offset + CHANNELS_PAGE), total: all.length }
          })()
        : await d.query({ source, ...(q.group ? { group: q.group } : {}), ...(q.q ? { q: q.q } : {}), offset: q.offset, limit: CHANNELS_PAGE })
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
      const group = (await curatedGroups(d, list)).find((g) => g.name === cmd.group)
      if (!group) return { id: cmd.id, ok: false, error: 'no-group' }
      // Ihopslagningar och landsfiltret ändras på TV:n; nekat kvitto gör att telefonen hämtar om.
      if (group.locked) return { id: cmd.id, ok: false, error: 'locked' }
      const cur: ListCuration = list.curation ?? { hidden: [], merges: [] }
      const rest = cur.hidden.filter((g) => g !== cmd.group)
      d.setCuration(list.id, { ...cur, hidden: cmd.on ? [...rest, cmd.group] : rest })
      return
    }
    case 'ch-group-move': {
      const list = listById(d, cmd.listId)
      if (!list) return { id: cmd.id, ok: false, error: 'no-list' }
      // Som Ordna grupper på TV:n: flytten sker bland grupperna som visas.
      const shown = (await curatedGroups(d, list)).filter((g) => !g.hidden).map((g) => g.name)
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
      // Grannen räknas bland favoriterna telefonen ser (de som hittas i profilens
      // listor), inte i hela listan: en osynlig favorit mellan två synliga
      // hade annars bytt plats i stället.
      const found = new Set((await d.lookup(pins)).map((c) => channelKey(c)))
      const visible = pins.filter((k) => found.has(k))
      const v = visible.indexOf(key)
      const neighbour = v < 0 ? undefined : visible[v + cmd.dir]
      if (!neighbour) return
      const next = [...pins]
      const a = next.indexOf(key)
      const b = next.indexOf(neighbour)
      next[a] = neighbour
      next[b] = key
      d.setPins(next)
      return
    }
  }
}
