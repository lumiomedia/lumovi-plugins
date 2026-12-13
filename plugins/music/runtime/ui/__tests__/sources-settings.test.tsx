import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, getScopedStorageItem } from '@/lib/plugin-sdk'
import { listSources, saveSource, _setClientFactoryForTest, SOURCES_KEY } from '../../sources/source-store'
import { _setHostFetchForTest } from '../../sources/host-credentials'
import { SourceError, type MusicSource } from '../../model'
import { SourcesSettings, normalizeAddress } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}

// Värdens /api/music/credentials: nya id:n i tur och ordning, allt loggas.
let hostCalls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []
let nextId = 0
beforeEach(() => {
  __resetScopedStorage()
  hostCalls = []
  nextId = 0
  _setHostFetchForTest((async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : undefined
    hostCalls.push({ method: init?.method ?? 'GET', url, body })
    if (init?.method === 'POST') return { ok: true, status: 200, json: async () => ({ id: `c-new${++nextId}` }) }
    return { ok: true, status: 204, json: async () => ({}) }
  }) as unknown as typeof globalThis.fetch)
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _setHostFetchForTest(null) })
const posts = () => hostCalls.filter((c) => c.method === 'POST')
const deletes = () => hostCalls.filter((c) => c.method === 'DELETE').map((c) => c.url)

function fillForm(v: { name?: string; address: string; user: string; password: string }) {
  if (v.name !== undefined) fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: v.name } })
  fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: v.address } })
  fireEvent.change(screen.getByTestId('music-src-user'), { target: { value: v.user } })
  fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: v.password } })
}

describe('SourcesSettings', () => {
  it('lists sources with their ping status', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
    saveSource({ id: 'src-2', kind: 'subsonic', label: 'Cloud', url: 'https://music.example', user: 'u', credentialId: 'c1' })
    _setClientFactoryForTest((src) => src.id === 'src-1'
      ? fakeClient()
      : fakeClient({ ping: vi.fn(async () => { throw new SourceError('unreachable', 'Could not reach the music server') }) }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Connected · 4,812 songs')).toBeTruthy())
    expect(screen.getByText('Can’t reach the server')).toBeTruthy()
    // Inga döda kontroller: ingen flikrad förrän det finns fler flikar än Källor.
    expect(screen.queryByTestId('tv-segment')).toBeNull()
  })

  it('save is blocked until ping succeeds', async () => {
    let release!: () => void
    const ping = vi.fn(() => new Promise<{ songCount?: number }>((r) => { release = () => r({ songCount: 12 }) }))
    _setClientFactoryForTest(() => fakeClient({ ping }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ name: 'NAS', address: 'nas.local:4533', user: 'u', password: 'secret' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(ping).toHaveBeenCalled())
    expect(listSources()).toHaveLength(0)
    release()
    await waitFor(() => expect(listSources()).toHaveLength(1))
    expect(listSources()[0]).toMatchObject({ label: 'NAS', user: 'u', credentialId: 'c-new1', kind: 'subsonic' })
    expect(posts()[0].body).toMatchObject({ url: 'https://nas.local:4533', user: 'u' })
    expect(JSON.stringify(posts()[0].body)).not.toContain('secret')
    expect(getScopedStorageItem(SOURCES_KEY)).not.toContain('secret')
  })

  it('incomplete form does not ping', () => {
    const ping = vi.fn(async () => ({}))
    _setClientFactoryForTest(() => fakeClient({ ping }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local', user: 'u', password: '' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    expect(ping).not.toHaveBeenCalled()
    expect(posts()).toHaveLength(0)
    expect(screen.getByText('Fill in address, user and password')).toBeTruthy()
  })

  it('auth failure shows login required and does not save', async () => {
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(async () => { throw new SourceError('auth', 'The music server rejected the login') }) }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local', user: 'u', password: 'wrong' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(screen.getByText('Login required')).toBeTruthy())
    expect(listSources()).toHaveLength(0)
    // Den nyss registrerade uppgiften blir inte kvar hos värden.
    await waitFor(() => expect(deletes()).toEqual(['/api/music/credentials/c-new1']))
    expect(screen.getByTestId('music-src-form')).toBeTruthy()
  })

  it('existing password is never rendered', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Connected · 4,812 songs')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    expect(screen.queryByTestId('music-src-password')).toBeNull()
    expect(screen.getByText('••••')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-src-change-password'))
    expect((screen.getByTestId('music-src-password') as HTMLInputElement).value).toBe('')
    expect((screen.getByTestId('music-src-password') as HTMLInputElement).type).toBe('password')
  })

  it('renaming keeps the stored login without touching the host', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: 'Home NAS' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0].label).toBe('Home NAS'))
    expect(listSources()[0].credentialId).toBe('c1')
    expect(hostCalls).toEqual([])
  })

  it('a new address without a new password rebinds the login, then drops the old one', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: 'https://music.example' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0].credentialId).toBe('c-new1'))
    expect(posts()[0].body).toEqual({ url: 'https://music.example', user: 'u', from: 'c1' })
    expect(listSources()[0].url).toBe('https://music.example')
    await waitFor(() => expect(deletes()).toEqual(['/api/music/credentials/c1']))
  })

  it('a changed password registers a new login and drops the old one', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.click(screen.getByTestId('music-src-change-password'))
    fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: 'nytt' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0].credentialId).toBe('c-new1'))
    expect(posts()[0].body).toMatchObject({ url: 'http://nas.local:4533', user: 'u' })
    expect(posts()[0].body?.token).toMatch(/^[0-9a-f]{32}$/)
    await waitFor(() => expect(deletes()).toEqual(['/api/music/credentials/c1']))
  })

  it('address without scheme gets https://', async () => {
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local:4533/', user: 'u', password: 'p' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()).toHaveLength(1))
    expect(listSources()[0].url).toBe('https://nas.local:4533')
    expect(listSources()[0].label).toBe('nas.local')
  })

  it('the address hint is a working LAN example (http)', () => {
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    expect((screen.getByTestId('music-src-address') as HTMLInputElement).placeholder).toBe('http://nas.local:4533')
  })

  it('normalizeAddress keeps http and trims', () => {
    expect(normalizeAddress('  http://192.168.1.5:4533/  ')).toBe('http://192.168.1.5:4533')
    expect(normalizeAddress('HTTPS://music.example/navidrome/')).toBe('HTTPS://music.example/navidrome')
    expect(normalizeAddress('music.example')).toBe('https://music.example')
    expect(normalizeAddress('')).toBe('')
  })

  it('remove asks for confirmation', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-remove-src-1'))
    expect(listSources()).toHaveLength(1)
    expect(screen.getByText('Remove NAS?')).toBeTruthy()
    fireEvent.click(screen.getByTestId('music-src-remove-cancel'))
    expect(listSources()).toHaveLength(1)
    fireEvent.click(screen.getByTestId('music-src-remove-src-1'))
    fireEvent.click(screen.getByTestId('music-src-remove-confirm'))
    expect(listSources()).toHaveLength(0)
    await waitFor(() => expect(deletes()).toEqual(['/api/music/credentials/c1']))
  })
})
