import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const host = vi.hoisted(() => ({
  sync: vi.fn(async (_items: unknown[], _opts?: unknown) => true),
  bridge: true,
  kinds: false,
  lang: 'sv',
  openListener: null as ((id: string) => void) | null,
  open: vi.fn((_req: unknown) => {}),
}))
vi.mock('@/lib/plugin-sdk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  get syncTvChannelRow() { return host.bridge ? host.sync : undefined },
  get TV_CHANNEL_ROW_KINDS() { return host.kinds ? ['favorites', 'recent'] : undefined },
  readStoredLang: () => host.lang,
  onTvChannelRowOpen: (fn: (id: string) => void) => { host.openListener = fn; return () => { host.openListener = null } },
  requestOpenBrowsePage: host.open,
}))
vi.mock('./channel-resolver', () => ({
  resolveChannelKeys: async (keys: readonly string[]) => keys.map((key) => {
    const [name, url] = key.split('::')
    return { key, name, url, group: name === 'Kids' ? 'Barn' : 'G', logo: `https://logo.example/${name}.png`, tvgId: null, number: 1, tvgIdResolved: null }
  }),
}))

import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID } from './live-tv-data'
import { channelRowId, startAndroidTvChannelRow } from './android-tv-row'

const key = (name: string) => `${name}::http://u:p@panel/${name}`
let stop: () => void = () => {}
beforeEach(() => { __resetForTests(); host.bridge = true; host.kinds = false; host.sync.mockClear(); host.open.mockClear(); vi.useFakeTimers() })
afterEach(() => { stop(); vi.useRealTimers() })

describe('channelRowId', () => {
  it('opakt och stabilt: ch- + 16 hex, utan något av nyckeln', () => {
    const id = channelRowId(key('SVT1'))
    expect(id).toMatch(/^ch-[0-9a-f]{16}$/)
    expect(channelRowId(key('SVT1'))).toBe(id)
    expect(channelRowId(key('TV4'))).not.toBe(id)
  })
})

describe('startAndroidTvChannelRow', () => {
  it('skickar favoriterna utan låsta kanaler och utan nyckeln', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1'), key('Kids'), key('TV4')])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_groups_v1', ['Barn'])
    stop = startAndroidTvChannelRow()
    await vi.advanceTimersByTimeAsync(3000)
    expect(host.sync).toHaveBeenCalledTimes(1)
    const items = host.sync.mock.calls[0]![0]
    expect(items).toEqual([
      { id: channelRowId(key('SVT1')), title: 'SVT1', logoUrl: 'https://logo.example/SVT1.png' },
      { id: channelRowId(key('TV4')), title: 'TV4', logoUrl: 'https://logo.example/TV4.png' },
    ])
    expect(JSON.stringify(items)).not.toContain('panel')
  })

  it('en ändrad favoritlista skickas igen', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1')])
    stop = startAndroidTvChannelRow()
    await vi.advanceTimersByTimeAsync(3000)
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [])
    await vi.advanceTimersByTimeAsync(3000)
    expect(host.sync).toHaveBeenLastCalledWith([])
  })

  it('skickas igen var 30:e minut, så en raderad kanal kommer tillbaka', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1')])
    stop = startAndroidTvChannelRow()
    await vi.advanceTimersByTimeAsync(3000)
    expect(host.sync).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(30 * 60_000)
    expect(host.sync).toHaveBeenCalledTimes(2)
  })

  it('ett tryck på startskärmen öppnar Live TV och spelar kanalen', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1'), key('TV4')])
    stop = startAndroidTvChannelRow()
    host.openListener!(channelRowId(key('TV4')))
    await vi.advanceTimersByTimeAsync(0)
    expect(host.open).toHaveBeenCalledWith({
      pageId: 'live-tv-browse',
      params: { view: 'hub', autoplay: '1', url: 'http://u:p@panel/TV4', name: 'TV4', logo: 'https://logo.example/TV4.png', group: 'G', tvgId: '' },
    })
  })

  it('utan värdens brygga (äldre app): ingenting', async () => {
    host.bridge = false
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1')])
    stop = startAndroidTvChannelRow()
    await vi.advanceTimersByTimeAsync(3000)
    expect(host.sync).not.toHaveBeenCalled()
  })
})

describe('senaste kanaler som egen rad (2026-12-13)', () => {
  const hist = (name: string, at: number) => ({ key: key(name), name, url: `http://u:p@panel/${name}`, group: name === 'Kids' ? 'Barn' : 'G', logo: null, tvgId: null, listId: null, watchedAt: at })

  it('en värd med flera rader får de senaste, utan låsta, med översatt namn', async () => {
    host.kinds = true
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1')])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_history_v1', [hist('TV4', 3), hist('Kids', 2), hist('SVT2', 1)])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'locked_groups_v1', ['Barn'])
    stop = startAndroidTvChannelRow()
    await vi.advanceTimersByTimeAsync(3000)
    const recent = host.sync.mock.calls.find((call) => (call[1] as { row?: string } | undefined)?.row === 'recent')
    expect(recent).toBeTruthy()
    expect(recent![0]).toEqual([
      { id: channelRowId(key('TV4')), title: 'TV4', logoUrl: 'https://logo.example/TV4.png' },
      { id: channelRowId(key('SVT2')), title: 'SVT2', logoUrl: 'https://logo.example/SVT2.png' },
    ])
    expect(recent![1]).toEqual({ row: 'recent', name: 'Senaste kanaler' })
  })

  it('en äldre värd (utan radlistan) får aldrig de senaste — de hade skrivit över favoriterna', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [key('SVT1')])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_history_v1', [hist('TV4', 3)])
    stop = startAndroidTvChannelRow()
    await vi.advanceTimersByTimeAsync(3000)
    expect(host.sync).toHaveBeenCalledTimes(1)
    expect(host.sync.mock.calls[0]![1]).toBeUndefined()
  })

  it('ett tryck på en senaste kanal spelar den', async () => {
    host.kinds = true
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_history_v1', [hist('TV4', 3)])
    stop = startAndroidTvChannelRow()
    host.openListener!(channelRowId(key('TV4')))
    await vi.advanceTimersByTimeAsync(10)
    expect(host.open).toHaveBeenCalledTimes(1)
  })
})
