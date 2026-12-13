import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, getScopedStorageItem } from '@/lib/plugin-sdk'
import { __resetPhoneFormForTests } from '../../../../_shared/phone-form'
import { listSources, _setClientFactoryForTest, SOURCES_KEY } from '../../sources/source-store'
import { _setHostFetchForTest } from '../../sources/host-credentials'
import { SourceError } from '../../model'
import { SourcesSettings } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}
const PHONE_VALUES = { name: 'NAS', address: 'nas.local:4533', user: 'u', password: 'secret' }

// Värdens /api/music/credentials.
let credPosts: Array<Record<string, unknown>> = []
// Värdens /api/phone-form: varje POST får en ny kod; första pollningen av en kod
// lämnar ut telefonens svar (om `answer` är satt).
let formPosts: Array<Record<string, unknown>> = []
let formDeletes: string[] = []
let answer: Record<string, string> | null = null
let supported = true

beforeEach(() => {
  __resetScopedStorage()
  __resetPhoneFormForTests()
  credPosts = []; formPosts = []; formDeletes = []; answer = null; supported = true
  _setHostFetchForTest((async (_url: string, init?: RequestInit) => {
    if (init?.method === 'POST') { credPosts.push(JSON.parse(String(init.body))); return { ok: true, status: 200, json: async () => ({ id: credPosts[credPosts.length - 1].id }) } }
    return { ok: true, status: 204, json: async () => ({}) }
  }) as unknown as typeof globalThis.fetch)
  vi.stubGlobal('fetch', vi.fn(async (input: string, init?: RequestInit) => {
    const url = String(input)
    if (!url.startsWith('/api/phone-form')) throw new Error(`unexpected fetch ${url}`)
    if (!supported) return { ok: false, status: 404, json: async () => ({}) }
    if (init?.method === 'POST') {
      formPosts.push(JSON.parse(String(init.body)))
      const code = `k${formPosts.length}`
      return { ok: true, status: 200, json: async () => ({ code, url: `http://192.168.1.5:3011/f/${code}` }) }
    }
    if (init?.method === 'DELETE') { formDeletes.push(url); return { ok: true, status: 204, json: async () => ({}) } }
    if (url.includes('code=probe')) return { ok: true, status: 200, json: async () => ({ state: 'expired' }) }
    if (answer) { const values = answer; answer = null; return { ok: true, status: 200, json: async () => ({ state: 'received', values }) } }
    return { ok: true, status: 200, json: async () => ({ state: 'waiting' }) }
  }))
})
afterEach(() => { cleanup(); vi.unstubAllGlobals(); _setClientFactoryForTest(null); _setHostFetchForTest(null) })

describe('fill in the music source on the phone (TV)', () => {
  it('on TV the form shows a QR for the phone, with the four fields', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await waitFor(() => expect(screen.getByTestId('music-src-phone').querySelector('[data-testid="qr"]')?.getAttribute('data-value')).toBe('http://192.168.1.5:3011/f/k1'))
    expect(screen.getByText('Skip typing on the TV')).toBeTruthy()
    const spec = formPosts[0] as { fields: Array<{ id: string; kind?: string; required?: boolean }> }
    expect(spec.fields.map((f) => f.id)).toEqual(['name', 'address', 'user', 'password'])
    expect(spec.fields.find((f) => f.id === 'password')?.kind).toBe('password')
  })

  it('the phone’s answer fills the form and runs Test and save; the password is never stored', async () => {
    const ping = vi.fn(async () => ({ songCount: 5 }))
    _setClientFactoryForTest(() => fakeClient({ ping }))
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await waitFor(() => expect(formPosts).toHaveLength(1))
    answer = PHONE_VALUES
    await waitFor(() => expect(listSources()).toHaveLength(1), { timeout: 5000 })
    expect(listSources()[0]).toMatchObject({ label: 'NAS', url: 'https://nas.local:4533', user: 'u' })
    expect(credPosts[0].id).toBe(listSources()[0].id)
    expect(credPosts[0]).toMatchObject({ url: 'https://nas.local:4533', user: 'u' })
    expect(JSON.stringify(credPosts)).not.toContain('secret')
    expect(getScopedStorageItem(SOURCES_KEY)).not.toContain('secret')
    expect(ping).toHaveBeenCalled()
  })

  it('a failed test after the phone’s answer shows the error, keeps the values and offers a fresh QR', async () => {
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(async () => { throw new SourceError('auth', 'Wrong user name or password') }) }))
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await waitFor(() => expect(formPosts).toHaveLength(1))
    answer = PHONE_VALUES
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy(), { timeout: 5000 })
    expect(listSources()).toHaveLength(0)
    expect((screen.getByTestId('music-src-address') as HTMLInputElement).value).toBe('nas.local:4533')
    await waitFor(() => expect(formPosts).toHaveLength(2))
  })

  it('closing the form cancels the phone code', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await waitFor(() => expect(formPosts).toHaveLength(1))
    fireEvent.click(screen.getByTestId('music-src-cancel'))
    await waitFor(() => expect(formDeletes.some((u) => u.includes('code=k1'))).toBe(true))
  })

  it('desktop and phone type directly: no QR card, no phone code', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('music-src-phone')).toBeNull()
    expect(formPosts).toHaveLength(0)
  })

  it('an app without the phone form shows no card', async () => {
    supported = false
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await new Promise((r) => setTimeout(r, 20))
    expect(screen.queryByTestId('music-src-phone')).toBeNull()
    expect(formPosts).toHaveLength(0)
  })

  it('closing before the app has handed out a code still cancels that code', async () => {
    _setClientFactoryForTest(() => fakeClient())
    let releasePost!: () => void
    const gate = new Promise<void>((r) => { releasePost = r })
    const real = globalThis.fetch as unknown as (u: string, i?: RequestInit) => Promise<unknown>
    vi.stubGlobal('fetch', vi.fn(async (u: string, i?: RequestInit) => {
      if (i?.method === 'POST' && String(u).startsWith('/api/phone-form')) await gate
      return real(u, i)
    }))
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await new Promise((r) => setTimeout(r, 20))
    fireEvent.click(screen.getByTestId('music-src-cancel'))
    releasePost()
    await waitFor(() => expect(formDeletes.some((u) => u.includes('code=k1'))).toBe(true))
  })

  it('an answer that arrives while a test is running fills the form and gets a fresh code', async () => {
    let release!: () => void
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(() => new Promise<{ songCount?: number }>((r) => { release = () => r({}) })) }))
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    await waitFor(() => expect(formPosts).toHaveLength(1))
    fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: 'typed.local' } })
    fireEvent.change(screen.getByTestId('music-src-user'), { target: { value: 'u' } })
    fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: 'p' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(credPosts).toHaveLength(1))
    answer = PHONE_VALUES
    await waitFor(() => expect((screen.getByTestId('music-src-address') as HTMLInputElement).value).toBe('nas.local:4533'), { timeout: 5000 })
    await waitFor(() => expect(formPosts).toHaveLength(2))
    expect(credPosts).toHaveLength(1)
    release()
  })
})
