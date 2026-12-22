import type { Album, Track } from '../model'

/**
 * WEBDAV-MUSIKENS INDEX — byggs ur värdens fillista (en genomgång av mappen).
 *
 * Utan taggar läses artist, album och spår ur mapparna:
 *   Artist/Album (2021)/01 - Titel.flac,  Artist - Album/01. Titel.mp3,
 *   Artist/Album/CD2/01 Titel.flac,  Samling/Album/01 - Artist - Titel.mp3
 * Taggarna (värden läser dem i bakgrunden) vinner när de finns.
 *
 * Albumets id är mappens sökväg, låtens id filens sökväg. Omslaget är
 * cover/folder/front/album.jpg|png i albummappen; en .lrc med samma namn som
 * låten är dess text.
 */

export interface DavFile {
  path: string
  size?: number
  mtime?: number
}

export interface DavTags {
  title?: string
  artist?: string
  album?: string
  albumArtist?: string
  track?: number
  disc?: number
  year?: number
  durationSec?: number
  genre?: string
  /** Var en bild ligger inuti filen (värden hämtar den); bara att den finns spelar roll här. */
  art?: { offset: number; len: number; mime: string }
}

/** Omslag ur en bild inuti en låt: `art:` + låtens sökväg. */
export const ART_PREFIX = 'art:'

export interface ParsedPath {
  artist: string
  album: string
  title: string
  track?: number
  disc?: number
  year?: number
  /** Samlingens mapp när filen själv bär låtens artist ("01 - Artist - Titel"). */
  albumArtist?: string
}

export const AUDIO_EXTS = ['mp3', 'flac', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav'] as const
const COVER_NAMES = ['cover', 'folder', 'front', 'album']
const IMAGE_EXTS = ['jpg', 'jpeg', 'png', 'webp']

const ext = (path: string): string => {
  const name = path.slice(path.lastIndexOf('/') + 1)
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(i + 1).toLowerCase() : ''
}
const stem = (name: string): string => {
  const i = name.lastIndexOf('.')
  return i > 0 ? name.slice(0, i) : name
}
const dirOf = (path: string): string => path.slice(0, Math.max(0, path.lastIndexOf('/')))
const nameOf = (path: string): string => path.slice(path.lastIndexOf('/') + 1)

export const isAudioPath = (path: string): boolean => (AUDIO_EXTS as readonly string[]).includes(ext(path))

const DISC_DIR = /^(?:cd|disc|disk)\s*(\d{1,2})$/i
const YEAR_SUFFIX = /^(.*?)\s*[([](\d{4})[)\]]\s*$/
const YEAR_PREFIX = /^(\d{4})\s*[-–.]\s*(.+)$/
const DISC_TRACK = /^(\d)[-.](\d{1,3})[\s.]+(.+)$/
const TRACK_FIRST = /^(\d{1,3})(?:\s*[-–.]\s*|\s+)(.+)$/

function splitYear(name: string): { name: string; year?: number } {
  const suffix = YEAR_SUFFIX.exec(name)
  if (suffix) return { name: suffix[1].trim(), year: Number(suffix[2]) }
  const prefix = YEAR_PREFIX.exec(name)
  if (prefix) return { name: prefix[2].trim(), year: Number(prefix[1]) }
  return { name }
}

/** Artist, album, titel och spår ur en sökväg. Ren funktion. */
export function parseTrackPath(path: string): ParsedPath {
  const parts = path.split('/').filter(Boolean)
  const file = stem(parts.pop() ?? '')
  let disc: number | undefined
  if (parts.length && DISC_DIR.test(parts[parts.length - 1])) disc = Number(DISC_DIR.exec(parts.pop()!)![1])
  const albumDir = parts.pop() ?? ''
  const artistDir = parts.pop() ?? ''

  let { name: album, year } = splitYear(albumDir)
  let artist = artistDir
  // "Artist - Album" i en enda mapp.
  const dash = album.split(/\s+[-–]\s+/)
  if (dash.length === 2 && dash[0] && dash[1]) {
    artist = dash[0].trim()
    const inner = splitYear(dash[1].trim())
    album = inner.name
    year = year ?? inner.year
  }

  let title = file
  let track: number | undefined
  const dt = DISC_TRACK.exec(file)
  if (dt) {
    disc = disc ?? Number(dt[1])
    track = Number(dt[2])
    title = dt[3].trim()
  } else {
    const tf = TRACK_FIRST.exec(file)
    if (tf) {
      track = Number(tf[1])
      title = tf[2].trim()
    }
  }
  let albumArtist: string | undefined
  // "01 - Artist - Titel": samlingsskiva, låten bär sin egen artist.
  if (track !== undefined) {
    const inner = title.split(/\s+[-–]\s+/)
    if (inner.length === 2 && inner[0] && inner[1]) {
      albumArtist = artist || undefined
      artist = inner[0].trim()
      title = inner[1].trim()
    }
  }
  const out: ParsedPath = { artist, album, title }
  if (track !== undefined) out.track = track
  if (disc !== undefined) out.disc = disc
  if (year !== undefined) out.year = year
  if (albumArtist) out.albumArtist = albumArtist
  return out
}

export interface WebdavIndex {
  /** Nyast först (efter den nyaste filen i albumet). */
  albums: Album[]
  tracks: Track[]
  tracksOf(albumId: string): Track[]
  album(albumId: string): Album | null
  lyricsFile(trackId: string): string | null
  search(query: string, size: number): { albums: Album[]; tracks: Track[] }
}

const fold = (s: string): string => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

/** Det vanligaste värdet; vid lika vinner det som kom först. */
function mostCommon(values: Array<string | undefined>): string | undefined {
  const count = new Map<string, number>()
  for (const v of values) if (v) count.set(v, (count.get(v) ?? 0) + 1)
  let best: string | undefined
  for (const [v, n] of count) if (best === undefined || n > count.get(best)!) best = v
  return best
}

/** Indexet ur fillistan och de taggar som hunnit läsas. Ren funktion. */
export function buildWebdavIndex(sourceId: string, files: DavFile[], tags: Record<string, DavTags>): WebdavIndex {
  const covers = new Map<string, string>()
  const lrc = new Set<string>()
  for (const file of files) {
    const e = ext(file.path)
    if (e === 'lrc') lrc.add(file.path)
    else if (IMAGE_EXTS.includes(e) && COVER_NAMES.includes(stem(nameOf(file.path)).toLowerCase())) {
      const dir = dirOf(file.path)
      if (!covers.has(dir)) covers.set(dir, file.path)
    }
  }

  interface Row { track: Track; disc: number; mtime: number; year?: number; albumArtist?: string; art: boolean }
  const byAlbum = new Map<string, Row[]>()
  for (const file of files) {
    if (!isAudioPath(file.path)) continue
    const parsed = parseTrackPath(file.path)
    const tag = tags[file.path] ?? {}
    // Skivmappar (CD1/CD2) hör till albummappen ovanför.
    const parent = dirOf(file.path)
    const albumId = DISC_DIR.test(nameOf(parent)) ? dirOf(parent) : parent
    const coverId = covers.get(parent) ?? covers.get(albumId)
    const track: Track = {
      id: file.path,
      sourceId,
      title: tag.title || parsed.title,
      artist: tag.artist || parsed.artist,
      album: tag.album || parsed.album,
      albumId,
    }
    const ext = nameOf(file.path).split('.').pop()?.toLowerCase()
    if (ext) track.suffix = ext
    const durationSec = tag.durationSec
    if (durationSec !== undefined) track.durationSec = durationSec
    if (coverId) track.coverId = coverId
    const genre = tag.genre?.trim()
    if (genre) track.genre = genre
    const n = tag.track ?? parsed.track
    if (n !== undefined) track.track = n
    const rows = byAlbum.get(albumId) ?? []
    rows.push({ track, disc: tag.disc ?? parsed.disc ?? 1, mtime: file.mtime ?? 0, year: tag.year ?? parsed.year, albumArtist: tag.albumArtist || parsed.albumArtist, art: Boolean(tag.art) })
    byAlbum.set(albumId, rows)
  }

  const albums: Album[] = []
  const tracksByAlbum = new Map<string, Track[]>()
  const newest = new Map<string, number>()
  for (const [albumId, rows] of byAlbum) {
    rows.sort((a, b) => a.disc - b.disc || (a.track.track ?? 9999) - (b.track.track ?? 9999) || a.track.title.localeCompare(b.track.title))
    // Ingen omslagsfil i mappen: första låten med en bild inuti lånar ut den till hela albumet.
    if (!rows[0].track.coverId) {
      const withArt = rows.find((r) => r.art)
      if (withArt) for (const r of rows) r.track.coverId = `${ART_PREFIX}${withArt.track.id}`
    }
    const tracks = rows.map((r) => r.track)
    tracksByAlbum.set(albumId, tracks)
    const first = rows[0]
    const total = tracks.reduce((sum, t) => sum + (t.durationSec ?? 0), 0)
    const album: Album = {
      id: albumId,
      sourceId,
      title: first.track.album,
      artist: first.albumArtist || first.track.artist,
      songCount: tracks.length,
    }
    const year = rows.find((r) => r.year !== undefined)?.year
    if (year !== undefined) album.year = year
    // Låtarna bär albumets år: rader som byggs ur låtar (mixarnas låtlista)
    // tappar annars året, och årtiondesraderna försvinner när listan laddats.
    if (year !== undefined) for (const t of tracks) t.year = year
    if (first.track.coverId) album.coverId = first.track.coverId
    const genre = mostCommon(tracks.map((t) => t.genre))
    if (genre) album.genre = genre
    if (genre) for (const t of tracks) if (!t.genre) t.genre = genre
    if (total > 0) album.durationSec = total
    albums.push(album)
    newest.set(albumId, Math.max(...rows.map((r) => r.mtime)))
  }
  albums.sort((a, b) => (newest.get(b.id) ?? 0) - (newest.get(a.id) ?? 0) || a.title.localeCompare(b.title))
  const allTracks = albums.flatMap((a) => tracksByAlbum.get(a.id) ?? [])
  const albumById = new Map(albums.map((a) => [a.id, a]))

  return {
    albums,
    tracks: allTracks,
    tracksOf: (albumId) => tracksByAlbum.get(albumId) ?? [],
    album: (albumId) => albumById.get(albumId) ?? null,
    lyricsFile(trackId) {
      const candidate = `${trackId.slice(0, trackId.lastIndexOf('.'))}.lrc`
      return lrc.has(candidate) ? candidate : null
    },
    search(query, size) {
      const words = fold(query).split(/\s+/).filter(Boolean)
      if (!words.length) return { albums: [], tracks: [] }
      const hit = (text: string) => { const t = fold(text); return words.every((w) => t.includes(w)) }
      return {
        albums: albums.filter((a) => hit(`${a.title} ${a.artist}`)).slice(0, size),
        tracks: allTracks.filter((t) => hit(`${t.title} ${t.artist} ${t.album}`)).slice(0, size),
      }
    },
  }
}
