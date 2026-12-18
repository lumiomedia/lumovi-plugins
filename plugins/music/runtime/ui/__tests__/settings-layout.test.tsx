import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { getPlayerSnapshot, musicPlayer, _resetPlayerForTest } from '../../player/engine'
import { SettingsLayout } from '../settings-layout'
import { fakeClient, track } from './fake-client'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { useFakeAudio } from './player-fixture'

afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

describe('settings menu column on TV', () => {
  it('reaches the player bar even when the page is scrolled to the bottom (Jerry 2026-12-18: "går inte hela vägen ner")', async () => {
    __resetScopedStorage()
    saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
    _setClientFactoryForTest(() => fakeClient())
    _resetPlayerForTest()
    useFakeAudio()
    musicPlayer.play([track('1')], 0)
    await act(async () => { await new Promise((r) => setTimeout(r, 0)) })
    expect(getPlayerSnapshot().queue.current).not.toBeNull()
    render(<SettingsLayout platform="tv" active="sources"><div /></SettingsLayout>)
    const menu = screen.getByTestId('music-settings-menu')
    // Spelarens reserv längst ner (rummet + raden, 2 × 112) täcks; den negativa marginalen gör att sidan inte blir längre.
    expect(menu.style.minHeight).toBe('1304px')
    expect(menu.style.marginBottom).toBe('-224px')
  })

  it('without anything playing there is no player reserve to cover', () => {
    render(<SettingsLayout platform="tv" active="sources"><div /></SettingsLayout>)
    expect(screen.getByTestId('music-settings-menu').style.minHeight).toBe('1080px')
  })

  it('every settings page starts at the top: switching tab scrolls the page back up (Jerry 2026-12-18: "så man inte hamnar i mitten")', () => {
    const scroller = document.createElement('div')
    scroller.setAttribute('data-scroll', '')
    document.body.appendChild(scroller)
    const view = render(<SettingsLayout platform="tv" active="sources"><div /></SettingsLayout>, { container: scroller })
    scroller.scrollTop = 400
    view.rerender(<SettingsLayout platform="tv" active="layout"><div /></SettingsLayout>)
    expect(scroller.scrollTop).toBe(0)
    scroller.remove()
  })
})
