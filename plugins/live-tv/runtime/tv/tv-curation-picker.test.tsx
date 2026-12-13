import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { TvCurationPicker } from './tv-curation-picker'
import { LIVE_TV_PLUGIN_ID, getLiveTvLists, type LiveTvList } from '../live-tv-data'

const SOURCE = 'http://x/p.m3u'
const list: LiveTvList = {
  id: 'l1', name: 'Lista', createdAt: '2026-01-01', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null,
  kind: 'm3u', source: SOURCE, url: SOURCE,
  groups: [{ name: 'Sport', count: 5 }, { name: 'News', count: 3 }],
}
const nav = { pushLayer: () => () => {} } as never
const keyboard = { available: true, node: null, ask: (_t: string, _v: string, cb: (value: string) => void) => cb('Mix') } as never

beforeEach(() => {
  __resetForTests()
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ groups: list.groups }) })))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('TvCurationPicker', () => {
  it('OK på en grupprad döljer den, Spara skriver', async () => {
    const onClose = vi.fn()
    render(<TvCurationPicker nav={nav} list={list} mode="settings" keyboard={keyboard} onClose={onClose} />)
    fireEvent.click(await screen.findByTestId('curation-row-News'))
    fireEvent.click(screen.getByTestId('curation-save'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(getLiveTvLists()[0].curation).toEqual({ hidden: ['News'], merges: [] })
  })
  it('Invertera: dolda blir synliga och synliga dolda', async () => {
    const onClose = vi.fn()
    render(<TvCurationPicker nav={nav} list={list} mode="settings" keyboard={keyboard} onClose={onClose} />)
    fireEvent.click(await screen.findByTestId('curation-row-News'))
    fireEvent.click(screen.getByTestId('curation-invert'))
    fireEvent.click(screen.getByTestId('curation-save'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(getLiveTvLists()[0].curation).toEqual({ hidden: ['Sport'], merges: [] })
  })
  it('Slå ihop-läge: markera två, Klar frågar efter namn och skapar mergen', async () => {
    render(<TvCurationPicker nav={nav} list={list} mode="settings" keyboard={keyboard} onClose={() => {}} />)
    fireEvent.click(await screen.findByTestId('curation-merge-mode'))
    fireEvent.click(screen.getByTestId('curation-row-Sport'))
    fireEvent.click(screen.getByTestId('curation-row-News'))
    fireEvent.click(screen.getByTestId('curation-merge-done'))
    expect(await screen.findByText('Mix')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('curation-save'))
    await waitFor(() => expect(getLiveTvLists()[0].curation?.merges).toEqual([{ name: 'Mix', groups: ['Sport', 'News'] }]))
  })
  it('Hoppa över skriver bara curationSeen', async () => {
    const onClose = vi.fn()
    render(<TvCurationPicker nav={nav} list={list} mode="after-import" keyboard={keyboard} onClose={onClose} />)
    fireEvent.click(await screen.findByTestId('curation-skip'))
    await waitFor(() => expect(onClose).toHaveBeenCalled())
    expect(getLiveTvLists()[0].curationSeen).toBe(true)
    expect(getLiveTvLists()[0].curation).toBeUndefined()
  })

  describe('landsfiltret (2026-12-13)', () => {
    const countryList: LiveTvList = {
      ...list,
      groups: [{ name: 'Live: Sweden', count: 717 }, { name: 'Live: Live Events', count: 75 }, { name: 'Live: Germany', count: 19 }, { name: 'Live: United Kingdom', count: 1 }],
    }
    beforeEach(() => {
      writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [countryList])
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ groups: countryList.groups }) })))
    })
    it('"Bara Sverige" sätter filtret i ett steg och döljer de andra ländernas grupper', async () => {
      render(<TvCurationPicker nav={nav} list={countryList} mode="settings" keyboard={keyboard} onClose={() => {}} />)
      const only = await screen.findByTestId('curation-country-only')
      expect(only).toHaveTextContent('Sweden')
      fireEvent.click(only)
      expect(screen.queryByTestId('curation-row-Live: Germany')).toBeNull()
      expect(screen.getByTestId('curation-row-Live: Live Events')).toBeInTheDocument()
      fireEvent.click(screen.getByTestId('curation-save'))
      await waitFor(() => expect(getLiveTvLists()[0].curation?.countries).toEqual(['SE']))
    })
    it('en landsrad växlar landet; alla länder påslagna = inget filter', async () => {
      render(<TvCurationPicker nav={nav} list={countryList} mode="settings" keyboard={keyboard} onClose={() => {}} />)
      fireEvent.click(await screen.findByTestId('curation-country-DE'))
      fireEvent.click(screen.getByTestId('curation-save'))
      await waitFor(() => expect(getLiveTvLists()[0].curation?.countries).toEqual(['SE', 'UK']))
    })
    it('utan flera länder visas ingen landsdel', async () => {
      writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
      vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, status: 200, json: async () => ({ groups: list.groups }) })))
      render(<TvCurationPicker nav={nav} list={list} mode="settings" keyboard={keyboard} onClose={() => {}} />)
      await screen.findByTestId('curation-row-News')
      expect(screen.queryByTestId('curation-country-only')).toBeNull()
    })
  })
})
