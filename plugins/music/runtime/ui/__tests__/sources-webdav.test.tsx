import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { listSources, saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _setHostFetchForTest } from '../../sources/host-credentials'
import { isWebdavTagsOn, _resetWebdavForTest } from '../../sources/webdav'
import { SourcesSettings } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}

// Värdens WebDAV-register: test svarar enligt `testAnswer`, spara ger värdens id.
let calls: Array<{ url: string; body: Record<string, unknown> }> = []
let testAnswer: Record<string, unknown> = { ok: true }
beforeEach(() => {
  __resetScopedStorage()
  _resetWebdavForTest()
  calls = []
  testAnswer = { ok: true }
  _setClientFactoryForTest(() => fakeClient())
  _setHostFetchForTest((async (url: string, init?: RequestInit) => {
    const body = init?.body ? JSON.parse(String(init.body)) as Record<string, unknown> : {}
    calls.push({ url, body })
    if (url.endsWith('/test')) return { ok: true, status: 200, json: async () => testAnswer }
    if (url.endsWith('/sources')) return { ok: true, status: 200, json: async () => ({ source: { id: body.id ?? 'dav-host-1' } }) }
    return { ok: true, status: 200, json: async () => ({}) }
  }) as unknown as typeof globalThis.fetch)
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _setHostFetchForTest(null) })

function fill(v: { address: string; user: string; password: string; name?: string }) {
  if (v.name !== undefined) fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: v.name } })
  fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: v.address } })
  fireEvent.change(screen.getByTestId('music-src-user'), { target: { value: v.user } })
  fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: v.password } })
}

describe('Sources: a WebDAV folder', () => {
  it('a new source can be a WebDAV folder; it is tested and stored by the app, with the app’s id', async () => {
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fireEvent.click(screen.getByTestId('music-src-kind-webdav'))
    fill({ name: 'NAS-musik', address: 'https://nas.local/dav/Music/', user: 'jerry', password: 'pw' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()).toHaveLength(1))
    expect(listSources()[0]).toEqual({ id: 'dav-host-1', kind: 'webdav', label: 'NAS-musik', url: 'https://nas.local/dav/Music', user: 'jerry' })
    expect(calls.map((c) => c.url)).toEqual(['/api/webdav-library/test', '/api/webdav-library/sources'])
    expect(calls[1].body).toMatchObject({ baseUrl: 'https://nas.local/dav/Music', username: 'jerry', password: 'pw', purpose: 'music', name: 'NAS-musik' })
    // Lösenordet sparas aldrig i pluginens lista.
    expect(JSON.stringify(listSources())).not.toContain('pw')
  })

  it('a failed test shows the error and stores nothing', async () => {
    testAnswer = { ok: false, error: 'auth' }
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fireEvent.click(screen.getByTestId('music-src-kind-webdav'))
    fill({ address: 'https://nas.local/dav', user: 'jerry', password: 'bad' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await screen.findByRole('alert')
    expect(listSources()).toEqual([])
    expect(calls.map((c) => c.url)).toEqual(['/api/webdav-library/test'])
  })

  it('the row says WebDAV; editing without a new password keeps the stored one', async () => {
    saveSource({ id: 'dav-7', kind: 'webdav', label: 'NAS', url: 'https://nas.local/dav', user: 'jerry' })
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-src-row-dav-7').textContent).toContain('WebDAV · nas.local')
    fireEvent.click(screen.getByTestId('music-src-edit-dav-7'))
    // Typen byts inte på en befintlig källa.
    expect(screen.queryByTestId('music-src-kind-webdav')).toBeNull()
    fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: 'Musik' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0]?.label).toBe('Musik'))
    expect(calls[0].body).toEqual({ id: 'dav-7', baseUrl: 'https://nas.local/dav', username: 'jerry' })
    expect(calls[1].body).toMatchObject({ id: 'dav-7', name: 'Musik' })
    expect(calls[1].body.password).toBeUndefined()
  })

  it('removing it removes it from the app too', async () => {
    saveSource({ id: 'dav-7', kind: 'webdav', label: 'NAS', url: 'https://nas.local/dav', user: 'jerry' })
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-remove-dav-7'))
    fireEvent.click(screen.getByTestId('music-src-remove-confirm'))
    await waitFor(() => expect(calls.some((c) => c.url === '/api/webdav-library/sources/remove')).toBe(true))
    expect(listSources()).toEqual([])
    expect(calls.find((c) => c.url.endsWith('/remove'))!.body).toEqual({ id: 'dav-7' })
  })

  it('with a WebDAV source there is a tag-reading switch that says what it costs', () => {
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.queryByTestId('music-webdav-tags')).toBeNull()
    cleanup()
    saveSource({ id: 'dav-7', kind: 'webdav', label: 'NAS', url: 'https://nas.local/dav', user: 'jerry' })
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    const toggle = screen.getByTestId('music-webdav-tags')
    expect(toggle.textContent).toBe('On')
    expect(screen.getByText(/first.*KB of each file/i)).toBeTruthy()
    fireEvent.click(toggle)
    expect(isWebdavTagsOn()).toBe(false)
    expect(screen.getByTestId('music-webdav-tags').textContent).toBe('Off')
  })
})
