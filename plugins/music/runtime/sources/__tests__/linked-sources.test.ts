import { afterEach, describe, expect, it, vi } from 'vitest'
import { __resetScopedStorage, getScopedStorageItem, setScopedStorageItem } from '@/lib/plugin-sdk'
import { LINKED_ON_KEY, linkedCredentials, listLinkedSources, setLinkedEnabled } from '../linked-sources'
import { listSources, onSourcesChanged, saveSource } from '../source-store'

afterEach(() => __resetScopedStorage())

const JELLYFIN = { serverUrl: 'http://jf.local:8096', serverId: 's1', serverName: 'Hemmabio', userId: 'u1', userName: 'jerry', accessToken: 'tok-jf', libraries: [] }
const EMBY = { serverUrl: 'http://emby.local:8096', apiBase: 'http://emby.local:8096/emby', serverId: 's2', serverName: null, userId: 'u2', userName: 'jerry', accessToken: 'tok-emby', libraries: [] }
const PLEX_AUTH = { authToken: 'tok-account', clientIdentifier: 'cid', username: 'jerry' }
const PLEX_SETTINGS = { serverId: 'p1', serverName: 'Plexen', serverUri: 'http://plex.local:32400', serverAccessToken: 'tok-plex', libraries: [] }

describe('linked music sources (Jellyfin, Emby, Plex logins the app already has)', () => {
  it('none when no media server is signed in', () => {
    expect(listLinkedSources()).toEqual([])
  })

  it('a signed-in Jellyfin shows up as a source named after the server', () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    expect(listLinkedSources()).toEqual([
      { source: { id: 'jellyfin', kind: 'jellyfin', label: 'Hemmabio', url: 'http://jf.local:8096', user: 'jerry' }, enabled: false },
    ])
  })

  it('Emby without a server name falls back to "Emby"; Plex uses its server name', () => {
    setScopedStorageItem('emby_settings', JSON.stringify(EMBY))
    setScopedStorageItem('plex_auth', JSON.stringify(PLEX_AUTH))
    setScopedStorageItem('plex_settings', JSON.stringify(PLEX_SETTINGS))
    expect(listLinkedSources().map((l) => [l.source.id, l.source.label])).toEqual([['emby', 'Emby'], ['plex', 'Plexen']])
  })

  it('a half-finished login (no token or no user) is not a source', () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify({ ...JELLYFIN, accessToken: null }))
    setScopedStorageItem('emby_settings', JSON.stringify({ ...EMBY, userId: null }))
    setScopedStorageItem('plex_settings', JSON.stringify({ ...PLEX_SETTINGS, serverUri: null }))
    expect(listLinkedSources()).toEqual([])
  })

  it('broken JSON in a media plugin key is ignored', () => {
    setScopedStorageItem('jellyfin_settings', '{nope')
    expect(listLinkedSources()).toEqual([])
  })

  it('the source carries no token; the credentials are read separately', () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    expect(JSON.stringify(listLinkedSources())).not.toContain('tok-')
    expect(linkedCredentials('jellyfin')).toEqual({ base: 'http://jf.local:8096', userId: 'u1', token: 'tok-jf', deviceId: null })
  })

  it('Emby talks to its API root; Plex to the server with the server token', () => {
    setScopedStorageItem('emby_settings', JSON.stringify(EMBY))
    setScopedStorageItem('emby_device_id', 'dev-9')
    setScopedStorageItem('plex_settings', JSON.stringify(PLEX_SETTINGS))
    setScopedStorageItem('plex_client_identifier', 'cid')
    expect(linkedCredentials('emby')).toEqual({ base: 'http://emby.local:8096/emby', userId: 'u2', token: 'tok-emby', deviceId: 'dev-9' })
    expect(linkedCredentials('plex')).toEqual({ base: 'http://plex.local:32400', userId: '', token: 'tok-plex', deviceId: 'cid' })
  })

  it('a signed-in media server is listed but off for music until you switch it on (Jerry 2026-12-17: "ett aktivt val")', () => {
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    expect(listLinkedSources()[0].enabled).toBe(false)
    expect(listSources().map((s) => s.id)).toEqual([])
    setLinkedEnabled('jellyfin', true)
    expect(JSON.parse(getScopedStorageItem(LINKED_ON_KEY)!)).toEqual(['jellyfin'])
    expect(listSources().map((s) => s.id)).toEqual(['jellyfin'])
    setLinkedEnabled('jellyfin', false)
    expect(listSources().map((s) => s.id)).toEqual([])
  })

  it('listSources has the own sources first, then the linked ones', () => {
    const own = saveSource({ kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    setLinkedEnabled('jellyfin', true)
    expect(listSources().map((s) => s.id)).toEqual([own.id, 'jellyfin'])
  })

  it('signing in to Jellyfin elsewhere in the app tells the music listeners', () => {
    const cb = vi.fn()
    const off = onSourcesChanged(cb)
    window.dispatchEvent(new Event('lumio-jellyfin-settings-changed'))
    window.dispatchEvent(new Event('lumio-plex-settings-changed'))
    expect(cb).toHaveBeenCalledTimes(2)
    off()
  })
})

describe('clientFor picks the client by kind', () => {
  it('Jellyfin, Emby and Plex get their own clients with the stored login', async () => {
    const { clientFor } = await import('../source-store')
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    setScopedStorageItem('emby_settings', JSON.stringify(EMBY))
    setScopedStorageItem('plex_settings', JSON.stringify(PLEX_SETTINGS))
    for (const k of ['jellyfin', 'emby', 'plex'] as const) setLinkedEnabled(k, true)
    const byId = Object.fromEntries(listSources().map((s) => [s.id, s]))
    expect(clientFor(byId.jellyfin).streamUrl('t1')).toContain('http://jf.local:8096/Audio/t1/universal')
    expect(clientFor(byId.emby).streamUrl('t1')).toContain('http://emby.local:8096/emby/Audio/t1/universal')
    expect(clientFor(byId.plex).streamUrl('t1', '/library/parts/1/f.flac')).toBe('http://plex.local:32400/library/parts/1/f.flac?X-Plex-Token=tok-plex')
  })

  it('a new token after signing in again gives a new client', async () => {
    const { clientFor } = await import('../source-store')
    setScopedStorageItem('jellyfin_settings', JSON.stringify(JELLYFIN))
    setLinkedEnabled('jellyfin', true)
    const src = listSources()[0]
    const first = clientFor(src)
    setScopedStorageItem('jellyfin_settings', JSON.stringify({ ...JELLYFIN, accessToken: 'tok-new' }))
    expect(clientFor(src)).not.toBe(first)
    expect(clientFor(src).streamUrl('t1')).toContain('api_key=tok-new')
  })

  it('signed out since the queue was made: every call is an auth error, nothing throws on build', async () => {
    const { clientFor } = await import('../source-store')
    const gone = { id: 'jellyfin', kind: 'jellyfin' as const, label: 'Hemmabio', url: 'http://jf.local:8096', user: 'jerry' }
    const c = clientFor(gone)
    await expect(c.ping()).rejects.toMatchObject({ kind: 'auth' })
    await expect(c.similar('t1')).resolves.toEqual([])
    expect(c.streamUrl('t1')).toBe('')
  })
})
