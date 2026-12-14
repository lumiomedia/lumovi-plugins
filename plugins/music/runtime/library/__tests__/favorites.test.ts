import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage, getScopedStorageItem } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { isFavoriteAlbum, isFavoriteTrack, listFavoriteTracks, toggleFavoriteAlbum, toggleFavoriteTrack, FAVORITES_KEY } from '../favorites'
import type { Track } from '../../model'

let SRC = ''
const t = (id: string, extra: Partial<Track> = {}): Track => ({ id, sourceId: SRC, title: `T${id}`, artist: 'A', album: 'B', ...extra })
const setFavorite = vi.fn(async () => {})

beforeEach(() => {
  __resetScopedStorage()
  SRC = saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas.local', user: 'u' }).id
  setFavorite.mockClear()
  _setClientFactoryForTest(() => ({ setFavorite }) as never)
})
afterEach(() => _setClientFactoryForTest(null))

describe('favourites', () => {
  it('a song the source marks as starred is a favourite until the user removes it', async () => {
    const song = t('1', { starred: true })
    expect(isFavoriteTrack(song)).toBe(true)
    expect(await toggleFavoriteTrack(song)).toBe(false)
    expect(isFavoriteTrack(song)).toBe(false)
    expect(setFavorite).toHaveBeenCalledWith('1', 'track', false)
  })

  it('a hearted song is listed newest first and saved at the source', async () => {
    await toggleFavoriteTrack(t('1'))
    await toggleFavoriteTrack(t('2'))
    expect(listFavoriteTracks().map((x) => x.id)).toEqual(['2', '1'])
    expect(setFavorite).toHaveBeenCalledWith('2', 'track', true)
    await toggleFavoriteTrack(t('1'))
    expect(listFavoriteTracks().map((x) => x.id)).toEqual(['2'])
  })

  it('a source without favourites (or one that fails) still keeps the heart in the app', async () => {
    _setClientFactoryForTest(() => ({ setFavorite: async () => { throw new Error('down') } }) as never)
    expect(await toggleFavoriteTrack(t('9'))).toBe(true)
    expect(isFavoriteTrack(t('9'))).toBe(true)
    _setClientFactoryForTest(() => ({}) as never)
    expect(await toggleFavoriteTrack(t('8'))).toBe(true)
  })

  it('albums have their own hearts', async () => {
    const album = { id: 'al', sourceId: SRC, title: 'K', artist: 'L' }
    expect(isFavoriteAlbum(album)).toBe(false)
    await toggleFavoriteAlbum(album)
    expect(isFavoriteAlbum(album)).toBe(true)
    expect(setFavorite).toHaveBeenCalledWith('al', 'album', true)
  })

  it('stored songs carry no stream hint and no address', async () => {
    await toggleFavoriteTrack(t('1', { stream: '/library/parts/1/file.flac' }))
    expect(getScopedStorageItem(FAVORITES_KEY)).not.toContain('/library/parts')
  })
})
