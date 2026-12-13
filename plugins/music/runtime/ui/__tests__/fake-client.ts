import { vi } from 'vitest'
import type { SubsonicClient } from '../../sources/subsonic'
import type { Album, Playlist, Track } from '../../model'

export const album = (id: string, extra: Partial<Album> = {}): Album => ({ id, sourceId: 'src-1', title: `Album ${id}`, artist: 'Lina Holm', year: 2024, coverId: `al-${id}`, songCount: 3, durationSec: 600, ...extra })
export const track = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: 'src-1', title: `Song ${id}`, artist: 'Lina Holm', album: 'Kvällsljus', albumId: 'a1', durationSec: 198, coverId: 'al-a1', track: Number(id), ...extra })
export const playlist = (id: string, extra: Partial<Playlist> = {}): Playlist => ({ id, sourceId: 'src-1', title: `List ${id}`, songCount: 30, ...extra })

export function fakeClient(over: Partial<SubsonicClient> = {}): SubsonicClient {
  return {
    ping: vi.fn(async () => ({ songCount: 4812 })),
    newestAlbums: vi.fn(async () => [album('a1'), album('a2')]),
    recentAlbums: vi.fn(async () => []),
    album: vi.fn(async (id: string) => ({ album: album(id), tracks: [track('1'), track('2'), track('3')] })),
    playlists: vi.fn(async () => [playlist('p1')]),
    playlist: vi.fn(async (id: string) => ({ playlist: playlist(id), tracks: [track('1')] })),
    search: vi.fn(async () => ({ albums: [], tracks: [] })),
    streamUrl: (id: string) => `http://x/rest/stream?id=${id}`,
    coverUrl: (id: string, size?: number) => `http://x/rest/getCoverArt?id=${id}${size ? `&size=${size}` : ''}`,
    lyrics: vi.fn(async () => null),
    similar: vi.fn(async () => []),
    topSongs: vi.fn(async () => []),
    randomSongs: vi.fn(async () => []),
    scrobble: vi.fn(async () => {}),
    ...over,
  }
}
