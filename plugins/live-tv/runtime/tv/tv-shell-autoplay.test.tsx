import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'

vi.mock('../live-tv-player', () => ({
  LiveTvPlayer: ({ channel }: { channel: { name: string } }) => <div data-testid="player">{channel.name}</div>,
}))
vi.mock('@/lib/plugin-sdk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  getAccent: undefined, setAccent: undefined, ACCENT_PRESETS: undefined,
  createVideoSurface: undefined, getVideoSurfaceCapabilities: undefined, closeAllAuxSurfaces: undefined,
  activeProfileHasPin: () => true,
  verifyActiveProfilePin: async () => true,
}))

import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, channelKey, type LiveTvList } from '../live-tv-data'
import { encodeChannelParams } from '../live-tv-shell'
import { LiveTvTvShell } from './tv-shell'

const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const list: LiveTvList = { id: 'l1', name: 'X', channels: [ch('A'), ch('B')], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }

afterEach(cleanup)
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(true)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  seedLiveTvIndex()
})

const mount = (params: Record<string, string>, onNavigate = vi.fn()) => {
  render(<LiveTvTvShell {...({ pageId: 'live-tv-browse', params, onNavigate, onOpenDetails: () => {} } as unknown as ComponentProps<typeof LiveTvTvShell>)} />)
  return onNavigate
}

describe('Live TV-sidan: hemradens kort (autoplay, 2026-12-13)', () => {
  it('spelar kanalen direkt och tar sedan bort autoplay', async () => {
    const onNavigate = mount({ view: 'hub', autoplay: '1', ...encodeChannelParams(ch('B')) })
    expect(await screen.findByTestId('player')).toHaveTextContent('B')
    expect(onNavigate).toHaveBeenCalledWith({ pageId: 'live-tv-browse', params: { view: 'hub' } })
  })

  it('en låst kanal går via PIN-grinden, inte direkt till spelaren', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_channels_v1', [channelKey(ch('B'))])
    mount({ view: 'hub', autoplay: '1', ...encodeChannelParams(ch('B')) })
    await waitFor(() => expect(screen.getByRole('dialog', { name: 'Enter PIN' })).toBeInTheDocument())
    expect(screen.queryByTestId('player')).toBeNull()
  })
})
