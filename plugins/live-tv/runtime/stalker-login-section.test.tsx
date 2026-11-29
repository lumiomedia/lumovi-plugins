import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetForTests } from '@/lib/plugin-sdk'
import { getLiveTvLists, getXtreamLogins } from './live-tv-data'
import { getStalkerLogins } from './stalker-logins'
import { StalkerLoginSection } from './stalker-login-section'

beforeEach(() => { __resetForTests() })
afterEach(() => { cleanup(); vi.unstubAllGlobals() })

const json = (body: unknown, status = 200) => Promise.resolve({ ok: status < 400, status, json: async () => body } as unknown as Response)

function stubHost(testReply: unknown) {
  const calls: string[] = []
  vi.stubGlobal('fetch', ((input: RequestInfo | URL) => {
    const raw = typeof input === 'string' ? input : String(input)
    const path = new URL(raw, 'http://localhost').pathname
    calls.push(path)
    if (path === '/api/stalker/test') return json(testReply)
    if (path === '/api/stalker/register') return json({}, 204)
    if (path === '/api/live-tv/import') return json({ job: 'job-1' })
    if (path === '/api/live-tv/import/status') return json({ state: 'done', received: 3, total: 3, result: { total: 3, groups: [], urlTvg: null, truncated: false } })
    return json({})
  }) as typeof fetch)
  return calls
}

function fill(mac = '00:1A:79:12:34:56') {
  fireEvent.change(screen.getByLabelText('Portal URL'), { target: { value: 'http://portal.test:8080/c/' } })
  fireEvent.change(screen.getByLabelText('MAC address'), { target: { value: mac } })
}

describe('StalkerLoginSection', () => {
  it('portal, MAC, Skapa MAC, Testa och märket Experimentell', () => {
    render(<StalkerLoginSection />)
    expect(screen.getByLabelText('Portal URL')).toBeInTheDocument()
    expect(screen.getByLabelText('MAC address')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Create MAC' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Test' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect & fetch' })).toBeInTheDocument()
    expect(screen.getByText('Experimental')).toBeInTheDocument()
    // Avancerat är stängt tills man öppnar det.
    expect(screen.queryByLabelText('Serial number')).toBeNull()
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(screen.getByRole('button', { name: 'Advanced' }))
    expect(screen.getByRole('button', { name: 'Advanced' })).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('button', { name: 'Advanced' })).not.toHaveAttribute('aria-pressed')
    expect(screen.getByLabelText('Serial number')).toBeInTheDocument()
    expect(screen.getByLabelText('Device ID')).toBeInTheDocument()
    expect(screen.getByLabelText('Username')).toBeInTheDocument()
    expect(screen.getByLabelText('Password')).toHaveAttribute('type', 'password')
  })

  it('Skapa MAC fyller i en MAG-adress och förklarar vad man gör med den', () => {
    render(<StalkerLoginSection />)
    fireEvent.click(screen.getByRole('button', { name: 'Create MAC' }))
    expect((screen.getByLabelText('MAC address') as HTMLInputElement).value).toMatch(/^00:1A:79(:[0-9A-F]{2}){3}$/)
    expect(screen.getByText('Give this MAC address to your provider so they can activate it.')).toBeInTheDocument()
  })

  it('ogiltig MAC stoppas innan något skickas', async () => {
    const calls = stubHost({ ok: true, expDate: null, status: 'active', streamNeedsCookie: false })
    render(<StalkerLoginSection />)
    fill('nej')
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('Enter a MAC address like 00:1A:79:12:34:56.')
    expect(calls).toHaveLength(0)
  })

  it('Testa visar utgångsdatumet', async () => {
    stubHost({ ok: true, expDate: 1_924_905_600, status: 'active', streamNeedsCookie: false })
    render(<StalkerLoginSection />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect(await screen.findByRole('status')).toHaveTextContent(/Connected · expires/)
  })

  it.each([
    ['auth_failed', 'The portal rejected the MAC address — is it activated by your provider?'],
    ['not_a_portal', 'No Stalker portal found at that address.'],
    ['unreachable', 'The portal did not answer — check the address.'],
    ['blocked', 'The portal has blocked this device.'],
  ])('felkoden %s får sin egen text', async (error, text) => {
    stubHost({ ok: false, error })
    render(<StalkerLoginSection />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Test' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(text)
  })

  it('Logga in & hämta testar, sparar, registrerar och importerar', async () => {
    const calls = stubHost({ ok: true, expDate: null, status: 'active', streamNeedsCookie: true })
    const onImported = vi.fn()
    render(<StalkerLoginSection onImported={onImported} />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Connect & fetch' }))
    await waitFor(() => expect(onImported).toHaveBeenCalledTimes(1))
    expect(calls).toContain('/api/stalker/test')
    expect(calls).toContain('/api/stalker/register')
    expect(getStalkerLogins()).toHaveLength(1)
    expect(getStalkerLogins()[0].streamNeedsCookie).toBe(true)
    expect(getXtreamLogins()[0]?.via).toBe('stalker')
    expect(getLiveTvLists()[0]?.channelCount).toBe(3)
  })

  it('ett nekat test sparar ingenting', async () => {
    stubHost({ ok: false, error: 'auth_failed' })
    render(<StalkerLoginSection />)
    fill()
    fireEvent.click(screen.getByRole('button', { name: 'Connect & fetch' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('The portal rejected the MAC address')
    expect(getStalkerLogins()).toHaveLength(0)
    expect(getXtreamLogins()).toHaveLength(0)
  })
})
