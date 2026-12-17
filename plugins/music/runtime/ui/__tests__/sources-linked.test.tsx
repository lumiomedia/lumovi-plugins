import { setLinkedEnabled } from '../../sources/linked-sources'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, setScopedStorageItem } from '@/lib/plugin-sdk'
import { listSources, saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { SourcesSettings } from '../sources-settings'
import { fakeClient } from './fake-client'

const pushLayer = () => () => {}
const JELLYFIN = { serverUrl: 'http://jf.local:8096', serverName: 'Hemmabio', userId: 'u1', userName: 'jerry', accessToken: 'tok-jf', libraries: [] }

beforeEach(() => { __resetScopedStorage(); _setClientFactoryForTest(() => fakeClient()) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe('Sources: media servers the app is signed in to', () => {
  it('a signed-in Jellyfin shows up under its own heading, with a switch and no edit/remove', async () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    setLinkedEnabled('jellyfin', true)
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.getByText('From your media servers')).toBeTruthy()
    const row = screen.getByTestId('music-linked-row-jellyfin')
    expect(row.textContent).toContain('Hemmabio')
    expect(row.textContent).toContain('Jellyfin · jf.local')
    expect(screen.queryByTestId('music-src-edit-jellyfin')).toBeNull()
    expect(screen.queryByTestId('music-src-remove-jellyfin')).toBeNull()
    await waitFor(() => expect(row.textContent).toContain('Connected'))
  })

  it('it starts off; switching it on makes it a music source, off again takes it out and keeps the row', async () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    const toggle = screen.getByTestId('music-linked-toggle-jellyfin')
    expect(toggle.textContent).toBe('Off')
    expect(listSources().map((s) => s.id)).toEqual([])
    fireEvent.click(toggle)
    await waitFor(() => expect(listSources().map((s) => s.id)).toEqual(['jellyfin']))
    fireEvent.click(screen.getByTestId('music-linked-toggle-jellyfin'))
    await waitFor(() => expect(screen.getByTestId('music-linked-toggle-jellyfin').textContent).toBe('Off'))
    expect(listSources().map((s) => s.id)).toEqual([])
    expect(screen.getByTestId('music-linked-row-jellyfin')).toBeTruthy()
  })

  it('own sources stay in their list; "No sources yet" only when there is neither', () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.queryByText('No sources yet')).toBeNull()
    cleanup()
    __resetScopedStorage()
    saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.queryByText('From your media servers')).toBeNull()
    expect(screen.getAllByTestId(/^music-src-row-/)).toHaveLength(1)
  })

  it('the row explains where the login lives', () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    expect(screen.getByText('Uses the sign-in from the Jellyfin, Emby and Plex plugins. Sign out there to remove a server.')).toBeTruthy()
  })
})
