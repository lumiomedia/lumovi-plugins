import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { setMusicSupporter } from '../../plus'
import { _emitHostFrameForTest, _resetPartyForTest, _setPartyIoForTest, getPartyState } from '../../party/party-controller'
import { PartyView, partyGuestUrl } from '../party-view'

let plus = true
let calls: Array<{ url: string; method: string; body: unknown }> = []
const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } })
const guest = { id: 'p1', name: 'Sam', color: '#3CD6A3' }

beforeEach(() => {
  __resetScopedStorage()
  _resetPartyForTest()
  plus = true
  calls = []
  setMusicSupporter({ hasFeature: (id: string) => plus && id === 'musicParty', subscribe: () => () => {}, status: async () => null })
  _setPartyIoForTest({
    fetch: (async (url: string, init: RequestInit = {}) => {
      calls.push({ url, method: init.method ?? 'GET', body: init.body ? JSON.parse(String(init.body)) : null })
      if (url === '/api/party/room' && init.method === 'POST') return json(200, { ok: true, code: 'FEST' })
      return json(200, { ok: true })
    }) as typeof fetch,
    connect: () => () => {},
  })
  vi.stubGlobal('fetch', vi.fn(async (url: string) => (url === '/api/lan-ip' ? json(200, { ip: '192.168.1.20' }) : json(404, {}))))
})
afterEach(() => { cleanup(); _setPartyIoForTest(null); vi.unstubAllGlobals() })

describe('festläget på TV:n', () => {
  it('gästens adress är 3012 på TV:ns IP med koden', () => {
    expect(partyGuestUrl('192.168.1.20', 'FEST')).toBe('http://192.168.1.20:3012/party?kod=FEST')
  })

  it('utan Plus: ingen startknapp, bara att festläget ingår i Plus', () => {
    plus = false
    render(<PartyView platform="desktop" />)
    expect(screen.queryByTestId('music-party-start')).toBeNull()
    expect(screen.getByTestId('music-party-plus').textContent).toBe('Party mode is part of Lumovi Plus.')
  })

  it('startar festen och visar QR-koden med gästens adress och rumskoden', async () => {
    render(<PartyView platform="desktop" />)
    fireEvent.click(screen.getByTestId('music-party-start'))
    await waitFor(() => expect(screen.getByTestId('music-party-code').textContent).toBe('FEST'))
    await waitFor(() => expect(screen.getByText('Or open http://192.168.1.20:3012/party?kod=FEST')).toBeTruthy())
    expect(getPartyState().open).toBe(true)
  })

  it('förslagen kan godkännas och nekas, och festen avslutas', async () => {
    render(<PartyView platform="desktop" />)
    fireEvent.click(screen.getByTestId('music-party-start'))
    await waitFor(() => expect(getPartyState().open).toBe(true))
    act(() => _emitHostFrameForTest({ code: 'FEST', status: 'open', title: null, guests: [guest], searches: [],
      pending: [{ id: 'q1', by: guest, item: { key: 'src-1:1', title: 'Dancing Queen', artist: 'ABBA' } }] }))
    expect(screen.getByTestId('music-party-pending').textContent).toContain('from Sam')
    expect(screen.getByText('1 guest')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-party-decline-q1'))
    await waitFor(() => expect(calls.find((c) => c.url === '/api/party/decide')?.body).toEqual({ id: 'q1', accept: false }))
    fireEvent.click(screen.getByTestId('music-party-end'))
    await waitFor(() => expect(calls.some((c) => c.method === 'DELETE')).toBe(true))
    expect(screen.getByTestId('music-party-start')).toBeTruthy()
  })
})
