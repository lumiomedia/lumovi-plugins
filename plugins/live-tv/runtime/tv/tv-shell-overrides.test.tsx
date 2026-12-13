import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import type { ComponentProps } from 'react'

vi.mock('../live-tv-player', () => ({ LiveTvPlayer: (props: { channel?: { name: string } }) => <div data-testid="player">{props.channel?.name}</div> }))

import { __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, channelKey, type LiveTvList } from '../live-tv-data'
import { getChannelOverrides, setChannelName, setChannelNumber } from '../channel-overrides'
import { getChannelEpgShifts, setChannelEpgShift } from '../epg-shift'
import { epgLinkFor, setEpgLink } from '../epg-link'
import { LiveTvTvShell } from './tv-shell'

const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const list: LiveTvList = { id: 'l1', name: 'X', channels: [ch('A'), ch('B')], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }

afterEach(cleanup)
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(true)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [channelKey(ch('A')), channelKey(ch('B'))])
  seedLiveTvIndex()
})

const mount = (params: Record<string, string>) =>
  render(<LiveTvTvShell {...({ pageId: 'live-tv-browse', params, onNavigate: () => {}, onOpenDetails: () => {} } as unknown as ComponentProps<typeof LiveTvTvShell>)} />)

const holdFirstCard = () => {
  vi.useFakeTimers()
  const card = screen.getAllByTestId('fav-card')[0]
  fireEvent.keyDown(card, { key: 'Enter' })
  act(() => { vi.advanceTimersByTime(700) })
  fireEvent.keyUp(card, { key: 'Enter' })
  vi.useRealTimers()
}

describe('dölj och byt namn i kanalens hållmeny', () => {
  it('Dölj kanal tar bort den ur favoriterna och sparar den som dold', async () => {
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    holdFirstCard()
    fireEvent.click(await screen.findByText('Hide channel'))
    expect(getChannelOverrides().hidden).toEqual([channelKey(ch('A'))])
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(1))
    expect(screen.getByTestId('shell-toast')).toHaveTextContent('A is hidden')
  })

  it('en dold favorit hämtas inte som extra och syns varken i favoriterna eller historiken', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_overrides_v1', { hidden: [channelKey(ch('B'))], names: {} })
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(1))
    await new Promise((r) => setTimeout(r, 150))
    expect(screen.getAllByTestId('fav-card')).toHaveLength(1)
  })

  it('ett eget namn visas, och nyckeln (favoriten) följer med', async () => {
    setChannelName(channelKey(ch('B')), 'Bee Sport')
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    expect(screen.getAllByTestId('fav-card')[1]).toHaveTextContent('Bee Sport')
  })

  it('Inställningar → Innehåll visar dolda kanaler; Visa tar tillbaka dem', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'channel_overrides_v1', { hidden: [channelKey(ch('A'))], names: {} })
    mount({ view: 'settings', tab: 'content' })
    const row = await screen.findByTestId(`hidden-channel-${channelKey(ch('A'))}`)
    expect(row).toHaveTextContent('A')
    fireEvent.click(row)
    expect(getChannelOverrides().hidden).toEqual([])
  })
})

describe('eget kanalnummer (2026-12-13)', () => {
  const openNumberPrompt = async () => {
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    holdFirstCard()
    fireEvent.click(await screen.findByText('Channel number'))
    return screen.findByTestId('tv-keyboard-input')
  }
  const done = () => fireEvent.click(screen.getByText('Done'))

  it('hållmenyn sätter numret på kanalen', async () => {
    const input = await openNumberPrompt()
    fireEvent.change(input, { target: { value: ' 42 ' } })
    done()
    expect(getChannelOverrides().numbers).toEqual({ [channelKey(ch('A'))]: 42 })
  })

  it('tomt fält tar bort numret', async () => {
    setChannelNumber(channelKey(ch('A')), 42)
    const input = await openNumberPrompt()
    expect(input).toHaveValue('42')
    fireEvent.change(input, { target: { value: '' } })
    done()
    expect(getChannelOverrides().numbers).toEqual({})
  })

  it('ogiltigt nummer sparas inte och ger ett besked', async () => {
    const input = await openNumberPrompt()
    fireEvent.change(input, { target: { value: 'abc' } })
    done()
    expect(getChannelOverrides().numbers).toEqual({})
    expect(screen.getByTestId('shell-toast')).toHaveTextContent('Enter a number from 1 to 9999')
  })

  it('sifferknapparna zappar till det egna numret, före favoritplatsen', async () => {
    setChannelNumber(channelKey(ch('B')), 1)
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    fireEvent.keyDown(window, { key: '1' })
    fireEvent.keyDown(window, { key: 'Enter' })
    await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('B'))
  })

  it('Inställningar → Innehåll listar egna nummer; raden tar bort numret', async () => {
    setChannelNumber(channelKey(ch('B')), 42)
    mount({ view: 'settings', tab: 'content' })
    const row = await screen.findByTestId(`numbered-channel-${channelKey(ch('B'))}`)
    expect(row).toHaveTextContent('42')
    expect(row).toHaveTextContent('B')
    expect(screen.queryByText('No hidden or renamed channels')).toBeNull()
    fireEvent.click(row)
    expect(getChannelOverrides().numbers).toEqual({})
  })
})

describe('guidens tid per kanal (2026-12-13)', () => {
  afterEach(() => setChannelEpgShift(channelKey(ch('A')), 0))
  const openPicker = async () => {
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    holdFirstCard()
    fireEvent.click(await screen.findByText('Guide time for this channel'))
    return screen.findByTestId('channel-epg-shift-picker')
  }

  it('hållmenyn öppnar väljaren; ett val sparas på kanalen', async () => {
    await openPicker()
    fireEvent.click(screen.getByTestId('channel-epg-shift-60'))
    expect(getChannelEpgShifts()).toEqual({ [channelKey(ch('A'))]: 60 })
    await waitFor(() => expect(screen.queryByTestId('channel-epg-shift-picker')).toBeNull())
  })

  it('nuvarande värde är markerat; 0 tar bort förskjutningen', async () => {
    setChannelEpgShift(channelKey(ch('A')), -90)
    await openPicker()
    expect(screen.getByTestId('channel-epg-shift--90')).toHaveTextContent('✓')
    fireEvent.click(screen.getByTestId('channel-epg-shift-0'))
    expect(getChannelEpgShifts()).toEqual({})
  })

  it('Inställningar → Innehåll listar kanaler med egen tid; raden tar bort den', async () => {
    setChannelEpgShift(channelKey(ch('A')), 60)
    mount({ view: 'settings', tab: 'content' })
    const row = await screen.findByTestId(`shifted-channel-${channelKey(ch('A'))}`)
    expect(row).toHaveTextContent('+1 h')
    fireEvent.click(row)
    expect(getChannelEpgShifts()).toEqual({})
  })
})


describe('guide för kanalen (2026-12-13)', () => {
  const plus = ch('TV4 +1 HD')
  const orig = ch('TV4 HD')
  const other = ch('SVT1')
  beforeEach(() => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [{ ...list, channels: [plus, orig, other] }])
    writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [channelKey(plus), channelKey(orig)])
    seedLiveTvIndex()
  })
  afterEach(() => setEpgLink(channelKey(plus), { kind: 'auto' }))
  const openPicker = async () => {
    mount({ view: 'favs' })
    await waitFor(() => expect(screen.getAllByTestId('fav-card')).toHaveLength(2))
    holdFirstCard()
    fireEvent.click(await screen.findByText('Guide for this channel'))
    return screen.findByTestId('channel-epg-link-picker')
  }

  it('föreslår kanaler med liknande namn; ett val kopplar guiden', async () => {
    await openPicker()
    expect(screen.queryByTestId(`channel-epg-link-ch-${channelKey(other)}`)).toBeNull()
    expect(screen.getByTestId('channel-epg-link-auto')).toHaveTextContent('✓')
    fireEvent.click(screen.getByTestId(`channel-epg-link-ch-${channelKey(orig)}`))
    expect(epgLinkFor(channelKey(plus))).toEqual({ kind: 'channel', key: channelKey(orig) })
    await waitFor(() => expect(screen.queryByTestId('channel-epg-link-picker')).toBeNull())
  })

  it('Ingen guide sparas', async () => {
    await openPicker()
    fireEvent.click(screen.getByTestId('channel-epg-link-none'))
    expect(epgLinkFor(channelKey(plus))).toEqual({ kind: 'none' })
  })

  it('Inställningar → Innehåll listar kopplade kanaler; raden återställer', async () => {
    setEpgLink(channelKey(plus), { kind: 'channel', key: channelKey(orig) })
    mount({ view: 'settings', tab: 'content' })
    const row = await screen.findByTestId(`guided-channel-${channelKey(plus)}`)
    expect(row).toHaveTextContent('Guide from TV4 HD')
    fireEvent.click(row)
    expect(epgLinkFor(channelKey(plus))).toEqual({ kind: 'auto' })
  })
})
