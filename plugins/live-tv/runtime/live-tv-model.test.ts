import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, renderHook, waitFor } from '@testing-library/react'
import { __resetForTests, __setDesktopTauriEnvForTests, __setTvModeForTests, getPluginMemoryCache, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, setForceCatchup, setLiveTvListDisabled, setLogoFallbackEnabled, type LiveTvList } from './live-tv-data'
import type { IndexChannel } from './index-client'
import type { NowNextLater } from './epg/types'

/**
 * Modellen v2 pratar BARA med appen genom `index-client` (spec 4.2), så det är
 * den modulen som mockas här — inte `fetch`. Då syns exakt vad modellen ber om:
 * vilken källa som laddas, när uppslaget för favoriter utanför källan görs, och
 * att EPG:t hämtas om bara när appens `fetchedAt` är gammal.
 */
vi.mock('./index-client', () => ({
  INDEX_CHANGED_EVENT: 'lumio-live-tv-index-changed',
  emitIndexChanged: vi.fn(),
  // Riktig buss, så testet kan fyra av händelsen som importflödet gör.
  onIndexChanged: vi.fn((cb: () => void) => {
    const handler = () => cb()
    window.addEventListener('lumio-live-tv-index-changed', handler)
    return () => window.removeEventListener('lumio-live-tv-index-changed', handler)
  }),
  loadAllChannels: vi.fn(async () => [] as IndexChannel[]),
  lookupChannels: vi.fn(async () => [] as IndexChannel[]),
  queryChannels: vi.fn(async () => ({ items: [], total: 0, known: true })),
  searchChannels: vi.fn(async () => []),
  listGroups: vi.fn(async () => []),
  indexStatus: vi.fn(async () => ({ sourceIds: ['s1', 's2'], sources: [{ id: 's1', channels: 1, updatedAt: 0 }, { id: 's2', channels: 1, updatedAt: 0 }] })),
  batchChannels: vi.fn(async () => {}),
  startImport: vi.fn(async () => 'job'),
  importStatus: vi.fn(async () => ({ state: 'done', received: 0 })),
  waitForJob: vi.fn(async () => ({ state: 'done', received: 0 })),
  refreshEpg: vi.fn(async () => 'epg-job'),
  epgStatus: vi.fn(async () => ({ listId: 'probe', fetchedAt: null, failedAt: null, channels: 0, programmes: 0, urls: [] })),
  epgNow: vi.fn(async () => ({ at: Date.now(), fetchedAt: Date.now(), items: {} as Record<string, NowNextLater> })),
  epgSchedule: vi.fn(async () => ({})),
  epgSearch: vi.fn(async () => []),
}))

import { epgNow, loadAllChannels, lookupChannels, refreshEpg, waitForJob } from './index-client'
import { __resetLiveTvModelForTests, loadChannelsShared, useLiveTvModel } from './live-tv-model'
import { __resetScheduleCacheForTests } from './epg/schedule-cache'
import { __resetNowSnapshotForTests } from './epg/now-snapshot'
import { __resetChannelResolverForTests } from './channel-resolver'
import { ACTIVE_PLAYLIST_KEY, setTvSettings } from './tv/tv-settings-store'

const ch = (name: string, group: string, number: number): IndexChannel => ({
  name,
  logo: null,
  group,
  url: `http://x/${name}`,
  tvgId: null,
  key: `${name}::http://x/${name}`,
  number,
  tvgIdResolved: null,
})

/** Bara källan är intressant; `loadAllChannels` tar även onPage och en AbortSignal. */
const loadedSources = () => vi.mocked(loadAllChannels).mock.calls.map((call) => call[0])

const A = ch('A', 'Sport', 1)
const B = ch('B', 'Sport', 2)
const C = ch('C', 'News', 1)

const lists: LiveTvList[] = [
  { id: 'l1', name: 'Xtream', kind: 'm3u', source: 's1', createdAt: '', urlTvg: 'http://epg/1.xml', epgUrls: [], autoEpgDisabled: false, fetchedAt: null, channelCount: 2, groups: [] },
  { id: 'l2', name: 'Nordic', kind: 'm3u', source: 's2', createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null, channelCount: 1, groups: [] },
]

afterEach(cleanup)
beforeEach(() => {
  __resetForTests()
  __resetLiveTvModelForTests()
  __resetScheduleCacheForTests()
  __resetNowSnapshotForTests()
  __resetChannelResolverForTests()
  vi.clearAllMocks()
  __setTvModeForTests(true)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', lists)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', ['C::http://x/C', 'A::http://x/A'])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'live_tv_storage_v2_migrated', true)
  vi.mocked(loadAllChannels).mockImplementation(async (source) =>
    source === 's2' ? [C] : source === 's1' ? [A, B] : [A, B, C],
  )
  vi.mocked(epgNow).mockResolvedValue({ at: Date.now(), fetchedAt: Date.now(), items: {} })
})

describe('useLiveTvModel: kanaler ur indexet', () => {
  it('laddar hela indexet till minnescachen och växlar channelsLoading', async () => {
    const { result } = renderHook(() => useLiveTvModel())
    expect(result.current.channelsLoading).toBe(true)
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))

    // "Alla kanaler" är UNIONEN av källorna, inte en egen hämtning utan källa:
    // annars ligger varje kanal i minnet två gånger (modellens `channels:all`
    // plus rutnätets `channels:<source>`).
    expect(loadedSources()).toEqual(['s1', 's2'])
    expect(loadedSources()).not.toContain(null)
    expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B', 'C'])
    expect(getPluginMemoryCache(LIVE_TV_PLUGIN_ID, 'channels:all')).toHaveLength(3)
    // SAMMA objekt i båda cacheposterna — en uppsättning per källa.
    const all = getPluginMemoryCache<IndexChannel[]>(LIVE_TV_PLUGIN_ID, 'channels:all')!
    const s1 = getPluginMemoryCache<IndexChannel[]>(LIVE_TV_PLUGIN_ID, 'channels:s1')!
    const s2 = getPluginMemoryCache<IndexChannel[]>(LIVE_TV_PLUGIN_ID, 'channels:s2')!
    expect(all[0]).toBe(s1[0])
    expect(all[2]).toBe(s2[0])
  })

  it('en andra modell läser minnescachen i stället för att ladda om', async () => {
    const first = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(first.result.current.channelsLoading).toBe(false))
    first.unmount()
    vi.mocked(loadAllChannels).mockClear()

    const { result } = renderHook(() => useLiveTvModel())
    // Cachen svarar synkront: inga kanaler saknas medan omladdningen pågår.
    expect(result.current.channelsLoading).toBe(false)
    expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B', 'C'])
  })

  it('spellistbyte laddar om från den listans källa och numrerar ur indexet', async () => {
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))
    // Utan aktiv källa är numret platsen i den laddade listan.
    expect(result.current.channelNumber(result.current.channels[2])).toBe(3)

    await act(async () => result.current.setActivePlaylist('l2'))
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['C']))
    expect(loadedSources()).toContain('s2')
    expect(result.current.activePlaylistName).toBe('Nordic')
    // Med aktiv källa kommer numret ur indexet (C är nummer 1 i sin källa).
    expect(result.current.channelNumber(result.current.channels[0])).toBe(1)
  })

  it('favoriter utanför den laddade källan slås upp mot indexet', async () => {
    vi.mocked(lookupChannels).mockResolvedValue([C])
    writePluginJson(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, 'l1')
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B']))
    await waitFor(() => expect(result.current.favouriteChannels.map((c) => c.name)).toEqual(['C', 'A']))
    expect(lookupChannels).toHaveBeenCalledWith(['C::http://x/C'])
  })

  it('en favorit ur en lista som stängs av försvinner ur favoriterna', async () => {
    // C hör till l2. Appen svarar bara ur påslagna listor, så när l2 stängs
    // av får uppslaget inget — och den redan uppslagna C ska inte hänga kvar.
    vi.mocked(lookupChannels).mockResolvedValue([C])
    writePluginJson(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, 'l1')
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.favouriteChannels.map((c) => c.name)).toEqual(['C', 'A']))

    vi.mocked(lookupChannels).mockResolvedValue([])
    await act(async () => setLiveTvListDisabled('l2', true))
    await waitFor(() => expect(result.current.favouriteChannels.map((c) => c.name)).toEqual(['A']))
  })

  it('en favorit ur en ANNAN lista vars switch är av visas utan reserven, trots TV-skopningen', async () => {
    // C hör till l2/s2 (se `loadAllChannels`-mocken ovan). Aktiv spellista är
    // l1/s1 — precis den TV-skopning som gör C till en "extra" via
    // `resolveChannelKeys`, en väg som INTE går genom `applyLogoFallbackSwitch`.
    const cWithFallback = { ...C, logoFallback: 'http://logo/c-fallback.png' }
    vi.mocked(lookupChannels).mockResolvedValue([cWithFallback])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [
      lists[0],
      { ...lists[1], logoFallbackEnabled: false },
    ])
    writePluginJson(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, 'l1')

    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B']))
    await waitFor(() => expect(result.current.favouriteChannels.map((c) => c.name)).toEqual(['C', 'A']))

    const favouriteC = result.current.favouriteChannels.find((c) => c.name === 'C')
    expect(favouriteC?.logoFallback ?? null).toBeNull()
  })

  it('behåller reserven för en favorit i en annan lista när ingen lista har switchen av', async () => {
    const cWithFallback = { ...C, logoFallback: 'http://logo/c-fallback.png' }
    vi.mocked(lookupChannels).mockResolvedValue([cWithFallback])
    writePluginJson(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, 'l1')

    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B']))
    await waitFor(() => {
      const favouriteC = result.current.favouriteChannels.find((c) => c.name === 'C')
      expect(favouriteC?.logoFallback).toBe('http://logo/c-fallback.png')
    })
  })

  it('INDEX_CHANGED_EVENT laddar om kanalerna, en gång för flera modeller', async () => {
    const first = renderHook(() => useLiveTvModel())
    const second = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(first.result.current.channelsLoading).toBe(false))
    await waitFor(() => expect(second.result.current.channelsLoading).toBe(false))
    // Andra modellen läste minnescachen: EN hämtning per källa hittills.
    expect(loadedSources()).toEqual(['s1', 's2'])

    vi.mocked(loadAllChannels).mockImplementation(async () => [A])
    await act(async () => {
      window.dispatchEvent(new CustomEvent('lumio-live-tv-index-changed'))
    })

    await waitFor(() => expect(first.result.current.channels.map((c) => c.name)).toEqual(['A']))
    expect(second.result.current.channels.map((c) => c.name)).toEqual(['A'])
    // Två monterade modeller ska INTE ge två hämtningar (och inte rensa
    // varandras cache mitt i).
    expect(loadedSources()).toEqual(['s1', 's2', 's1', 's2'])
    first.unmount()
    second.unmount()
  })

  it('telefonen och webbklienten följer spellistvalet (varken TV-läge eller skrivbordsapp)', async () => {
    // Skalet ritas överallt sedan 0.6.0, och telefonens hubb har en egen
    // spellistpill. Med grinden `tvMode || isDesktopTauri()` skrevs valet men
    // lästes aldrig: pillen stod kvar på "All playlists" vad man än valde.
    __setTvModeForTests(false)
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))
    expect(result.current.activePlaylistId).toBeNull()

    await act(async () => result.current.setActivePlaylist('l2'))
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['C']))
    expect(result.current.activePlaylistId).toBe('l2')
    expect(result.current.activePlaylistName).toBe('Nordic')

    await act(async () => result.current.setActivePlaylist(null))
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B', 'C']))
    expect(result.current.activePlaylistId).toBeNull()
  })

  it('skrivbordsappen (Tauri) delar TV-lägets källväljare även utanför TV-läget', async () => {
    // Spec "Beslut", Källa: `activeList`-grinden lyfts till `tvMode || isDesktopTauri()`.
    __setTvModeForTests(false)
    __setDesktopTauriEnvForTests(true)
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))
    expect(result.current.activePlaylistId).toBeNull()

    await act(async () => result.current.setActivePlaylist('l2'))
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['C']))
    expect(result.current.activePlaylistName).toBe('Nordic')
  })
})

describe('loadChannelsShared: reservlogotypens switch per lista', () => {
  it('tar bort reserven när listans switch är av', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [
      { id: 'a', name: 'A', createdAt: '', urlTvg: null, epgUrls: [], source: 'http://lista', kind: 'm3u', logoFallbackEnabled: false },
    ])
    vi.mocked(loadAllChannels).mockResolvedValue([
      { name: 'K', url: 'u', group: '', tvgId: null, key: 'K::u', number: 1, tvgIdResolved: null, logo: null, logoFallback: 'http://x/a.png' },
    ])

    const channels = await loadChannelsShared('http://lista')

    expect(channels[0].logoFallback ?? null).toBeNull()
  })

  it('behåller reserven när switchen är på', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [
      { id: 'a', name: 'A', createdAt: '', urlTvg: null, epgUrls: [], source: 'http://lista', kind: 'm3u' },
    ])
    vi.mocked(loadAllChannels).mockResolvedValue([
      { name: 'K', url: 'u', group: '', tvgId: null, key: 'K::u', number: 1, tvgIdResolved: null, logo: null, logoFallback: 'http://x/a.png' },
    ])

    const channels = await loadChannelsShared('http://lista')

    expect(channels[0].logoFallback).toBe('http://x/a.png')
  })

  it('rensar minnescachen direkt när switchen ändras — utan att någon indexhändelse skickas', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [
      { id: 'a', name: 'A', createdAt: '', urlTvg: null, epgUrls: [], source: 'http://lista', kind: 'm3u' },
    ])
    vi.mocked(loadAllChannels).mockResolvedValue([
      { name: 'K', url: 'u', group: '', tvgId: null, key: 'K::u', number: 1, tvgIdResolved: null, logo: null, logoFallback: 'http://x/a.png' },
    ])

    const first = await loadChannelsShared('http://lista')
    expect(first[0].logoFallback).toBe('http://x/a.png')

    // Ingen import, ingen EPG-uppdatering, ingen omstart — bara switchen.
    setLogoFallbackEnabled('a', false)

    const second = await loadChannelsShared('http://lista')
    expect(second[0].logoFallback ?? null).toBeNull()
  })

  it('en skrivning som INTE ändrar switchens värde tömmer inte minnescachen', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [
      { id: 'a', name: 'A', createdAt: '', urlTvg: null, epgUrls: [], source: 'http://lista', kind: 'm3u' },
    ])
    vi.mocked(loadAllChannels).mockResolvedValue([
      { name: 'K', url: 'u', group: '', tvgId: null, key: 'K::u', number: 1, tvgIdResolved: null, logo: null, logoFallback: 'http://x/a.png' },
    ])

    const first = await loadChannelsShared('http://lista')
    vi.mocked(loadAllChannels).mockClear()

    // Samma värde som redan gäller (på) — ska INTE räknas som en ändring.
    setLogoFallbackEnabled('a', true)

    const second = await loadChannelsShared('http://lista')
    expect(loadAllChannels).not.toHaveBeenCalled()
    expect(second).toBe(first)
  })
})

describe('loadChannelsShared: Prova repriser per lista', () => {
  const list = { id: 'a', name: 'A', createdAt: '', urlTvg: null, epgUrls: [], source: 'http://lista', kind: 'm3u' }
  const plain = { name: 'K', url: 'http://h/k.m3u8', group: '', tvgId: null, key: 'K::u', number: 1, tvgIdResolved: null, logo: null }
  const own = { ...plain, name: 'L', key: 'L::u', catchup: { type: 'flussonic', days: 2 } }

  it('stämplar forced på kanaler utan egen catch-up när listan har valet på', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [{ ...list, forceCatchup: true }])
    vi.mocked(loadAllChannels).mockResolvedValue([{ ...plain }, { ...own }] as IndexChannel[])
    const channels = await loadChannelsShared('http://lista')
    expect(channels[0].catchup).toEqual({ type: 'forced', days: 7 })
    expect(channels[1].catchup).toEqual({ type: 'flussonic', days: 2 })
  })

  it('lämnar kanalerna orörda när valet är av, och tömmer cachen när det slås på', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
    vi.mocked(loadAllChannels).mockImplementation(async () => [{ ...plain }] as IndexChannel[])
    const first = await loadChannelsShared('http://lista')
    expect(first[0].catchup).toBeUndefined()
    setForceCatchup('a', true)
    const second = await loadChannelsShared('http://lista')
    expect(second[0].catchup).toEqual({ type: 'forced', days: 7 })
  })
})

describe('useLiveTvModel: EPG ur appen', () => {
  it('nowFor läser nu-snapshotet', async () => {
    const programme = { title: 'Matchen', start: Date.now() - 1000, stop: Date.now() + 1000 }
    vi.mocked(epgNow).mockResolvedValue({
      at: Date.now(),
      fetchedAt: Date.now(),
      items: { 'A::http://x/A': { now: programme, next: null, later: null } },
    })
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.hasEpg).toBe(true))
    expect(result.current.nowFor(A).now?.title).toBe('Matchen')
    expect(result.current.nowFor(B).now).toBeNull()
    expect(result.current.epgFetchedAt).not.toBeNull()
  })

  it('ber appen hämta om EPG:t när den aldrig hämtat, och läser om snapshotet', async () => {
    const fresh = { title: 'Nyheterna', start: Date.now() - 1000, stop: Date.now() + 1000 }
    vi.mocked(epgNow)
      .mockResolvedValueOnce({ at: Date.now(), fetchedAt: null, items: {} })
      .mockResolvedValue({
        at: Date.now(),
        fetchedAt: Date.now(),
        items: { 'A::http://x/A': { now: fresh, next: null, later: null } },
      })
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(refreshEpg).toHaveBeenCalledWith('global', ['http://epg/1.xml'], ['s1', 's2']))
    expect(waitForJob).toHaveBeenCalledWith('epg-job')
    await waitFor(() => expect(result.current.nowFor(A).now?.title).toBe('Nyheterna'))
  })

  it('väntar med hela snapshotet tills spelaren stängts när en tablå redan finns', async () => {
    // Mi TV 2026-11-11: hela nu/nästa för 4 169 kanaler lästes in mitt i spelningen
    // och huvudtråden stod still i flera sekunder.
    const old = { title: 'Gammalt', start: Date.now() - 1000, stop: Date.now() + 60_000 }
    const fresh = { title: 'Nytt', start: Date.now() - 1000, stop: Date.now() + 60_000 }
    vi.mocked(epgNow)
      .mockResolvedValueOnce({ at: Date.now(), fetchedAt: Date.now() - 7 * 3_600_000, items: { 'A::http://x/A': { now: old, next: null, later: null } } })
      .mockResolvedValue({ at: Date.now(), fetchedAt: Date.now(), items: { 'A::http://x/A': { now: fresh, next: null, later: null } } })
    const player = document.createElement('div')
    player.setAttribute('data-lumio-player-open', '1')
    document.body.appendChild(player)
    try {
      const { result } = renderHook(() => useLiveTvModel())
      await waitFor(() => expect(waitForJob).toHaveBeenCalledWith('epg-job'))
      await new Promise((r) => setTimeout(r, 700))
      expect(epgNow).toHaveBeenCalledTimes(1)
      expect(result.current.nowFor(A).now?.title).toBe('Gammalt')
      player.remove()
      await waitFor(() => expect(result.current.nowFor(A).now?.title).toBe('Nytt'), { timeout: 3000 })
    } finally {
      player.remove()
    }
  })

  it('läser in direkt trots öppen spelare när ingen tablå finns än', async () => {
    const fresh = { title: 'Nyheterna', start: Date.now() - 1000, stop: Date.now() + 1000 }
    vi.mocked(epgNow)
      .mockResolvedValueOnce({ at: Date.now(), fetchedAt: null, items: {} })
      .mockResolvedValue({ at: Date.now(), fetchedAt: Date.now(), items: { 'A::http://x/A': { now: fresh, next: null, later: null } } })
    const player = document.createElement('div')
    player.setAttribute('data-lumio-player-open', '1')
    document.body.appendChild(player)
    try {
      const { result } = renderHook(() => useLiveTvModel())
      await waitFor(() => expect(result.current.nowFor(A).now?.title).toBe('Nyheterna'))
    } finally {
      player.remove()
    }
  })

  it('hämtar om när appens EPG är färskt men inte känner listans källor (ny spellista mot samma panel)', async () => {
    // Jerry 2026-11-09: kontot togs bort och lades till igen → nytt käll-id, men
    // butiken (6 h färsk) var scopad till det gamla. Guiden stod tom i timmar.
    vi.mocked(epgNow).mockResolvedValue({ at: Date.now(), fetchedAt: Date.now() - 60_000, items: {}, sources: ['gammal-kalla'] })
    renderHook(() => useLiveTvModel())
    await waitFor(() => expect(refreshEpg).toHaveBeenCalledWith('global', ['http://epg/1.xml'], ['s1', 's2']))
  })
  it('ny guidehistorik ber appen om EPG:t med de dygnen (appen avgör om den måste hämta)', async () => {
    vi.mocked(epgNow).mockResolvedValue({ at: Date.now(), fetchedAt: Date.now() - 60_000, items: {} })
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.epgLoading).toBe(false))
    expect(refreshEpg).not.toHaveBeenCalled()
    act(() => setTvSettings({ guideHistoryDays: 3 }))
    await waitFor(() => expect(refreshEpg).toHaveBeenCalledWith('global', ['http://epg/1.xml'], ['s1', 's2'], false, 3))
  })
  it('hämtar inte om när appens EPG är färskt', async () => {
    vi.mocked(epgNow).mockResolvedValue({ at: Date.now(), fetchedAt: Date.now() - 60_000, items: {} })
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.epgLoading).toBe(false))
    expect(refreshEpg).not.toHaveBeenCalled()
  })
  it('släpper spärren när omhämtningen inte gav färsk tablå, så nästa montering frågar igen', async () => {
    // Jerry 2026-11-10: xmltv.php föll på en nätmiss 09:18 och appen gick över
    // till Xtream-reserven. Jobbet räknades som lyckat, spärren stod kvar och
    // ingen montering bad om en ny hämtning förrän Refetch 17:37.
    vi.mocked(epgNow).mockResolvedValue({ at: Date.now(), fetchedAt: Date.now() - 7 * 60 * 60 * 1000, items: {} })
    const first = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(refreshEpg).toHaveBeenCalledTimes(1))
    await waitFor(() => expect(first.result.current.epgLoading).toBe(false))
    first.unmount()
    renderHook(() => useLiveTvModel())
    await waitFor(() => expect(refreshEpg).toHaveBeenCalledTimes(2))
  })
})

describe('useLiveTvModel: gruppordningen', () => {
  it('Alla spellistor i spellistans ordning som standard, och följer inställningen när den ändras', async () => {
    // s1: Sport, Kids, Kids — s2: News ×3. Antalet ger News först, spellistan Sport.
    vi.mocked(loadAllChannels).mockImplementation(async (source) =>
      source === 's1'
        ? [ch('A', 'Sport', 1), ch('B', 'Kids', 2), ch('D', 'Kids', 3)]
        : source === 's2' ? [ch('E', 'News', 1), ch('F', 'News', 2), ch('G', 'News;Sport', 3)] : [],
    )
    __setTvModeForTests(false)
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))
    expect(result.current.groups).toEqual(['Sport', 'Kids', 'News'])
    expect(result.current.groupCounts).toEqual([
      { name: 'Sport', count: 2 },
      { name: 'Kids', count: 2 },
      { name: 'News', count: 3 },
    ])
    act(() => { setTvSettings({ groupOrder: 'count' }) })
    await waitFor(() => expect(result.current.groups).toEqual(['News', 'Kids', 'Sport']))
    act(() => { setTvSettings({ groupOrder: 'name' }) })
    await waitFor(() => expect(result.current.groups).toEqual(['Kids', 'News', 'Sport']))
  })
})

describe('Senaste kanaler: antalet går att ställa in (2026-12-13)', () => {
  const entry = (i: number) => ({ key: `H${i}::http://x/H${i}`, name: `H${i}`, url: `http://x/H${i}`, group: 'G', logo: null, tvgId: null, listId: null, watchedAt: 1000 - i })
  it('visar och slår bara upp så många som inställningen säger', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_history_v1', Array.from({ length: 40 }, (_, i) => entry(i)))
    setTvSettings({ historyLimit: 10 })
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))
    expect(result.current.history.map((h) => h.name)).toEqual(Array.from({ length: 10 }, (_, i) => `H${i}`))
    await waitFor(() => expect(vi.mocked(lookupChannels)).toHaveBeenCalled())
    const looked = vi.mocked(lookupChannels).mock.calls.flatMap((call) => call[0] as string[]).filter((k) => k.startsWith('H'))
    expect(looked).toHaveLength(10)
  })
  it('standard är 20', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_history_v1', Array.from({ length: 40 }, (_, i) => entry(i)))
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channelsLoading).toBe(false))
    expect(result.current.history).toHaveLength(20)
  })
})

describe('Kanalsortering (2026-12-13)', () => {
  const x = (name: string, number: number, id: number): IndexChannel => ({
    name, logo: null, group: 'G', url: `http://prov/live/u/p/${id}.ts`, tvgId: null, key: `${name}::http://prov/live/u/p/${id}.ts`, number, tvgIdResolved: null,
  })
  // Spellistans ordning: Zeta, Alpha, Mid. Numren 3, 1, 2. Ström-id 50, 10, 30.
  const set = [x('Zeta', 3, 50), x('Alpha', 1, 10), x('Mid', 2, 30), ...Array.from({ length: 10 }, (_, i) => x(`Fill${i}`, 10 + i, i + 1))]
  beforeEach(() => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [lists[0]])
    vi.mocked(loadAllChannels).mockImplementation(async () => set)
  })
  const first3 = (names: string[]) => names.filter((n) => !n.startsWith('Fill')).slice(0, 3)
  const mount = async () => {
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.length).toBe(13))
    return result
  }
  it('spellistans ordning är standard', async () => {
    const r = await mount()
    expect(first3(r.current.channels.map((c) => c.name))).toEqual(['Zeta', 'Alpha', 'Mid'])
  })
  it('namn A–Ö', async () => {
    setTvSettings({ channelSort: 'name' })
    const r = await mount()
    expect(r.current.channels.map((c) => c.name).slice(0, 3)).toEqual(['Alpha', 'Fill0', 'Fill1'])
  })
  it('nummer', async () => {
    setTvSettings({ channelSort: 'number' })
    const r = await mount()
    expect(r.current.channels.map((c) => c.name).slice(0, 3)).toEqual(['Alpha', 'Mid', 'Zeta'])
  })
  it('nyast först (högst ström-id)', async () => {
    setTvSettings({ channelSort: 'newest' })
    const r = await mount()
    expect(r.current.channels.map((c) => c.name).slice(0, 3)).toEqual(['Zeta', 'Mid', 'Alpha'])
  })
  it('mest sedd först, resten i spellistans ordning', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_watch_counts_v1', { [set[2].key]: 5, [set[1].key]: 2 })
    setTvSettings({ channelSort: 'watched' })
    const r = await mount()
    expect(r.current.channels.map((c) => c.name).slice(0, 3)).toEqual(['Mid', 'Alpha', 'Zeta'])
  })
  it('sorteringen ändrar inte kanalnumret', async () => {
    setTvSettings({ channelSort: 'name' })
    const r = await mount()
    const zeta = r.current.channels.find((c) => c.name === 'Zeta')!
    // Utan aktiv källa är numret positionen i SPELLISTAN — Zeta står först där.
    expect(r.current.channelNumber(zeta)).toBe(1)
  })
})

describe('Eget kanalnummer (2026-12-13)', () => {
  const x = (name: string, number: number, id: number): IndexChannel => ({
    name, logo: null, group: 'G', url: `http://prov/live/u/p/${id}.ts`, tvgId: null, key: `${name}::http://prov/live/u/p/${id}.ts`, number, tvgIdResolved: null,
  })
  const set = [x('Zeta', 3, 50), x('Alpha', 1, 10), x('Mid', 2, 30)]
  beforeEach(() => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [lists[0]])
    vi.mocked(loadAllChannels).mockImplementation(async () => set)
  })
  const mount = async () => {
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.length).toBe(3))
    return result
  }
  it('det egna numret visas i stället för listans', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_overrides_v1', { numbers: { [set[2].key]: 101 } })
    const r = await mount()
    const mid = r.current.channels.find((c) => c.name === 'Mid')!
    const alpha = r.current.channels.find((c) => c.name === 'Alpha')!
    expect(r.current.channelNumber(mid)).toBe(101)
    expect(r.current.channelNumber(alpha)).toBe(2)
    expect(r.current.ownChannelNumber(mid)).toBe(101)
    expect(r.current.ownChannelNumber(alpha)).toBeNull()
  })
  it('sortering efter nummer följer det egna numret', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_overrides_v1', { numbers: { [set[0].key]: 1 } })
    setTvSettings({ channelSort: 'number' })
    const r = await mount()
    // Zeta har eget nummer 1 och går före Alpha (källans nummer 1) — stabil sortering.
    expect(r.current.channels.map((c) => c.name)).toEqual(['Zeta', 'Alpha', 'Mid'])
  })
})

describe('Låsta grupper (2026-12-13)', () => {
  const set = [ch('Kids1', 'Kids', 1), ch('Adult1', 'Adult', 2), ch('Adult2', 'Adult', 3)]
  beforeEach(() => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [lists[0]])
    vi.mocked(loadAllChannels).mockImplementation(async () => set)
  })
  it('en låst grupp låser alla dess kanaler; kanallåsen finns kvar för sig', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_groups_v1', ['Adult'])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_channels_v1', [set[0].key])
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.length).toBe(3))
    expect([...result.current.locked].sort()).toEqual([set[0].key, set[1].key, set[2].key].sort())
    expect([...result.current.lockedChannels]).toEqual([set[0].key])
  })
})

describe('Avstängda spellistor (2026-12-13)', () => {
  it('en avstängd lista lämnar Alla kanaler, även när den varma cachen redan laddats', async () => {
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B', 'C']))
    act(() => { setLiveTvListDisabled('l2', true) })
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B']))
    act(() => { setLiveTvListDisabled('l2', false) })
    await waitFor(() => expect(result.current.channels.map((c) => c.name)).toEqual(['A', 'B', 'C']))
  })
  it('syns inte i modellens listor men finns i allLists; en avstängd aktiv lista blir Alla', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [lists[0], { ...lists[0], id: 'off', name: 'Off', disabled: true }])
    setTvSettings({})
    writePluginJson(LIVE_TV_PLUGIN_ID, ACTIVE_PLAYLIST_KEY, 'off')
    const { result } = renderHook(() => useLiveTvModel())
    await waitFor(() => expect(result.current.allLists).toHaveLength(2))
    expect(result.current.lists.map((l) => l.id)).toEqual([lists[0].id])
    expect(result.current.activeSource).toBeNull()
  })
})

