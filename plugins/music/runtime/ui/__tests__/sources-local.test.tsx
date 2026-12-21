import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setPickedFolder } from '@/lib/plugin-sdk'
import { listSources, saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { SourceError } from '../../model'
import { SourcesSettings } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}
let pingFails = false
beforeEach(() => {
  __resetScopedStorage()
  __setPickedFolder(null)
  pingFails = false
  _setClientFactoryForTest(() => fakeClient(pingFails ? { ping: async () => { throw new SourceError('unreachable', 'x') } } : {}))
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); delete (window as unknown as { __LUMOVI_SERVER__?: boolean }).__LUMOVI_SERVER__ })

describe('Sources: a folder on this device', () => {
  it('choose a folder, test it and save it; no address, user or password', async () => {
    __setPickedFolder('/storage/emulated/0/Music')
    render(<SourcesSettings platform="phone" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fireEvent.click(screen.getByTestId('music-src-kind-local'))
    expect(screen.queryByTestId('music-src-user')).toBeNull()
    expect(screen.queryByTestId('music-src-password')).toBeNull()
    fireEvent.click(screen.getByTestId('music-src-pick-folder'))
    await waitFor(() => expect((screen.getByTestId('music-src-folder') as HTMLInputElement).value).toBe('/storage/emulated/0/Music'))
    fireEvent.click(screen.getByTestId('music-src-save'))
    await waitFor(() => expect(listSources()).toHaveLength(1))
    expect(listSources()[0]).toMatchObject({ kind: 'local', label: 'Music', url: '/storage/emulated/0/Music', user: '' })
  })

  it('a folder that cannot be read is not saved', async () => {
    pingFails = true
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    fireEvent.click(screen.getByTestId('music-src-kind-local'))
    fireEvent.change(screen.getByTestId('music-src-folder'), { target: { value: '/nope' } })
    fireEvent.click(screen.getByTestId('music-src-save'))
    await screen.findByRole('alert')
    expect(listSources()).toEqual([])
  })

  it('the row says it is a folder on this device and shows the path', () => {
    saveSource({ id: 'loc-1', kind: 'local', label: 'Musik', url: 'C:\\Users\\j\\Music', user: '' })
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-src-row-loc-1').textContent).toContain('Folder on this device · C:\\Users\\j\\Music')
  })

  it('against a Lumovi server the folder is on the server, and says so', () => {
    ;(window as unknown as { __LUMOVI_SERVER__?: boolean }).__LUMOVI_SERVER__ = true
    saveSource({ id: 'loc-2', kind: 'local', label: 'Musik', url: '/srv/data/media/Music', user: '' })
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.getByTestId('music-src-row-loc-2').textContent).toContain('Folder on the server · /srv/data/media/Music')
    fireEvent.click(screen.getByTestId('music-src-add'))
    expect(screen.getByTestId('music-src-kind-local').textContent).toBe('Folder on the server')
    fireEvent.click(screen.getByTestId('music-src-kind-local'))
    // Ingen hemmapp att föreslå: mappen väljs bland serverns tillåtna mappar.
    expect((screen.getByTestId('music-src-folder') as HTMLInputElement).placeholder).toBe('')
  })
})
