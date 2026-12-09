import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetForTests, writePluginJson } from '@/lib/plugin-sdk'
import { LIVE_TV_PLUGIN_ID, getLiveTvLists, type LiveTvList } from '../live-tv-data'
import type { LiveTvModel } from '../live-tv-model'
import { HubEmptyState } from './hub-shared'
import type { TvNav } from './tv-shell'

/**
 * TOMVYN NÄR IMPORTEN MISSLYCKATS. Efter en överföring till en server kom
 * inloggningen fram men leverantören svarade "HTTP 514" — och Live TV visade
 * bara "No channels yet / lägg till en spellista", fast spellistan fanns
 * (Jerry 2026-12-08). Felet ska stå där, med ett sätt att försöka igen.
 */
const failed: LiveTvList = {
  id: 'l1', name: 'Min panel', kind: 'm3u', source: 'http://iptv.test/get.php', url: 'http://iptv.test/get.php',
  channels: [], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null,
  needsReimport: true, lastImportError: 'Xtream streams: HTTP 514',
}
const model = { channelsLoading: false } as unknown as LiveTvModel
const nav = { go: vi.fn() } as unknown as TvNav

beforeEach(() => { __resetForTests() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('tomvyn efter en misslyckad import', () => {
  it('visar vilken spellista som föll och leverantörens fel', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [failed])
    render(<HubEmptyState testId="empty" model={model} nav={nav} background="#000" />)
    expect(screen.getByTestId('empty-import-error')).toHaveTextContent('Min panel')
    expect(screen.getByTestId('empty-import-error')).toHaveTextContent('Xtream streams: HTTP 514')
    expect(screen.queryByText('No channels yet')).toBeNull()
  })

  it('Försök igen kör importen på nytt och bokför det nya utfallet', async () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [failed])
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const path = new URL(String(input), 'http://localhost').pathname
      const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' } })
      if (path === '/api/live-tv/import') { posts.push(JSON.parse(String(init?.body))); return json({ job: 'j1' }) }
      if (path === '/api/live-tv/import/status') return json({ state: 'error', error: 'Xtream streams: HTTP 403', received: 0 })
      return json({})
    }))
    render(<HubEmptyState testId="empty" model={model} nav={nav} background="#000" />)
    fireEvent.click(screen.getByTestId('empty-import-retry'))
    await waitFor(() => expect(posts).toHaveLength(1))
    expect(posts[0]).toMatchObject({ source: 'http://iptv.test/get.php' })
    await waitFor(() => expect(screen.getByTestId('empty-import-error')).toHaveTextContent('HTTP 403'))
    expect(getLiveTvLists()[0].lastImportError).toBe('Xtream streams: HTTP 403')
  })

  it('utan misslyckad import: den vanliga tomvyn', () => {
    writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [])
    render(<HubEmptyState testId="empty" model={model} nav={nav} background="#000" />)
    expect(screen.getByText('No channels yet')).toBeInTheDocument()
    expect(screen.queryByTestId('empty-import-error')).toBeNull()
  })
})
