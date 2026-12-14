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

export interface Page<T> { items: T[]; missing: string[]; more: boolean }

/** En artist över alla källor: samma namn är samma artist. */
export interface ArtistEntry { name: string; albumCount?: number; coverId?: string; coverSourceId?: string; refs: Artist[] }

const byName = (a: string, b: string) => a.localeCompare(b, undefined, { sensitivity: 'base' })

async function perSource<T>(sources: MusicSource[], ask: (c: MusicClient) => Promise<T[]> | undefined): Promise<{ lists: T[][]; missing: string[] }> {
  const settled = await Promise.allSettled(sources.map((s) => {
    const work = ask(clientFor(s))
    return work ? withSourceDeadline(work) : Promise.reject(new Error('unsupported'))
  }))
  return {
    lists: settled.map((r) => (r.status === 'fulfilled' ? r.value : [])),
    missing: settled.flatMap((r, i) => (r.status === 'rejected' ? [sources[i]!.label] : [])),
  }
}

export async function loadAlbums(sources: MusicSource[], page: number): Promise<Page<Album>> {
  const { lists, missing } = await perSource(sources, (c) => c.albums?.(page * ALBUM_PAGE, ALBUM_PAGE))
  return { items: lists.flat().sort((a, b) => byName(a.title, b.title)), missing, more: lists.some((l) => l.length >= ALBUM_PAGE) }
}

export async function loadSongs(sources: MusicSource[], page: number): Promise<Page<Track>> {
  const { lists, missing } = await perSource(sources, (c) => c.songs?.(page * SONG_PAGE, SONG_PAGE))
  return { items: lists.flat().sort((a, b) => byName(a.title, b.title)), missing, more: lists.some((l) => l.length >= SONG_PAGE) }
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
