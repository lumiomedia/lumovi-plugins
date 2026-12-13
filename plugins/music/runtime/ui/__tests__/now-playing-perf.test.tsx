import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { NowPlaying } from '../now-playing'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

// Räknar hur ofta själva vyn ritas: useCoverTone anropas en gång per rendering.
let toneCalls = 0
vi.mock('../cover-tone', () => ({ useCoverTone: () => { toneCalls += 1; return null } }))

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
  _setClientFactoryForTest(() => fakeClient())
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('now playing performance', () => {
  it('time updates move the timeline without re-rendering the whole view', async () => {
    const audio = useFakeAudio()
    musicPlayer.play([track('1'), track('2')], 0)
    await flush()
    render(<NowPlaying platform="tv" onClose={() => {}} onOpenQueue={() => {}} />)
    const before = toneCalls
    for (let i = 1; i <= 5; i++) {
      audio.currentTime = i * 10
      await act(async () => { audio.dispatchEvent(new Event('timeupdate')) })
    }
    expect(toneCalls).toBe(before)
    expect(screen.getByTestId('music-np-timeline').getAttribute('aria-valuenow')).toBe('50')
    expect(screen.getByText('0:50')).toBeTruthy()
  })
})
