import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'

const resolver = vi.hoisted(() => ({
  resolve: vi.fn(async (keys: readonly string[]) => keys.map((key) => ({ key, name: key.toUpperCase(), url: `http://x/${key}`, group: 'G', logo: null, tvgId: null, number: 1, tvgIdResolved: null }))),
}))
vi.mock('../channel-resolver', () => ({
  resolveChannelKeys: resolver.resolve,
  getResolvedChannels: () => ({}),
}))

import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from '../live-tv-data'
import { LiveTvPlugin } from '../index'
import { ChannelHomeRow, homeRowChannelKeys } from './channel-home-rows'

beforeEach(() => { __resetForTests(); resolver.resolve.mockClear() })
afterEach(cleanup)

const entry = (key: string, watchedAt: number) => ({ key, name: key, url: `http://x/${key}`, group: 'G', logo: null, tvgId: null, listId: null, watchedAt })

describe('homeRowChannelKeys', () => {
  it('favoriter i sin ordning, utan dolda, högst count', () => {
    expect(homeRowChannelKeys('favorites', { pinned: ['a', 'b', 'c', 'd'], history: [], hidden: ['b'], count: 2 })).toEqual(['a', 'c'])
  })
  it('senaste: nyast först, en gång per kanal, utan dolda', () => {
    const history = [entry('x', 3), entry('y', 2), entry('x', 1), entry('z', 0)]
    expect(homeRowChannelKeys('recent', { pinned: [], history, hidden: ['z'], count: 10 })).toEqual(['x', 'y'])
  })
})

describe('raden', () => {
  it('Favoritkanaler: kort med kanalnamnet; klick öppnar Live TV och spelar kanalen', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', ['a', 'b'])
    const onNavigate = vi.fn()
    render(<ChannelHomeRow kind="favorites" onNavigate={onNavigate} />)
    const card = await screen.findByRole('button', { name: 'A' })
    expect(screen.getByRole('heading', { name: 'Favourite channels' })).toBeInTheDocument()
    expect(screen.getAllByTestId('lt-home-channel-card')).toHaveLength(2)
    expect(card).toHaveAttribute('data-f')
    expect(card.className).toContain('focus-card-ring')
    expect(card.closest('[data-row]')).not.toBeNull()
    fireEvent.click(card)
    expect(onNavigate).toHaveBeenCalledWith({
      pageId: 'live-tv-browse',
      params: { view: 'hub', autoplay: '1', url: 'http://x/a', name: 'A', logo: '', group: 'G', tvgId: '' },
    })
  })

  it('låsta kanaler (egen spärr eller låst grupp) visas inte på Hem', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', ['a', 'b'])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_channels_v1', ['a'])
    render(<ChannelHomeRow kind="favorites" onNavigate={() => {}} />)
    expect(await screen.findByRole('button', { name: 'B' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'A' })).toBeNull()
  })

  it('inga favoriter: ingen rad alls', async () => {
    const { container } = render(<ChannelHomeRow kind="favorites" onNavigate={() => {}} />)
    await new Promise((r) => setTimeout(r, 0))
    expect(container.innerHTML).toBe('')
    expect(resolver.resolve).not.toHaveBeenCalled()
  })

  it('Senaste kanaler läser historiken', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_history_v1', [entry('k', 5)])
    render(<ChannelHomeRow kind="recent" onNavigate={() => {}} />)
    expect(await screen.findByRole('heading', { name: 'Recent channels' })).toBeInTheDocument()
    expect(resolver.resolve).toHaveBeenCalledWith(['k'])
  })
})

describe('registreringen', () => {
  it('två Live TV-rader i radväljaren, ingen visas av sig själv', () => {
    const rows: Array<Record<string, unknown>> = []
    const sources: Array<Record<string, unknown>> = []
    LiveTvPlugin.register({
      registerBootstrap: () => {}, registerSettingsSection: () => {}, registerHomeOverride: () => {}, registerBrowsePage: () => {},
      registerHomeRow: (row: Record<string, unknown>) => { rows.push(row) },
      registerHomeSource: (source: Record<string, unknown>) => { sources.push(source) },
    } as never)
    const mine = sources.filter((s) => String(s.id).startsWith('live-tv-'))
    expect(mine.map((s) => s.id)).toEqual(['live-tv-favorite-channels', 'live-tv-recent-channels'])
    expect(mine[0]!.label).toMatchObject({ en: 'Live TV: Favourite channels', sv: 'Live TV: Favoritkanaler' })
    const myRows = rows.filter((r) => mine.some((s) => s.rowId === r.id))
    expect(myRows).toHaveLength(2)
    expect(myRows.every((r) => r.showOnHome === false)).toBe(true)
  })
})
