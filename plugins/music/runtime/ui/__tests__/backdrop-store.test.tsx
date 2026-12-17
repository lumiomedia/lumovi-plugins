import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { _resetBackdropForTest, setAlbumBackdrop, setBrowseBackdrop, setFeaturedBackdrop, setFocusBackdrop, useBackdropCover } from '../backdrop-store'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

let seen: string | null = null
function Probe() { seen = useBackdropCover()?.coverId ?? null; return null }
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => {
  __resetScopedStorage(); _resetBackdropForTest()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest(); _resetBackdropForTest() })

describe('the background', () => {
  it('follows the album in focus while music plays, and goes back to the playing album when focus leaves (Jerry 2026-12-17)', async () => {
    render(<Probe />)
    act(() => setFeaturedBackdrop('src-1', 'featured'))
    expect(seen).toBe('featured')
    act(() => { musicPlayer.play([track('1', { coverId: 'playing' })], 0) })
    await flush()
    // Hemmets utvalda album som bara står där tar inte över från musiken …
    expect(seen).toBe('playing')
    // … men ett hero-album man själv bläddrat till gör det.
    act(() => setFocusBackdrop('src-1', 'hero'))
    expect(seen).toBe('hero')
    act(() => setFocusBackdrop())
    expect(seen).toBe('playing')
    // En öppen albumsida är också ett album i fokus.
    act(() => setAlbumBackdrop('src-1', 'page'))
    expect(seen).toBe('page')
    // Coverflow-bläddringen går före allt, tills man är tillbaka.
    act(() => setBrowseBackdrop('src-1', 'browsed'))
    expect(seen).toBe('browsed')
    act(() => setBrowseBackdrop())
    expect(seen).toBe('page')
    act(() => setAlbumBackdrop())
    expect(seen).toBe('playing')
    act(() => { musicPlayer.stop() })
    await flush()
    expect(seen).toBe('featured')
  })

})
