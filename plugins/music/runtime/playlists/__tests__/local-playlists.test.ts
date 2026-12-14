import { beforeEach, describe, expect, it } from 'vitest'
import { __resetScopedStorage, getScopedStorageItem } from '@/lib/plugin-sdk'
import type { Track } from '../../model'
import { LOCAL_SOURCE_ID, LOCAL_PLAYLISTS_KEY, asPlaylist, getLocalPlaylist, listLocalPlaylists, removeLocalPlaylist, saveLocalPlaylist } from '../local-playlists'

const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: 'src-1', title: `T${id}`, artist: 'A', album: 'B', durationSec: 100, coverId: `c${id}`, ...extra })

beforeEach(() => __resetScopedStorage())

describe("Lumovi's own playlists (made by an import)", () => {
  it('a saved playlist can be listed and read back, newest first', () => {
    const a = saveLocalPlaylist({ title: 'Road trip', tracks: [t('1'), t('2')], origin: 'spotify' })
    const b = saveLocalPlaylist({ title: 'Focus', tracks: [t('3')] })
    expect(listLocalPlaylists().map((p) => p.title)).toEqual(['Focus', 'Road trip'])
    expect(getLocalPlaylist(a)!.tracks.map((x) => x.id)).toEqual(['1', '2'])
    expect(getLocalPlaylist(b)!.origin).toBeUndefined()
    expect(a).not.toBe(b)
  })

  it('keeps a song’s stream hint (Plex part key) so it plays without a lookup', () => {
    const id = saveLocalPlaylist({ title: 'Plex', tracks: [t('9', { stream: '/library/parts/1/file.flac' })] })
    expect(getLocalPlaylist(id)!.tracks[0].stream).toBe('/library/parts/1/file.flac')
  })

  it('shows up as a playlist of the local source, with the cover of its first song', () => {
    const id = saveLocalPlaylist({ title: 'Road trip', tracks: [t('1'), t('2', { sourceId: 'src-2' })] })
    expect(asPlaylist(getLocalPlaylist(id)!)).toEqual({ id, sourceId: LOCAL_SOURCE_ID, title: 'Road trip', songCount: 2, coverId: 'c1', coverSourceId: 'src-1' })
  })

  it('removing one leaves the others', () => {
    const a = saveLocalPlaylist({ title: 'A', tracks: [t('1')] })
    saveLocalPlaylist({ title: 'B', tracks: [t('2')] })
    removeLocalPlaylist(a)
    expect(listLocalPlaylists().map((p) => p.title)).toEqual(['B'])
    expect(getLocalPlaylist(a)).toBeNull()
  })

  it('only what a song reference needs is stored — never an address or a login', () => {
    saveLocalPlaylist({ title: 'A', tracks: [{ ...t('1'), streamUrl: 'http://nas/rest/stream?u=jerry&t=tok', secret: 'x' } as unknown as Track] })
    const raw = getScopedStorageItem(LOCAL_PLAYLISTS_KEY)!
    expect(raw).not.toContain('tok')
    expect(raw).not.toContain('secret')
    expect(Object.keys(JSON.parse(raw)[0].tracks[0]).sort()).toEqual(['album', 'artist', 'coverId', 'durationSec', 'id', 'sourceId', 'title'])
  })

  it('an empty title gets a name, and an empty playlist is not saved', () => {
    expect(getLocalPlaylist(saveLocalPlaylist({ title: '   ', tracks: [t('1')] }))!.title).toBe('Playlist')
    expect(saveLocalPlaylist({ title: 'Nothing', tracks: [] })).toBe('')
    expect(listLocalPlaylists().length).toBe(1)
  })

  it('damaged storage reads as no playlists', () => {
    __resetScopedStorage()
    expect(listLocalPlaylists()).toEqual([])
  })
})
