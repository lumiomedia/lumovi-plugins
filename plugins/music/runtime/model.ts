/**
 * `subsonic`: egen källa (Navidrome m.fl.), sparad i musikens lista.
 * `webdav`: egen källa, en mapp på en WebDAV-server (inloggningen hos värden,
 * id:t är värdens).
 * `local`: egen källa, en mapp på enheten (`url` är sökvägen).
 * `jellyfin` | `emby` | `plex`: kopplad källa, härledd ur media-pluginets
 * inloggning (sources/linked-sources.ts) — id:t är samma som sorten.
 */
export type SourceKind = 'subsonic' | 'webdav' | 'local' | 'jellyfin' | 'emby' | 'plex'

export interface MusicSource {
  id: string
  kind: SourceKind
  label: string
  /** Serverns bas-URL, t.ex. http://nas.local:4533 */
  url: string
  user: string
  // Inget lösenord och inget inloggnings-id: värden (music_proxy.rs) håller
  // token + salt per ENHET under källans id, i appens datamapp. Listan här
  // synkas och följer med vid enhetsöverföring — en annan enhet loggar in själv.
}

export interface Track {
  id: string
  sourceId: string
  title: string
  artist: string
  album: string
  albumId?: string
  durationSec?: number
  coverId?: string
  track?: number
  /**
   * Källans egen ledtråd till strömmen (ogenomskinlig), t.ex. Plex part-nyckel.
   * Följer med låten i kön så uppspelningen inte behöver slå upp den igen.
   */
  stream?: string
  /** Filändelsen (flac, mp3 …) när källan vet den: nedladdningen får rätt filtyp. */
  suffix?: string
  year?: number
  genre?: string
  /** Favorit hos källan (Subsonic `starred`, Jellyfin `IsFavorite`). Appens eget val går före (favorites.ts). */
  starred?: boolean
  /** Källans spelräknare. Appen räknar också själv (play-stats.ts). */
  playCount?: number
  /** Bara i kön: användaren lade själv till låten (Lägg i kö / Spela härnäst), player/queue.ts. */
  queued?: boolean
  bitDepth?: number
  /** Hz, t.ex. 44100. */
  sampleRate?: number
  /** kbit/s. */
  bitRate?: number
  sizeBytes?: number
}

export interface Album {
  id: string
  sourceId: string
  title: string
  artist: string
  year?: number
  coverId?: string
  songCount?: number
  durationSec?: number
  genre?: string
  starred?: boolean
}

/** En artist i en källa (musikens bibliotek, steg 2). WebDAV/lokal mapp: id = namnet. */
export interface Artist {
  id: string
  sourceId: string
  name: string
  coverId?: string
  albumCount?: number
}

export interface Playlist {
  id: string
  sourceId: string
  title: string
  songCount?: number
  coverId?: string
  /** Källan omslaget hämtas från, när den inte är spellistans egen (Lumovis egna spellistor). */
  coverSourceId?: string
}

export type SourceErrorKind = 'auth' | 'unreachable' | 'server'

/**
 * Fel från en källa. Meddelandet är alltid på engelska och bär ALDRIG URL,
 * användarnamn, token eller salt — det kan hamna i en toast eller en logg.
 */
export class SourceError extends Error {
  readonly kind: SourceErrorKind
  constructor(kind: SourceErrorKind, message: string) {
    super(message)
    this.name = 'SourceError'
    this.kind = kind
  }
}
