import { beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { setWebdavTagsOn, _resetWebdavForTest } from '../webdav'
import { createLocalClient, localEndpoints } from '../local'
import type { MusicSource } from '../../model'

const SRC: MusicSource = { id: 'loc-1', kind: 'local', label: 'Musik', url: '/storage/emulated/0/Music/', user: '' }

beforeEach(() => { __resetScopedStorage(); _resetWebdavForTest() })

function host(files: unknown[], tags: Record<string, unknown> = {}) {
  return vi.fn(async (url: string) => {
    if (url.startsWith('/api/local-music/files')) return { ok: true, status: 200, json: async () => ({ files }) }
    if (url.startsWith('/api/local-music/tags')) return { ok: true, status: 200, json: async () => ({ tags, pending: 0, total: files.length }) }
    return { ok: false, status: 404, json: async () => ({}) }
  }) as unknown as typeof fetch
}

describe('local music folder', () => {
  it('reads the folder through the app, with paths relative to it', () => {
    const ep = localEndpoints(SRC.url)
    expect(ep.files).toBe('/api/local-music/files?folder=%2Fstorage%2Femulated%2F0%2FMusic')
    expect(ep.tags).toBe('/api/local-music/tags?folder=%2Fstorage%2Femulated%2F0%2FMusic')
    expect(ep.stream('/Robyn/Honey/01 - Missing U.flac')).toBe('/api/local-files/stream?path=%2Fstorage%2Femulated%2F0%2FMusic%2FRobyn%2FHoney%2F01+-+Missing+U.flac&folder=%2Fstorage%2Femulated%2F0%2FMusic')
    expect(ep.art('/Robyn/Honey/01 - Missing U.flac')).toBe('/api/local-music/art?path=%2Fstorage%2Femulated%2F0%2FMusic%2FRobyn%2FHoney%2F01+-+Missing+U.flac&folder=%2Fstorage%2Femulated%2F0%2FMusic')
    expect(ep.tagsAlways).toBe(true)
  })

  it('builds albums from the folder, and tags are read even with WebDAV tag reading off', async () => {
    setWebdavTagsOn(false)
    const fetch = host(
      [{ path: '/Robyn/Honey (2018)/01 - Missing U.flac', size: 1, mtime: 2 }, { path: '/Robyn/Honey (2018)/cover.jpg', size: 1, mtime: 2 }],
      { '/Robyn/Honey (2018)/01 - Missing U.flac': { title: 'Missing U', durationSec: 297 } },
    )
    const c = createLocalClient(SRC, { fetch, pollMs: 0 })
    const albums = await c.newestAlbums()
    expect(albums.map((a) => [a.title, a.artist, a.year])).toEqual([['Honey', 'Robyn', 2018]])
    const { tracks } = await c.album(albums[0]!.id)
    expect(tracks[0]).toMatchObject({ title: 'Missing U', durationSec: 297, suffix: 'flac' })
    expect(c.coverUrl(albums[0]!.coverId!, 300)).toContain('cover.jpg')
  })

  it('a folder that is gone says so', async () => {
    const fetch = vi.fn(async () => ({ ok: false, status: 404, json: async () => ({ error: 'folder_missing' }) })) as unknown as typeof globalThis.fetch
    await expect(createLocalClient(SRC, { fetch, pollMs: 0 }).ping()).rejects.toMatchObject({ kind: 'unreachable' })
  })
})
