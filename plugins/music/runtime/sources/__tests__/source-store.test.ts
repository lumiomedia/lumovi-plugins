import { afterEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage, getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import { listSources, onSourcesChanged, removeSource, saveSource, SOURCES_KEY } from '../source-store'

afterEach(() => __resetScopedStorage())

const NEW = { kind: 'subsonic' as const, label: 'Hemma', url: 'http://nas.local:4533', user: 'jerry', password: 'hemligt' }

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

  it('listeners fire on save and remove', () => {
    const cb = vi.fn()
    const off = onSourcesChanged(cb)
    const a = saveSource(NEW)
    removeSource(a.id)
    off()
    saveSource(NEW)
    expect(cb).toHaveBeenCalledTimes(2)
  })
})
