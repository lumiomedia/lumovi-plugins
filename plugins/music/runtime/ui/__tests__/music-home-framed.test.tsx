import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { _resetPoolForTest } from '../../library/pool'
import { MusicHome, _resetHomeCacheForTest } from '../music-home'
import { album, fakeClient } from './fake-client'

beforeEach(() => { __resetScopedStorage(); _resetPoolForTest(); _resetHomeCacheForTest() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe('home inside the music menu (framed)', () => {
  it('phone: Party mode keeps its own width instead of filling the row alone', async () => {
    saveSource({ kind: 'subsonic', label: 'Up', url: 'http://up', user: 'u' })
    _setClientFactoryForTest(() => fakeClient({ newestAlbums: vi.fn(async () => [album('a1')]) }))
    render(<MusicHome platform="phone" framed openAlbum={vi.fn()} openPlaylist={vi.fn()} openSources={vi.fn()} openParty={vi.fn()} />)
    const chip = await screen.findByTestId('music-open-party')
    expect(chip.style.flex).not.toBe('1 1 0px')
    expect(screen.queryByRole('searchbox')).toBeNull()
  })
})
