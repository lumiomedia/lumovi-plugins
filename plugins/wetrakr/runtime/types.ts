/** Samma form som värdens TrackerScrobbleEvent — speglad så att testerna slipper SDK:n. */
export interface ScrobbleEvent {
  action: 'start' | 'pause' | 'stop'
  mediaType: 'movie' | 'episode'
  tmdbId: string | null
  imdbId: string | null
  season: number | null
  episode: number | null
  progress: number
  /** Spelarens periodiska puls — ingen användarhandling. Skickas aldrig till WeTrakr. */
  pulse?: boolean
}

/** En post i en bevakningslista (samma form som värdens RemoteEntry). */
export interface RemoteEntry {
  tmdbId: string
  imdbId: string | null
  title: string
  posterUrl: string | null
}

export interface LocalEntry {
  tmdbId: string
  imdbId?: string | null
  title: string
  posterUrl?: string | null
}

export type WtIds = { tmdb?: number; imdb?: string }

export interface Pagination { page?: number; limit?: number; pageCount?: number; itemCount?: number; /** X-Pagination-Next: markören till nästa kompakta sida. */ next?: string }

export type ApiResult<T> =
  | { ok: true; status: number; data: T; pagination: Pagination | null }
  | { ok: false; status: number; error: string; retryAfter?: number; data?: unknown }
