import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'

vi.mock('../live-tv-player', () => ({ LiveTvPlayer: () => <div data-testid="player" /> }))
const external = vi.hoisted(() => ({ open: vi.fn(async (_url: string) => {}) }))
vi.mock('@/lib/plugin-sdk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  openStreamInExternalPlayer: external.open,
  getAccent: undefined, setAccent: undefined, ACCENT_PRESETS: undefined,
  activeProfileHasPin: () => true,
  verifyActiveProfilePin: async () => true,
}))

import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, channelKey, type LiveTvList } from '../live-tv-data'
import { LiveTvTvShell } from './tv-shell'
import { setTvSettings } from './tv-settings-store'
import { getChannelHistory } from '../channel-history'

const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const list: LiveTvList = { id: 'l1', name: 'X', channels: [ch('A'), ch('B')], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }

afterEach(cleanup)
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(true)
  external.open.mockClear()
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [channelKey(ch('A')), channelKey(ch('B'))])
  seedLiveTvIndex()
})

const mount = () =>
  render(<LiveTvTvShell {...({ pageId: 'live-tv-browse', params: { view: 'favs' }, onNavigate: () => {}, onOpenDetails: () => {} } as unknown as ComponentProps<typeof LiveTvTvShell>)} />)

const holdFirstCard = () => {
  vi.useFakeTimers()
  const card = screen.getAllByTestId('fav-card')[0]
  fireEvent.keyDown(card, { key: 'Enter' })
  act(() => { vi.advanceTimersByTime(700) })
  fireEvent.keyUp(card, { key: 'Enter' })
  vi.useRealTimers()
}

describe('extern spelare i kanalens hållmeny (2026-12-13)', () => {
  it('öppnar kanalens ström i den externa spelaren', async () => {
    mount()
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    holdFirstCard()
    fireEvent.click(await screen.findByText('Open in external player'))
    expect(external.open).toHaveBeenCalledWith('http://x/A')
  })

  it('en låst kanal har inget sådant val (PIN:en går inte att gå runt)', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_channels_v1', [channelKey(ch('A'))])
    mount()
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    holdFirstCard()
    await screen.findByText('Hide channel')
    expect(screen.queryByText('Open in external player')).toBeNull()
  })
})

describe('öppna alltid i annan spelare (2026-12-13)', () => {
  afterEach(() => setTvSettings({ alwaysExternal: false }))

  it('av: kanalen spelas i Lumovi', async () => {
    mount()
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    fireEvent.click(screen.getAllByTestId('fav-card')[0])
    expect(await screen.findByTestId('player')).toBeTruthy()
    expect(external.open).not.toHaveBeenCalled()
  })

  it('på: kanalen går till den externa spelaren och hamnar i senaste', async () => {
    setTvSettings({ alwaysExternal: true })
    mount()
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    fireEvent.click(screen.getAllByTestId('fav-card')[0])
    await waitFor(() => expect(external.open).toHaveBeenCalledWith('http://x/A'))
    await waitFor(() => expect(getChannelHistory()[0]?.key).toBe(channelKey(ch('A'))))
    expect(screen.queryByTestId('player')).toBeNull()
  })

  it('på men den externa spelaren misslyckas: Lumovi spelar kanalen', async () => {
    setTvSettings({ alwaysExternal: true })
    external.open.mockRejectedValueOnce(new Error('no player'))
    mount()
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    fireEvent.click(screen.getAllByTestId('fav-card')[0])
    expect(await screen.findByTestId('player')).toBeTruthy()
  })
})
