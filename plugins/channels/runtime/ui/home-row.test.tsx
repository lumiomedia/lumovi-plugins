import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const storage = new Map<string, unknown>()
const lib = {
  items: [{ key: 'm1', kind: 'movie', tmdbId: 1, title: 'Alien', year: 1979, genres: [], runtimeMin: 117 }] as unknown[],
  kids: false,
}
vi.mock('@/lib/plugin-sdk', () => ({
  waitForStartIdle: () => Promise.resolve(),
  readPluginJson: (_id: string, key: string, fallback: unknown) => storage.get(key) ?? fallback,
  removePluginStorageItem: (_id: string, key: string) => { storage.delete(key) },
  writePluginJson: (_id: string, key: string, value: unknown) => { storage.set(key, value) },
  onPluginStorageChanged: () => () => {},
  queryLibrary: async () => ({ items: lib.items }),
  isKidsProfileActive: () => lib.kids,
  onKidsSettingsChanged: () => () => {},
  kidsAllowedTitles: async (items: Array<{ type: string; id: number }>) => new Map(items.map((i) => [`${i.type}:${i.id}`, i.id < 100] as const)),
  getMovieWatchlist: () => [],
  getWatchlist: () => [],
  fetchLibraryStatus: async () => ({ total: 1, sources: [] }),
  channelResolveLibraryPlayback: async () => null,
  channelResolveTitleStream: async () => null,
  hasChannelHost: () => true,
  useTvMode: () => false,
  useLang: () => ({ lang: 'sv' }),
  resolvePluginText: (t: { sv: string }) => t.sv,
  getPluginHomeRowTrackClass: () => 'grid',
}))

import { ChannelsHomeRow } from './home-row'
import { resetSourceSignatures } from '../host'
import { createChannel, emptyDraft } from '../model/channel'
import { __resetKidsForTests } from '../kids'

afterEach(cleanup)
beforeEach(() => {
  storage.clear(); resetSourceSignatures(); __resetKidsForTests(); lib.kids = false
  lib.items = [{ key: 'm1', kind: 'movie', tmdbId: 1, title: 'Alien', year: 1979, genres: [], runtimeMin: 117 }]
})

describe('hemradens komponent', () => {
  it('döljs utan kanaler på hemmet', () => {
    const { container } = render(<ChannelsHomeRow onNavigate={() => {}} />)
    expect(container.firstChild).toBeNull()
  })

  it('visar ett fokusbart kort som öppnar kanalen live', async () => {
    const ch = { ...createChannel({ ...emptyDraft(), name: 'Film', sources: ['library'] }, [], 1, () => 0.1), id: 'k1' }
    storage.set('channels', [ch])
    const onNavigate = vi.fn()
    render(<ChannelsHomeRow onNavigate={onNavigate} />)
    expect(screen.getByRole('heading', { name: 'Sänds nu på LumoviTV' })).toBeTruthy()
    const card = await screen.findByRole('button', { name: /Alien/ })
    expect(card.hasAttribute('data-f')).toBe(true)
    fireEvent.click(card)
    expect(onNavigate).toHaveBeenCalledWith({ pageId: 'channels', params: { channelId: 'k1', play: 'live' } })
    fireEvent.click(screen.getByRole('button', { name: /VISA TABLÅ/ }))
    expect(onNavigate).toHaveBeenLastCalledWith({ pageId: 'channels' })
    await waitFor(() => expect(screen.getByText(/MIN KVAR/)).toBeTruthy())
  })

  it('en sparad kanal som bara byggdes av molnkällan kraschar inte: kortet säger att källan inte stöds längre', async () => {
    const ch = { ...createChannel({ ...emptyDraft(), name: 'Moln', sources: ['library'] }, [], 1, () => 0.1), id: 'k2', sources: ['older-cloud-id'] }
    storage.set('channels', [ch])
    render(<ChannelsHomeRow onNavigate={() => {}} />)
    await waitFor(() => expect(screen.getByText('Den här källan stöds inte längre')).toBeTruthy())
  })
})

describe('hemraden i barnprofilen', () => {
  beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => ({ ok: false, json: async () => ({}) }))) })
  afterEach(() => { vi.unstubAllGlobals() })
  const mommy = { key: 'm2', kind: 'movie', tmdbId: 500, title: 'Mommy', year: 2014, genres: [], runtimeMin: 139 }

  it('visar bara godkända titlar och döljer en kanal utan godkända titlar', async () => {
    lib.kids = true
    lib.items = [lib.items[0], mommy]
    const all = { ...createChannel({ ...emptyDraft(), name: 'Film', sources: ['library'] }, [], 1, () => 0.1), id: 'k1' }
    const onlyMommy = { ...createChannel({ ...emptyDraft(), name: 'Mamma', sources: ['library'], titles: [{ kind: 'movie' as const, tmdbId: 500, title: 'Mommy' }] }, [all], 2, () => 0.2), id: 'k2' }
    storage.set('channels', [all, onlyMommy])
    const { container } = render(<ChannelsHomeRow onNavigate={() => {}} />)
    await screen.findByRole('button', { name: /Alien/ })
    await new Promise((r) => setTimeout(r, 20))
    expect(container.textContent).not.toMatch(/Mommy/)
    expect(container.querySelector('[data-channel-card="k2"]')).toBeNull()
  })

  it('hela raden döljs när ingen kanal har något godkänt', async () => {
    lib.kids = true
    lib.items = [mommy]
    storage.set('channels', [{ ...createChannel({ ...emptyDraft(), name: 'Film', sources: ['library'] }, [], 1, () => 0.1), id: 'k1' }])
    const { container } = render(<ChannelsHomeRow onNavigate={() => {}} />)
    await new Promise((r) => setTimeout(r, 50))
    expect(container.textContent).not.toMatch(/Mommy/)
    expect(container.querySelector('[data-channels-home-row]')).toBeNull()
  })
})
