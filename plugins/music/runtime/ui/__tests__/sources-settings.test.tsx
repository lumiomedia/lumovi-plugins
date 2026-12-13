import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __fireProfileChanged, __resetScopedStorage, getScopedStorageItem } from '@/lib/plugin-sdk'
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
    if (init?.method === 'POST') { nextId++; return { ok: true, status: 200, json: async () => ({ id: body?.id }) } }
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
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    saveSource({ id: 'src-2', kind: 'subsonic', label: 'Cloud', url: 'https://music.example', user: 'u' })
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
    expect(listSources()[0]).toMatchObject({ label: 'NAS', user: 'u', kind: 'subsonic' })
    // Inloggningen ligger hos värden under källans eget id: inget id synkas.
    expect(posts()[0].body).toMatchObject({ id: listSources()[0].id, url: 'https://nas.local:4533', user: 'u' })
    expect(getScopedStorageItem(SOURCES_KEY)).not.toContain('credentialId')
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
    await waitFor(() => expect(deletes()).toEqual([`/api/music/credentials/${posts()[0].body?.id}`]))
    expect(screen.getByTestId('music-src-form')).toBeTruthy()
  })

  it('existing password is never rendered', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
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
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: 'Home NAS' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0].label).toBe('Home NAS'))
    expect(hostCalls).toEqual([])
  })

  it('another server needs the password again: the saved token never follows a new address', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: 'https://music.example' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(screen.getByText('A new server needs the password again')).toBeTruthy())
    expect(hostCalls).toEqual([])
    expect(listSources()[0].url).toBe('http://nas.local:4533')
  })

  it('a new user on the same server reuses the login: tested under a draft id, then moved to the source', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.change(screen.getByTestId('music-src-user'), { target: { value: 'anna' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0].user).toBe('anna'))
    const draft = String(posts()[0].body?.id)
    expect(draft).toMatch(/^d-/)
    expect(posts()[0].body).toEqual({ id: draft, from: 'src-1', url: 'http://nas.local:4533', user: 'anna' })
    expect(posts()[1].body).toEqual({ id: 'src-1', from: draft, url: 'http://nas.local:4533', user: 'anna' })
    await waitFor(() => expect(deletes()).toEqual([`/api/music/credentials/${draft}`]))
  })

  it('a changed password is tested under a draft id; the working login is only replaced after the test', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.click(screen.getByTestId('music-src-change-password'))
    fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: 'nytt' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(posts()).toHaveLength(2))
    const draft = String(posts()[0].body?.id)
    expect(draft).toMatch(/^d-/)
    expect(posts()[0].body?.token).toMatch(/^[0-9a-f]{32}$/)
    expect(posts()[1].body).toEqual({ id: 'src-1', from: draft, url: 'http://nas.local:4533', user: 'u' })
    await waitFor(() => expect(deletes()).toEqual([`/api/music/credentials/${draft}`]))
  })

  it('a failed test of a new password leaves the working login alone', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(async () => { throw new SourceError('auth', 'The music server rejected the login') }) }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.click(screen.getByTestId('music-src-change-password'))
    fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: 'fel' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(screen.getByRole('alert').textContent).toBe('Login required'))
    const draft = String(posts()[0].body?.id)
    expect(posts()).toHaveLength(1)
    await waitFor(() => expect(deletes()).toEqual([`/api/music/credentials/${draft}`]))
  })

  it('pressing Test and save twice registers once', async () => {
    let release!: () => void
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(() => new Promise<{ songCount?: number }>((r) => { release = () => r({}) })) }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local', user: 'u', password: 'p' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(posts()).toHaveLength(1))
    release()
    await waitFor(() => expect(listSources()).toHaveLength(1))
    expect(posts()).toHaveLength(1)
  })

  it('a test that finishes after a profile switch saves nothing and forgets the new login', async () => {
    let release!: () => void
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(() => new Promise<{ songCount?: number }>((r) => { release = () => r({}) })) }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local', user: 'u', password: 'p' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(posts()).toHaveLength(1))
    __fireProfileChanged()
    release()
    await waitFor(() => expect(deletes()).toEqual([`/api/music/credentials/${posts()[0].body?.id}`]))
    expect(listSources()).toHaveLength(0)
  })

  it('a test that finishes after Cancel saves nothing and forgets the new login', async () => {
    let release!: () => void
    _setClientFactoryForTest(() => fakeClient({ ping: vi.fn(() => new Promise<{ songCount?: number }>((r) => { release = () => r({}) })) }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local', user: 'u', password: 'p' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(posts()).toHaveLength(1))
    fireEvent.click(screen.getByTestId('music-src-cancel'))
    release()
    await waitFor(() => expect(deletes()).toEqual([`/api/music/credentials/${posts()[0].body?.id}`]))
    expect(listSources()).toHaveLength(0)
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
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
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
    await waitFor(() => expect(deletes()).toEqual(['/api/music/credentials/src-1']))
  })

  it('online lyrics can be switched off, and the row says what is sent where', async () => {
    const { isOnlineLyricsOn } = await import('../../lyrics/lyrics-source')
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.getByText(/title, artist, album and length of the song are sent to LRCLIB/)).toBeTruthy()
    const toggle = screen.getByTestId('music-lyrics-online')
    expect(toggle.textContent).toBe('On')
    fireEvent.click(toggle)
    expect(isOnlineLyricsOn()).toBe(false)
    expect(screen.getByTestId('music-lyrics-online').textContent).toBe('Off')
    fireEvent.click(screen.getByTestId('music-lyrics-online'))
    expect(isOnlineLyricsOn()).toBe(true)
  })

  describe('scrobbling', () => {
    let lbCalls: Array<{ method: string; url: string; body?: Record<string, unknown> }> = []
    let connectStatus = 200
    beforeEach(async () => {
      lbCalls = []
      connectStatus = 200
      const { _setScrobbleFetchForTest } = await import('../../scrobble/targets')
      _setScrobbleFetchForTest((async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        lbCalls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : undefined })
        if (method === 'GET') return { ok: true, status: 200, json: async () => ({ connected: false }) }
        if (url.endsWith('/connect')) return { ok: connectStatus === 200, status: connectStatus, json: async () => ({ user: 'jerry' }) }
        return { ok: true, status: 204, json: async () => ({}) }
      }) as unknown as typeof globalThis.fetch)
    })
    afterEach(async () => { (await import('../../scrobble/targets'))._setScrobbleFetchForTest(null) })

    it('reporting plays to the own server is on, and can be switched off', async () => {
      const { isServerScrobblingOn } = await import('../../scrobble/targets')
      render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
      const toggle = screen.getByTestId('music-scrobble-server')
      expect(toggle.textContent).toBe('On')
      fireEvent.click(toggle)
      expect(isServerScrobblingOn()).toBe(false)
      expect(screen.getByTestId('music-scrobble-server').textContent).toBe('Off')
    })

    it('ListenBrainz: the token goes to the host, the field is emptied, and the row shows who is connected', async () => {
      render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
      const field = await screen.findByTestId('music-lb-token') as HTMLInputElement
      fireEvent.change(field, { target: { value: '  abc-123  ' } })
      fireEvent.click(screen.getByTestId('music-lb-connect'))
      expect(await screen.findByText('Connected as jerry')).toBeTruthy()
      expect(lbCalls.find((c) => c.url.endsWith('/connect'))!.body).toEqual({ token: 'abc-123' })
      expect(screen.queryByTestId('music-lb-token')).toBeNull()
      // Nothing of it is kept in the profile storage (it is synced).
      expect(JSON.stringify(getScopedStorageItem(SOURCES_KEY) ?? '')).not.toContain('abc-123')
      fireEvent.click(screen.getByTestId('music-lb-disconnect'))
      expect(await screen.findByTestId('music-lb-token')).toBeTruthy()
      expect(lbCalls.some((c) => c.method === 'DELETE')).toBe(true)
    })

    it('ListenBrainz: a token that is refused says so, in words', async () => {
      connectStatus = 401
      render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
      fireEvent.change(await screen.findByTestId('music-lb-token'), { target: { value: 'nope' } })
      fireEvent.click(screen.getByTestId('music-lb-connect'))
      expect((await screen.findByRole('alert')).textContent).toBe('ListenBrainz did not accept the token')
    })

    it('ListenBrainz: an app without the route says a newer app is needed', async () => {
      connectStatus = 404
      render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
      fireEvent.change(await screen.findByTestId('music-lb-token'), { target: { value: 'x' } })
      fireEvent.click(screen.getByTestId('music-lb-connect'))
      expect((await screen.findByRole('alert')).textContent).toBe('This needs a newer version of the app')
    })
  })
})
