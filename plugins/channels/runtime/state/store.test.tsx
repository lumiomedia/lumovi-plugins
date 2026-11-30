import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook, waitFor } from '@testing-library/react'

const storage = new Map<string, unknown>()
let failWrites = 0
let libraryStatus: unknown = { total: 3, sources: [{ lastFullSync: 100, lastDeltaSync: null }] }
const sdk = {
  queryLibrary: async (_q: unknown): Promise<{ items: unknown[] }> => ({ items: [] }),
  movieWatchlist: (): unknown[] => [],
  idle: (): Promise<void> => Promise.resolve(),
  lang: 'sv',
  profileListeners: [] as Array<() => void>,
  kids: false,
  kidsGate: null as Promise<void> | null,
  kidsAllowed: vi.fn(async (items: Array<{ type: string; id: number }>) => {
    if (sdk.kidsGate) await sdk.kidsGate
    // Godkänt: id under 100 (t.ex. "Mommy" har 500 och är för gammal).
    return new Map(items.map((i) => [`${i.type}:${i.id}`, i.id < 100] as const))
  }),
}
vi.mock('@/lib/plugin-sdk', () => ({
  readPluginJson: (_id: string, key: string, fallback: unknown) => storage.get(key) ?? fallback,
  removePluginStorageItem: (_id: string, key: string) => { storage.delete(key) },
  writePluginJson: (_id: string, key: string, value: unknown) => { if (failWrites > 0) { failWrites -= 1; throw new Error('lagring full') } storage.set(key, value) },
  onPluginStorageChanged: () => () => {},
  queryLibrary: (q: unknown) => sdk.queryLibrary(q),
  getMovieWatchlist: () => sdk.movieWatchlist(),
  getWatchlist: () => [],
  fetchLibraryStatus: async () => libraryStatus,
  waitForStartIdle: () => sdk.idle(),
  readStoredLang: () => sdk.lang,
  onProfileChanged: (fn: () => void) => { sdk.profileListeners.push(fn); return () => {} },
  channelResolveLibraryPlayback: async () => null,
  channelResolveTitleStream: async () => null,
  hasChannelHost: () => true,
  isKidsProfileActive: () => sdk.kids,
  onKidsSettingsChanged: () => () => {},
  kidsAllowedTitles: (items: Array<{ type: string; id: number }>) => sdk.kidsAllowed(items),
}))

import { deleteChannel, loadPoolCached, restoreDefaultChannels, saveChannel, seedDefaultChannels, useChannelClock, useChannelPool } from './store'
import { ChannelsBootstrap } from '../ui/bootstrap'
import { render } from '@testing-library/react'
import { prunePoolCaches, readChannels, resetSourceSignatures, retireCloudSource, sourceSignatures } from '../host'
import { createChannel, emptyDraft } from '../model/channel'
import { __resetKidsForTests } from '../kids'

beforeEach(() => { sdk.kids = false; sdk.kidsGate = null; sdk.kidsAllowed.mockClear(); __resetKidsForTests(); vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) }))); sdk.idle = () => Promise.resolve(); sdk.lang = 'sv'; sdk.profileListeners = []; sdk.queryLibrary = async () => ({ items: [] }); sdk.movieWatchlist = () => []; failWrites = 0; resetSourceSignatures(); storage.clear(); libraryStatus = { total: 3, sources: [{ lastFullSync: 100, lastDeltaSync: null }] } })

describe('kanallagret', () => {
  it('sparar, ersätter och tar bort kanaler', () => {
    const a = createChannel({ ...emptyDraft(), name: 'A' }, [], 1, () => 0.1)
    saveChannel(a)
    saveChannel({ ...a, name: 'A2' })
    expect(readChannels().map((c) => c.name)).toEqual(['A2'])
    deleteChannel(a.id)
    expect(readChannels()).toEqual([])
  })

  it('poolen räknas om bara när signaturen ändras', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    const queryLibrary = vi.fn(async () => ({ items: [{ key: 'm', kind: 'movie', tmdbId: 1, title: 'X', year: 2000, genres: [], runtimeMin: 90 }] }))
    const deps = { queryLibrary, getMovieWatchlist: () => [], getWatchlist: () => [], fetchSeasons: async () => [], meta: { get: () => null, ensure: async () => {} } }
    await loadPoolCached(ch, deps as never)
    await loadPoolCached(ch, deps as never)
    expect(queryLibrary).toHaveBeenCalledTimes(1)
    await loadPoolCached({ ...ch, era: '80s' }, deps as never)
    expect(queryLibrary).toHaveBeenCalledTimes(2)
  })
})

describe('poolcache och signatur', () => {
  const deps = { queryLibrary: async () => ({ items: [] }), getMovieWatchlist: () => [], getWatchlist: () => [], fetchSeasons: async () => [], meta: { get: () => null, ensure: async () => {} } }

  it('deleteChannel tar bort poolcachen', async () => {
    const a = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    saveChannel(a)
    await loadPoolCached(a, deps as never)
    expect(storage.has(`poolCache:${a.id}`)).toBe(true)
    deleteChannel(a.id)
    expect(storage.has(`poolCache:${a.id}`)).toBe(false)
  })

  it('prunePoolCaches städar kanaler som försvunnit men behåller levande', async () => {
    const a = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    const b = createChannel({ ...emptyDraft(), name: 'B', sources: ['library'] }, [a], 2, () => 0.2)
    await loadPoolCached(a, deps as never)
    await loadPoolCached(b, deps as never)
    prunePoolCaches([b.id])
    expect(storage.has(`poolCache:${a.id}`)).toBe(false)
    expect(storage.has(`poolCache:${b.id}`)).toBe(true)
  })

  it('biblioteksignaturen påverkas inte av en tom delta (lastDeltaSync) men av lastChange', async () => {
    const before = (await sourceSignatures()).library
    libraryStatus = { total: 3, sources: [{ lastFullSync: 100, lastDeltaSync: 5000 }] }
    resetSourceSignatures()
    expect((await sourceSignatures()).library).toBe(before)
    libraryStatus = { total: 3, sources: [{ lastFullSync: 100, lastDeltaSync: 5000, lastChange: 4900 }] }
    resetSourceSignatures()
    expect((await sourceSignatures()).library).not.toBe(before)
  })

  it('en watchlistkanal byggs inte om när biblioteket synkat', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'D', sources: ['watchlist'] }, [], 1, () => 0.1)
    const getMovieWatchlist = vi.fn(() => [])
    await loadPoolCached(ch, { ...deps, getMovieWatchlist } as never)
    libraryStatus = { total: 4, sources: [{ lastFullSync: 300, lastDeltaSync: null, lastChange: 300 }] }
    resetSourceSignatures()
    await loadPoolCached(ch, { ...deps, getMovieWatchlist } as never)
    expect(getMovieWatchlist).toHaveBeenCalledTimes(1)
  })

  it('poolcachen sparas packad och läses tillbaka lika', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    const queryLibrary = async () => ({ items: [{ key: 'm', kind: 'movie', tmdbId: 1, title: 'X', year: 2000, genres: ['Drama'], runtimeMin: 90, posterUrl: 'p', backdropUrl: 'b' }] })
    const fresh = await loadPoolCached(ch, { ...deps, queryLibrary } as never)
    const stored = storage.get(`poolCache:${ch.id}`) as { pool: { v: number } }
    expect(stored.pool.v).toBe(3)
    const again = await loadPoolCached(ch, { ...deps, queryLibrary } as never)
    expect(again).toEqual(fresh)
    expect(fresh[0]).toMatchObject({ ref: 'lib:m', title: 'X', posterUrl: 'p', backdropUrl: 'b', play: { type: 'library', key: 'm', mediaType: 'movie' } })
  })

  it('biblioteksignaturen ändras med lastFullSync', async () => {
    const before = (await sourceSignatures()).library
    libraryStatus = { total: 3, sources: [{ lastFullSync: 200, lastDeltaSync: null }] }
    resetSourceSignatures()
    expect((await sourceSignatures()).library).not.toBe(before)
  })
})

describe('delade laddningar', () => {
  it('samtida loadPoolCached för samma kanal ger ett poolanrop', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    const queryLibrary = vi.fn(async () => { await new Promise((r) => setTimeout(r, 5)); return { items: [] } })
    const deps = { queryLibrary, getMovieWatchlist: () => [], getWatchlist: () => [], fetchSeasons: async () => [], meta: { get: () => null, ensure: async () => {} } }
    const [a, b, c] = await Promise.all([loadPoolCached(ch, deps as never), loadPoolCached(ch, deps as never), loadPoolCached(ch, deps as never)])
    expect(queryLibrary).toHaveBeenCalledTimes(1)
    expect(b).toBe(a)
    expect(c).toBe(a)
  })

  it('samtida sourceSignatures ger en fetchLibraryStatus, och minnet släpps efter ~2 s', async () => {
    vi.useFakeTimers()
    try {
      vi.setSystemTime(1_000_000)
      const spy = vi.spyOn(await import('@/lib/plugin-sdk'), 'fetchLibraryStatus')
      spy.mockClear()
      await Promise.all([sourceSignatures(), sourceSignatures(), sourceSignatures()])
      expect(spy).toHaveBeenCalledTimes(1)
      vi.setSystemTime(1_000_000 + 2500)
      await sourceSignatures()
      expect(spy).toHaveBeenCalledTimes(2)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('laddningsfel och signaturbyte', () => {
  const baseDeps = { getMovieWatchlist: () => [], getWatchlist: () => [], fetchSeasons: async () => [], meta: { get: () => null, ensure: async () => {} } }

  it('en misslyckad laddning cachas inte: nästa anrop försöker igen', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    // Källorna sväljer egna fel; ett jobb kan ändå falla, t.ex. när cachen inte går att skriva.
    const queryLibrary = vi.fn(async () => ({ items: [] }))
    failWrites = 1
    await expect(loadPoolCached(ch, { ...baseDeps, queryLibrary } as never)).rejects.toThrow('lagring full')
    await expect(loadPoolCached(ch, { ...baseDeps, queryLibrary } as never)).resolves.toEqual([])
    expect(queryLibrary).toHaveBeenCalledTimes(2)
  })

  it('signaturbyte under pågående laddning startar ett nytt jobb', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => { release = r })
    const queryLibrary = vi.fn(async () => { await gate; return { items: [] } })
    const first = loadPoolCached(ch, { ...baseDeps, queryLibrary } as never)
    await new Promise((r) => setTimeout(r, 0))
    expect(queryLibrary).toHaveBeenCalledTimes(1)
    libraryStatus = { total: 3, sources: [{ lastFullSync: 999, lastDeltaSync: null }] }
    resetSourceSignatures()
    const second = loadPoolCached(ch, { ...baseDeps, queryLibrary } as never)
    await new Promise((r) => setTimeout(r, 0))
    expect(queryLibrary).toHaveBeenCalledTimes(2)
    release()
    await Promise.all([first, second])
  })
})

describe('progressiv pool', () => {
  const movie = (key: string, tmdbId: number) => ({ key, kind: 'movie', tmdbId, title: key, year: 2000, genres: [], runtimeMin: 95 })

  it('första källan visas innan en långsam andra svarat; cachen skrivs först när allt är klart', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library', 'watchlist'] }, [], 1, () => 0.1)
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => { release = r })
    sdk.queryLibrary = async () => ({ items: [movie('m1', 1)] })
    // Watchlisten väntar på startgrinden; biblioteket gör det inte.
    sdk.idle = () => gate
    sdk.movieWatchlist = () => [{ tmdbId: 5, imdbId: 'tt5', title: 'D' }]
    const { result } = renderHook(() => useChannelPool(ch))
    await waitFor(() => expect(result.current.pool.map((i) => i.ref)).toEqual(['lib:m1']))
    expect(result.current.loading).toBe(false)
    expect(result.current.partial).toBe(true)
    expect(storage.has(`poolCache:${ch.id}`)).toBe(false)
    await act(async () => { release() })
    await waitFor(() => expect(result.current.partial).toBe(false))
    expect(result.current.pool.map((i) => i.ref).sort()).toEqual(['lib:m1', 'wl:movie:5'])
    expect(storage.has(`poolCache:${ch.id}`)).toBe(true)
  })

  it('två prenumeranter på samma kanal delar en laddning', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    const query = vi.fn(async () => { await new Promise((r) => setTimeout(r, 5)); return { items: [movie('m1', 1)] } })
    sdk.queryLibrary = query
    const a = renderHook(() => useChannelPool(ch))
    const b = renderHook(() => useChannelPool(ch))
    await waitFor(() => expect(a.result.current.pool).toHaveLength(1))
    await waitFor(() => expect(b.result.current.pool).toHaveLength(1))
    expect(query).toHaveBeenCalledTimes(1)
  })

  it('en sparad pool med samma regler visas direkt och byts först mot en komplett', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library', 'watchlist'] }, [], 1, () => 0.1)
    sdk.queryLibrary = async () => ({ items: [movie('m1', 1)] })
    await loadPoolCached(ch)
    // Källan har ändrats: signaturen stämmer inte längre, men reglerna gör det.
    libraryStatus = { total: 4, sources: [{ lastFullSync: 999, lastDeltaSync: null }] }
    resetSourceSignatures()
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => { release = r })
    sdk.queryLibrary = async () => ({ items: [movie('m1', 1), movie('m2', 3)] })
    sdk.idle = () => gate
    const { result } = renderHook(() => useChannelPool(ch))
    expect(result.current.loading).toBe(false)
    expect(result.current.pool.map((i) => i.ref)).toEqual(['lib:m1'])
    await new Promise((r) => setTimeout(r, 10))
    expect(result.current.pool.map((i) => i.ref)).toEqual(['lib:m1'])
    expect(result.current.partial).toBe(false)
    await act(async () => { release() })
    await waitFor(() => expect(result.current.pool.map((i) => i.ref).sort()).toEqual(['lib:m1', 'lib:m2']))
  })
})

describe('molnkällan är borttagen', () => {
  it('städar tjänstefilens kopia, döda filer och poolcache/lås för kanaler som använde den; kanalerna sparas om utan källan', () => {
    const own = createChannel({ ...emptyDraft(), name: 'Bara moln', sources: ['library'] }, [], 1, () => 0.1)
    const mixed = createChannel({ ...emptyDraft(), name: 'Blandad', sources: ['library'] }, [own], 2, () => 0.2)
    const plain = createChannel({ ...emptyDraft(), name: 'Bibliotek', sources: ['library'] }, [own, mixed], 3, () => 0.3)
    storage.set('channels', [{ ...own, sources: ['older-cloud-id'] }, { ...mixed, sources: ['library', 'cloud'] }, plain])
    storage.set('cloudServices', { code: '({ services: [] })', at: 1 })
    storage.set('deadFiles', { 'x:1|1': 1 })
    for (const c of [own, mixed, plain]) { storage.set(`poolCache:${c.id}`, { sig: 's', pool: {} }); storage.set(`lock:${c.id}`, { sig: 's', slots: [] }) }
    storage.set('poolIndex', [own.id, mixed.id, plain.id])
    retireCloudSource()
    expect(storage.has('cloudServices')).toBe(false)
    expect(storage.has('deadFiles')).toBe(false)
    expect((storage.get('channels') as Array<{ sources: string[] }>).map((c) => c.sources)).toEqual([[], ['library'], ['library']])
    expect(storage.has(`poolCache:${own.id}`)).toBe(false)
    expect(storage.has(`lock:${mixed.id}`)).toBe(false)
    expect(storage.has(`poolCache:${plain.id}`)).toBe(true)
    expect(storage.get('poolIndex')).toEqual([plain.id])
    // Kanalen som bara hade molnkällan finns kvar (visas som "stöds inte längre").
    expect(readChannels().map((c) => c.name)).toEqual(['Bara moln', 'Blandad', 'Bibliotek'])
  })

  it('gör ingenting när inget finns kvar, och fäller aldrig pluginet', () => {
    const plain = createChannel({ ...emptyDraft(), name: 'Bibliotek', sources: ['library'] }, [], 1, () => 0.1)
    storage.set('channels', [plain])
    retireCloudSource()
    expect(storage.get('channels')).toEqual([plain])
    storage.set('channels', [{ ...plain, sources: ['cloud'] }])
    failWrites = 5
    expect(() => retireCloudSource()).not.toThrow()
  })

  it('en kanal utan källor ger en tom pool utan anrop', async () => {
    const query = vi.fn(async () => ({ items: [] }))
    sdk.queryLibrary = query
    storage.set('channels', [{ ...createChannel({ ...emptyDraft(), name: 'Bara moln' }, [], 1, () => 0.1), sources: ['cloud'] }])
    const [ch] = readChannels()
    const { result } = renderHook(() => useChannelPool(ch!))
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.pool).toEqual([])
    expect(query).not.toHaveBeenCalled()
  })
})

describe('standardkanalerna', () => {
  it('sås en gång per profil; borttagna kommer bara tillbaka via återställ', () => {
    expect(seedDefaultChannels('sv')).toBe(10)
    expect(readChannels()).toHaveLength(10)
    for (const c of readChannels()) deleteChannel(c.id)
    expect(seedDefaultChannels('sv')).toBe(0)
    expect(readChannels()).toEqual([])
    expect(restoreDefaultChannels('en')).toBe(10)
    expect(readChannels()[0]!.name).toBe('Movies around the clock')
  })
})

describe('uppstart och startgrinden', () => {
  it('bootstrap sår standardkanalerna utan nätverk, och en ny profil vid profilbyte', () => {
    const query = vi.fn(async () => ({ items: [] }))
    const watchlist = vi.fn(() => [])
    sdk.queryLibrary = query
    sdk.movieWatchlist = watchlist
    const fetchSpy = vi.spyOn(globalThis, 'fetch')
    render(<ChannelsBootstrap />)
    expect(readChannels()).toHaveLength(10)
    expect(readChannels()[0]!.name).toBe('Bio dygnet runt')
    // "Byt profil": tom lagring, engelska.
    storage.clear()
    sdk.lang = 'en'
    for (const fn of sdk.profileListeners) fn()
    expect(readChannels()[0]!.name).toBe('Movies around the clock')
    expect(query).not.toHaveBeenCalled()
    expect(watchlist).not.toHaveBeenCalled()
    expect(fetchSpy).not.toHaveBeenCalled()
    fetchSpy.mockRestore()
  })

  it('biblioteket publiceras före grinden; watchlist väntar på waitForStartIdle', async () => {
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library', 'watchlist'] }, [], 1, () => 0.1)
    let open: () => void = () => {}
    const gate = new Promise<void>((r) => { open = r })
    sdk.idle = () => gate
    sdk.queryLibrary = async () => ({ items: [{ key: 'm1', kind: 'movie', tmdbId: 1, title: 'm1', year: 2000, genres: [], runtimeMin: 95 }] })
    sdk.movieWatchlist = () => [{ tmdbId: 5, imdbId: 'tt5', title: 'D' }]
    const { result } = renderHook(() => useChannelPool(ch))
    await waitFor(() => expect(result.current.pool.map((i) => i.ref)).toEqual(['lib:m1']))
    await new Promise((r) => setTimeout(r, 10))
    // (Källsignaturen läser listans längd; posterna byggs först efter grinden.)
    expect(result.current.pool.map((i) => i.ref)).toEqual(['lib:m1'])
    expect(result.current.partial).toBe(true)
    await act(async () => { open() })
    await waitFor(() => expect(result.current.partial).toBe(false))
    expect(result.current.pool.map((i) => i.ref).sort()).toEqual(['lib:m1', 'wl:movie:5'])
  })
})

describe('useChannelClock', () => {
  it('startar inga timers utan rundown och städar vid unmount', () => {
    vi.useFakeTimers()
    try {
      const ch = createChannel({ ...emptyDraft(), name: 'A' }, [], 1, () => 0.1)
      const idle = renderHook(() => useChannelClock([{ rundown: [], channel: ch }]))
      expect(vi.getTimerCount()).toBe(0)
      idle.unmount()
      const item = { ref: 'a', title: 'a', runtimeMin: 10, runtimeKnown: true, year: null, kind: 'movie' as const, source: 'library' as const, genres: [], play: { type: 'library' as const, key: 'k', mediaType: 'movie' as const } }
      const rundowns = [{ rundown: [item], channel: ch }]
      const busy = renderHook(() => useChannelClock(rundowns))
      expect(vi.getTimerCount()).toBe(1)
      busy.unmount()
      expect(vi.getTimerCount()).toBe(0)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('tablålåset i lagringen', () => {
  const pool = ['a', 'b', 'c'].map((ref, i) => ({ ref, title: ref, runtimeMin: 40 + i * 13, runtimeKnown: true, year: 2000, kind: 'movie' as const, source: 'library' as const, genres: [], play: { type: 'library' as const, key: ref, mediaType: 'movie' as const } }))

  it('läggs och sparas när tablån visas; samma lås används nästa gång; regeländring och borttagning släpper det', async () => {
    const { lockRundown, saveChannel, deleteChannel } = await import('./store')
    const { buildRundown, programmeAt } = await import('../model/schedule')
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    saveChannel(ch)
    const now = Date.now()
    const first = lockRundown(ch, buildRundown(pool, ch.order, ch.seed), now)
    const saved = storage.get(`lock:${ch.id}`) as { slots: unknown[] }
    expect(saved.slots.length).toBeGreaterThan(0)
    // Ny pool (en titel till): samma program inom låset.
    const again = lockRundown(ch, buildRundown([...pool, { ...pool[0]!, ref: 'z', title: 'z' }], ch.order, ch.seed), now)
    const at = (r: typeof first, t: number) => { const s = programmeAt(r, ch.airWindow, t); return s.kind === 'programme' ? s.item.ref : s.kind }
    for (let t = now; t < now + 5 * 3600_000; t += 15 * 60_000) expect(at(again, t)).toBe(at(first, t))
    // Namnbyte rör inte låset; ändrade regler släpper det.
    saveChannel({ ...ch, name: 'B' })
    expect(storage.has(`lock:${ch.id}`)).toBe(true)
    saveChannel({ ...ch, era: '80s' })
    expect(storage.has(`lock:${ch.id}`)).toBe(false)
    lockRundown({ ...ch, era: '80s' }, buildRundown(pool, ch.order, ch.seed), now)
    expect(storage.has(`lock:${ch.id}`)).toBe(true)
    deleteChannel(ch.id)
    expect(storage.has(`lock:${ch.id}`)).toBe(false)
  })
})

describe('barnprofilen', () => {
  const movie = (key: string, tmdbId: number | null) => ({ key, kind: 'movie', ...(tmdbId != null ? { tmdbId } : {}), title: key, year: 2000, genres: [], runtimeMin: 95 })

  it('tablån byggs bara av godkända titlar; medan kontrollen pågår visas inget och kanalen laddar', async () => {
    sdk.kids = true
    let release: () => void = () => {}
    sdk.kidsGate = new Promise<void>((r) => { release = r })
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    sdk.queryLibrary = async () => ({ items: [movie('ok', 1), movie('mommy', 500), movie('okand', null)] })
    const { result } = renderHook(() => useChannelPool(ch))
    await waitFor(() => expect(sdk.kidsAllowed).toHaveBeenCalled())
    expect(result.current.rundown).toEqual([])
    expect(result.current.pool).toEqual([])
    expect(result.current.loading).toBe(true)
    await act(async () => { release() })
    await waitFor(() => expect(result.current.rundown.map((i) => i.ref)).toEqual(['lib:ok']))
    expect(result.current.pool.map((i) => i.ref)).toEqual(['lib:ok'])
    expect(result.current.loading).toBe(false)
  })

  it('en kanal utan godkända titlar blir tom (inte laddande)', async () => {
    sdk.kids = true
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    sdk.queryLibrary = async () => ({ items: [movie('mommy', 500)] })
    const { result } = renderHook(() => useChannelPool(ch))
    await waitFor(() => expect(sdk.kidsAllowed).toHaveBeenCalled())
    await waitFor(() => expect(result.current.loading).toBe(false))
    expect(result.current.rundown).toEqual([])
  })

  it('den sparade tablån (utan uppslag) visar bara redan godkända titlar', async () => {
    const { readCachedRundown } = await import('./store')
    const ch = createChannel({ ...emptyDraft(), name: 'A', sources: ['library'] }, [], 1, () => 0.1)
    sdk.queryLibrary = async () => ({ items: [movie('ok', 1), movie('mommy', 500)] })
    await loadPoolCached(ch)
    expect(readCachedRundown(ch)!.map((i) => i.ref).sort()).toEqual(['lib:mommy', 'lib:ok'])
    sdk.kids = true
    expect(readCachedRundown(ch)).toEqual([])
    const { requestKidsVerdicts } = await import('../kids')
    await requestKidsVerdicts([{ kind: 'movie', tmdbId: 1 }, { kind: 'movie', tmdbId: 500 }])
    expect(readCachedRundown(ch)!.map((i) => i.ref)).toEqual(['lib:ok'])
  })
})
