import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { MiniPlayer, PHONE_MINI_GLASS } from '../mini-player'
import { fakeClient, track } from './fake-client'
import { useFakeAudio } from './player-fixture'

/*
  Jerry 2026-12-19 (telefonen, förhandsvisat): "kan den bli mer glass? nu är
  den bara grå". Kortet var en tät yta i omslagets ton, och ett grått omslag
  gav en grå platta. Nu glas: halvgenomskinligt med oskärpa bakom.
*/
const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient())
  useFakeAudio()
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('the phone mini player is glass', () => {
  it('names the glass: half-transparent dark, blurred behind, a thin light edge', () => {
    expect(PHONE_MINI_GLASS).toEqual({
      background: 'rgba(28,28,34,0.50)',
      backdropFilter: 'blur(26px) saturate(150%)',
      WebkitBackdropFilter: 'blur(26px) saturate(150%)',
      border: '1px solid rgba(255,255,255,0.14)',
      boxShadow: '0 8px 30px rgba(0,0,0,0.35)',
    })
  })

  it('the card wears it, and is no longer a solid plate in the cover\'s tone', async () => {
    render(<MiniPlayer platform="phone" onOpen={() => {}} />)
    act(() => { musicPlayer.play([track('1')], 0) })
    await flush()
    const card = screen.getByTestId('music-mini')
    expect(card.style.background).toBe('rgba(28, 28, 34, 0.50)')
    expect(card.style.background).not.toContain('color-mix')
  })
})
