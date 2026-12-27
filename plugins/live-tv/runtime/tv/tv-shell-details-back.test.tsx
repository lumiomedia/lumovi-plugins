import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useState } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

/*
  Kanalinfo öppnad FRÅN spelaren (Mer → Channel details) stänger spelaren och
  visar kanalens sida. Bakåt därifrån ska ta en tillbaka till kanalen man
  tittade på, inte till guiden (Jerry på Mi Boxen 2026-12-27: "tillbaka
  hamnade inte på kanalen").
*/
vi.mock('../live-tv-player', () => ({
  LiveTvPlayer: ({ channel, tv }: { channel: { name: string }; tv?: { onOpenChannelDetails(): void } }) => (
    <div data-testid="player">{channel.name}<button type="button" data-testid="open-details" onClick={() => tv?.onOpenChannelDetails()}>details</button></div>
  ),
}))

import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, type LiveTvList } from '../live-tv-data'
import { LiveTvTvShell } from './tv-shell'

const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const list: LiveTvList = { id: 'l1', name: 'Xtream', channels: [ch('A'), ch('B')], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }

afterEach(cleanup)
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(true)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [])
  seedLiveTvIndex()
})

/** Värden äger sidans parametrar: skalet ber om en vy, värden ger den tillbaka. */
function Host() {
  const [params, setParams] = useState<Record<string, string>>({})
  return <LiveTvTvShell pageId="live-tv-browse" params={params} onNavigate={(target: { pageId: string; params: Record<string, string> }) => setParams(target.params)} onOpenDetails={() => {}} />
}

async function playChannelOne() {
  vi.useFakeTimers()
  fireEvent.keyDown(window, { key: '1' })
  act(() => { vi.advanceTimersByTime(1500) })
  vi.useRealTimers()
  await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('A'))
}

describe('LiveTvTvShell: Bakåt från kanalinfo öppnad ur spelaren', () => {
  it('tar en tillbaka till kanalen som spelades', async () => {
    render(<Host />)
    await playChannelOne()
    fireEvent.click(screen.getByTestId('open-details'))
    await waitFor(() => expect(screen.queryByTestId('player')).toBeNull())
    await waitFor(() => expect(screen.getByTestId('channel-view-root')).toBeTruthy())
    fireEvent.keyDown(window, { key: 'Backspace' })
    await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('A'))
    expect(screen.queryByTestId('channel-view-root')).toBeNull()
  })
})
