import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { listSources, saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { SourceError, type MusicSource } from '../../model'
import { SourcesSettings, normalizeAddress } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}

beforeEach(() => __resetScopedStorage())
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

function fillForm(v: { name?: string; address: string; user: string; password: string }) {
  if (v.name !== undefined) fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: v.name } })
  fireEvent.change(screen.getByTestId('music-src-address'), { target: { value: v.address } })
  fireEvent.change(screen.getByTestId('music-src-user'), { target: { value: v.user } })
  fireEvent.change(screen.getByTestId('music-src-password'), { target: { value: v.password } })
}

describe('SourcesSettings', () => {
  it('lists sources with their ping status', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', password: 'p' })
    saveSource({ id: 'src-2', kind: 'subsonic', label: 'Cloud', url: 'https://music.example', user: 'u', password: 'p' })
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
    expect(listSources()[0]).toMatchObject({ label: 'NAS', user: 'u', password: 'secret', kind: 'subsonic' })
  })

  it('incomplete form does not ping', () => {
    const ping = vi.fn(async () => ({}))
    _setClientFactoryForTest(() => fakeClient({ ping }))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fillForm({ address: 'nas.local', user: 'u', password: '' })
    fireEvent.click(screen.getByTestId('music-src-save'))
    expect(ping).not.toHaveBeenCalled()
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
    expect(screen.getByTestId('music-src-form')).toBeTruthy()
  })

  it('existing password is never rendered', async () => {
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', password: 'hunter2-secret' })
    const pings: MusicSource[] = []
    _setClientFactoryForTest((src) => { pings.push(src); return fakeClient() })
    const { container } = render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    await waitFor(() => expect(screen.getByText('Connected · 4,812 songs')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    expect(container.innerHTML).not.toContain('hunter2-secret')
    expect(screen.queryByTestId('music-src-password')).toBeNull()
    expect(screen.getByText('••••')).toBeTruthy()
    // Spara utan att byta: det gamla lösenordet behålls.
    fireEvent.change(screen.getByTestId('music-src-name'), { target: { value: 'Home NAS' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()[0].label).toBe('Home NAS'))
    expect(listSources()[0].password).toBe('hunter2-secret')
    expect(listSources()).toHaveLength(1)
    // "Byt" ger ett tomt fält, aldrig det gamla värdet.
    fireEvent.click(screen.getByTestId('music-src-edit-src-1'))
    fireEvent.click(screen.getByTestId('music-src-change-password'))
    expect((screen.getByTestId('music-src-password') as HTMLInputElement).value).toBe('')
    expect((screen.getByTestId('music-src-password') as HTMLInputElement).type).toBe('password')
    expect(container.innerHTML).not.toContain('hunter2-secret')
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
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', password: 'p' })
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
  })
})
