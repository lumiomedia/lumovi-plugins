export type SourceKind = 'subsonic'

export interface MusicSource {
  id: string
  kind: SourceKind
  label: string
  /** Serverns bas-URL, t.ex. http://nas.local:4533 */
  url: string
  user: string
  /**
   * Värdens id för inloggningen (music_proxy.rs). Lösenordet sparas ALDRIG i
   * pluginet: profillagringen synkas och följer med vid enhetsöverföring.
   * Värden håller token + salt i appens datamapp och lägger på dem på vägen ut.
   */
  credentialId: string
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
}

export interface Playlist {
  id: string
  sourceId: string
  title: string
  songCount?: number
  coverId?: string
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
