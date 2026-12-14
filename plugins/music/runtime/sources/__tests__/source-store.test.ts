import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { __fireProfileChanged, __resetScopedStorage, getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import { listSources, onSourcesChanged, removeSource, saveSource, SOURCES_KEY, useSources } from '../source-store'

afterEach(() => __resetScopedStorage())

const NEW = { kind: 'subsonic' as const, label: 'Hemma', url: 'http://nas.local:4533', user: 'jerry' }

describe('source store', () => {
  it('save assigns id and persists', () => {
    const saved = saveSource(NEW)
    expect(saved.id).toMatch(/^src-/)
    expect(listSources()).toEqual([saved])
    expect(JSON.parse(getScopedStorageItem(SOURCES_KEY)!)).toHaveLength(1)
    expect(SOURCES_KEY).toBe('music_sources_v1')
  })

  it('save with an existing id updates in place', () => {
    const a = saveSource(NEW)
    saveSource({ ...a, label: 'NAS' })
    expect(listSources()).toEqual([{ ...a, label: 'NAS' }])
  })

  it('remove forgets', () => {
    const a = saveSource(NEW)
    removeSource(a.id)
    expect(listSources()).toEqual([])
  })

  it('corrupt json yields empty list', () => {
    setScopedStorageItem(SOURCES_KEY, '{not json')
    expect(listSources()).toEqual([])
    setScopedStorageItem(SOURCES_KEY, '[{"id":1}]')
    expect(listSources()).toEqual([])
  })

  it('one bad entry does not take the others with it', () => {
    const good = { id: 'src-a', ...NEW }
    setScopedStorageItem(SOURCES_KEY, JSON.stringify([{ id: 1 }, good, null]))
    expect(listSources()).toEqual([good])
    // Nästa sparning skriver inte över den goda posten.
    saveSource({ ...NEW, label: 'Andra' })
    expect(listSources().map((s) => s.label)).toEqual(['Hemma', 'Andra'])
  })

  it('an entry holding a plaintext password is never kept or written back', () => {
    setScopedStorageItem(SOURCES_KEY, JSON.stringify([{ id: 'old', kind: 'subsonic', label: 'Old', url: 'http://a', user: 'u', password: 'hemligt' }]))
    expect(listSources()).toEqual([])
    saveSource(NEW)
    expect(getScopedStorageItem(SOURCES_KEY)).not.toContain('hemligt')
  })

  it('listeners fire on save and remove', () => {
    const cb = vi.fn()
    const off = onSourcesChanged(cb)
    const a = saveSource(NEW)
    removeSource(a.id)
    off()
    saveSource(NEW)
    expect(cb).toHaveBeenCalledTimes(2)
  })

  it('useSources re-reads after a profile switch', () => {
    saveSource(NEW)
    const { result } = renderHook(() => useSources())
    expect(result.current).toHaveLength(1)
    // Den andra profilens lagring: värden byter vad getScopedStorageItem svarar.
    act(() => {
      setScopedStorageItem(SOURCES_KEY, '[]')
      __fireProfileChanged()
    })
    expect(result.current).toEqual([])
  })

  it('the synced list never carries a device login id', () => {
    saveSource({ ...NEW, credentialId: 'c-device-a' } as never)
    expect(getScopedStorageItem(SOURCES_KEY)).not.toContain('credentialId')
    expect(getScopedStorageItem(SOURCES_KEY)).not.toContain('c-device-a')
  })

  it('a WebDAV folder is an own source too, with the WebDAV client', async () => {
    const { clientFor } = await import('../source-store')
    const saved = saveSource({ id: 'dav-9', kind: 'webdav', label: 'NAS-musik', url: 'https://nas.local/dav/Music', user: 'jerry' })
    expect(listSources()).toEqual([saved])
    expect(clientFor(saved).streamUrl('/a.flac')).toBe('/api/webdav-library/stream?source=dav-9&path=%2Fa.flac')
  })
})
