import type { Album, Artist, MusicSource, Track } from '../model'
import { clientFor, listSources } from '../sources/source-store'
import { withSourceDeadline } from '../sources/deadline'
import type { MusicClient } from '../sources/subsonic'

/**
 * BIBLIOTEKET ÖVER ALLA KÄLLOR (musikens meny, steg 2). Varje källa frågas
 * för sig under 5-sekundersgränsen; en som hänger, faller eller saknar frågan
 * hoppas över och nämns i `missing` — sidan visar resten. En sida åt gången,
 * så Mi Boxen aldrig får tusentals rader på en gång.
 */
export const ALBUM_PAGE = 60
export const SONG_PAGE = 100

/** Var varje källa står: nästa offset, eller 'done' när den är slut (eller
 *  inte kan lista alls). En källa som inte svarade behåller sin plats. */
export type PageCursor = Record<string, number | 'done'>

export interface Page<T> { items: T[]; missing: string[]; more: boolean; next: PageCursor }

/** En artist över alla källor: samma namn är samma artist. */
export interface ArtistEntry { name: string; albumCount?: number; coverId?: string; coverSourceId?: string; refs: Artist[] }

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

type Outcome<T> = { ok: true; items: T[] } | { ok: false; unsupported: boolean }

async function perSource<T>(sources: MusicSource[], ask: (c: MusicClient, s: MusicSource) => Promise<T[]> | undefined): Promise<{ lists: T[][]; missing: string[]; outcomes: Outcome<T>[] }> {
  const outcomes = await Promise.all(sources.map(async (s): Promise<Outcome<T>> => {
    const work = ask(clientFor(s), s)
    if (!work) return { ok: false, unsupported: true }
    try { return { ok: true, items: await withSourceDeadline(work) } } catch { return { ok: false, unsupported: false } }
  }))
  return {
    lists: outcomes.map((o) => (o.ok ? o.items : [])),
    missing: outcomes.flatMap((o, i) => (o.ok ? [] : [sources[i]!.label])),
    outcomes,
  }
}

async function loadPaged<T>(sources: MusicSource[], cursor: PageCursor, size: number, ask: (c: MusicClient, offset: number) => Promise<T[]> | undefined, title: (t: T) => string): Promise<Page<T>> {
  const asked = sources.filter((s) => cursor[s.id] !== 'done')
  const offset = (s: MusicSource) => { const o = cursor[s.id]; return typeof o === 'number' ? o : 0 }
  const { lists, missing, outcomes } = await perSource(asked, (c, s) => ask(c, offset(s)))
  const next: PageCursor = { ...cursor }
  asked.forEach((s, i) => {
    const o = outcomes[i]!
    if (o.ok) next[s.id] = o.items.length < size ? 'done' : offset(s) + o.items.length
    else if (o.unsupported) next[s.id] = 'done'
    else next[s.id] = offset(s)
  })
  return { items: lists.flat().sort((a, b) => byName(title(a), title(b))), missing, more: Object.values(next).some((v) => v !== 'done'), next }
}

export function loadAlbums(sources: MusicSource[], cursor: PageCursor = {}): Promise<Page<Album>> {
  return loadPaged(sources, cursor, ALBUM_PAGE, (c, o) => c.albums?.(o, ALBUM_PAGE), (a) => a.title)
}

export function loadSongs(sources: MusicSource[], cursor: PageCursor = {}): Promise<Page<Track>> {
  return loadPaged(sources, cursor, SONG_PAGE, (c, o) => c.songs?.(o, SONG_PAGE), (t) => t.title)
}

export async function loadArtists(sources: MusicSource[]): Promise<{ items: ArtistEntry[]; missing: string[] }> {
  const { lists, missing } = await perSource(sources, (c) => c.artists?.())
  const byKey = new Map<string, ArtistEntry>()
  for (const a of lists.flat()) {
    const key = a.name.trim().toLowerCase()
    if (!key) continue
    const e = byKey.get(key)
    if (!e) byKey.set(key, { name: a.name.trim(), albumCount: a.albumCount, coverId: a.coverId, coverSourceId: a.coverId ? a.sourceId : undefined, refs: [a] })
    else {
      e.refs.push(a)
      if (a.albumCount !== undefined) e.albumCount = (e.albumCount ?? 0) + a.albumCount
      if (!e.coverId && a.coverId) { e.coverId = a.coverId; e.coverSourceId = a.sourceId }
    }
  }
  return { items: [...byKey.values()].sort((a, b) => byName(a.name, b.name)), missing }
}

/** En artist: albumen ur varje källa den finns i, och topplåtarna. */
export async function loadArtist(entry: ArtistEntry): Promise<{ albums: Album[]; top: Track[] }> {
  const all = listSources()
  const refs = entry.refs.map((r) => ({ r, s: all.find((s) => s.id === r.sourceId) })).filter((x): x is { r: Artist; s: MusicSource } => !!x.s)
  const [albums, top] = await Promise.all([
    Promise.allSettled(refs.map(({ r, s }) => {
      const work = clientFor(s).artistAlbums?.(r.id)
      return work ? withSourceDeadline(work) : Promise.resolve([] as Album[])
    })),
    Promise.allSettled(refs.map(({ s }) => withSourceDeadline(clientFor(s).topSongs(entry.name, 10)))),
  ])
  const ok = <T,>(list: PromiseSettledResult<T[]>[]) => list.flatMap((r) => (r.status === 'fulfilled' ? r.value : []))
  return { albums: ok(albums), top: ok(top).slice(0, 10) }
}
