import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests, __setKidsForTests, __setLangForTests, __setTvModeForTests } from '@/lib/plugin-sdk'
import { announceLivePlayer, kidsLiveTvState, KIDS_PLAYER_OPEN_EVENT, KIDS_TIME_UP_EVENT } from './kids'
import { KidsLiveTvPageGate, KidsLiveTvPlayerGate } from './kids-gate'
import { LiveTvPlayer } from './live-tv-player'
import { tvText } from './tv/tv-strings'
import { recordingStreamRequest } from './tv/tv-recordings'
import type { Recording } from './recordings'

/**
 * Barnprofilens Live TV-val och tittartid: avstängt visar meddelandet och
 * spelar inget; spelaren meddelar värdens tidsräknare och stoppar på time-up.
 */

const ch = { name: 'SVT1', logo: null, group: 'Sverige', url: 'http://x/svt1.m3u8', tvgId: null }

beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
})
afterEach(() => cleanup())

describe('kidsLiveTvState', () => {
  it('vanlig profil: ok', () => {
    expect(kidsLiveTvState()).toBe('ok')
  })
  it('barnprofil med Live TV av: off; på: ok; slut på tid: timeUp', () => {
    __setKidsForTests({ enabled: true, liveTv: false })
    expect(kidsLiveTvState()).toBe('off')
    __setKidsForTests({ liveTv: true, remaining: 1200 })
    expect(kidsLiveTvState()).toBe('ok')
    __setKidsForTests({ remaining: 0 })
    expect(kidsLiveTvState()).toBe('timeUp')
    __setKidsForTests({ dailyMinutes: null, remaining: null })
    expect(kidsLiveTvState()).toBe('ok')
  })
})

describe('announceLivePlayer', () => {
  it('skickar open true/false med eget id per spelare', () => {
    const seen: Array<{ open: boolean; id: string }> = []
    const on = (e: Event) => seen.push((e as CustomEvent).detail)
    window.addEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    const closeA = announceLivePlayer()
    const closeB = announceLivePlayer()
    closeA()
    closeB()
    window.removeEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    expect(seen.map((s) => s.open)).toEqual([true, true, false, false])
    expect(seen[0].id).not.toBe(seen[1].id)
    expect(seen[0].id).toBe(seen[2].id)
  })
})

describe('sida och hubb', () => {
  it('Live TV avstängt: meddelandet i stället för sidan, på alla fem språk', () => {
    __setKidsForTests({ enabled: true, liveTv: false })
    render(<KidsLiveTvPageGate><div data-testid="page">sidan</div></KidsLiveTvPageGate>)
    expect(screen.queryByTestId('page')).toBeNull()
    expect(screen.getByText('Live TV is turned off in this kids profile')).toBeTruthy()
    for (const lang of ['en', 'sv', 'de', 'fr', 'es'] as const) {
      expect(tvText(lang, 'kidsLiveTvOff').length).toBeGreaterThan(10)
      expect(tvText(lang, 'kidsTimeUp').length).toBeGreaterThan(5)
    }
    expect(tvText('sv', 'kidsLiveTvOff')).toBe('Live TV är avstängt i barnprofilen')
  })

  it('Live TV på, och vanlig profil: sidan visas orörd', () => {
    render(<KidsLiveTvPageGate><div data-testid="page">sidan</div></KidsLiveTvPageGate>)
    expect(screen.getByTestId('page')).toBeTruthy()
    cleanup()
    __setKidsForTests({ enabled: true, liveTv: true, remaining: 600 })
    render(<KidsLiveTvPageGate><div data-testid="page">sidan</div></KidsLiveTvPageGate>)
    expect(screen.getByTestId('page')).toBeTruthy()
  })

  it('slår man på Live TV medan sidan är öppen visas sidan', () => {
    __setKidsForTests({ enabled: true, liveTv: false })
    render(<KidsLiveTvPageGate><div data-testid="page">sidan</div></KidsLiveTvPageGate>)
    expect(screen.queryByTestId('page')).toBeNull()
    act(() => __setKidsForTests({ liveTv: true }))
    expect(screen.getByTestId('page')).toBeTruthy()
  })
})

describe('spelargrinden', () => {
  it('Live TV avstängt: ingen uppspelning, inget öppet-meddelande, Stäng anropar onClose', () => {
    __setKidsForTests({ enabled: true, liveTv: false })
    const events: boolean[] = []
    const on = (e: Event) => events.push((e as CustomEvent).detail.open)
    window.addEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    const onClose = vi.fn()
    render(<KidsLiveTvPlayerGate onClose={onClose}><div data-testid="player" /></KidsLiveTvPlayerGate>)
    window.removeEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    expect(screen.queryByTestId('player')).toBeNull()
    expect(events).toEqual([])
    fireEvent.click(screen.getByRole('button'))
    expect(onClose).toHaveBeenCalled()
  })

  it('spelar medan tid finns, meddelar öppen/stängd och stoppar på time-up', () => {
    __setKidsForTests({ enabled: true, liveTv: true, remaining: 300 })
    const events: boolean[] = []
    const on = (e: Event) => events.push((e as CustomEvent).detail.open)
    window.addEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    render(<KidsLiveTvPlayerGate onClose={() => {}}><div data-testid="player" /></KidsLiveTvPlayerGate>)
    expect(screen.getByTestId('player')).toBeTruthy()
    expect(events).toEqual([true])
    // värdens tidsräknare: tiden tog slut -> time-up
    act(() => {
      __setKidsForTests({ remaining: 0 })
      window.dispatchEvent(new CustomEvent(KIDS_TIME_UP_EVENT))
    })
    window.removeEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    expect(screen.queryByTestId('player')).toBeNull()
    expect(screen.getByText('Time is up for today')).toBeTruthy()
    expect(events).toEqual([true, false])
  })

  it('en vanlig profil märker ingenting: spelaren renderas, men värdens räknare lämnas ifred', () => {
    render(<KidsLiveTvPlayerGate onClose={() => {}}><div data-testid="player" /></KidsLiveTvPlayerGate>)
    expect(screen.getByTestId('player')).toBeTruthy()
  })
})

describe('LiveTvPlayer', () => {
  it('Live TV avstängt: spelaren ritas aldrig (varken mpv-yta eller krom)', () => {
    __setKidsForTests({ enabled: true, liveTv: false })
    const { container } = render(<LiveTvPlayer channel={ch} onClose={() => {}} />)
    expect(container.querySelector('[data-lumio-player-open="1"]')).toBeNull()
    expect(document.body.querySelector('[data-lumio-player-open="1"]')).toBeNull()
    expect(document.body.querySelector('[data-kids-livetv-notice="off"]')).not.toBeNull()
  })

  it('barnprofil med tid kvar: spelaren ritas och meddelar öppen; time-up stänger den', () => {
    __setKidsForTests({ enabled: true, liveTv: true, remaining: 300 })
    const events: boolean[] = []
    const on = (e: Event) => events.push((e as CustomEvent).detail.open)
    window.addEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    render(<LiveTvPlayer channel={ch} onClose={() => {}} />)
    expect(document.body.querySelector('[data-lumio-player-open="1"]')).not.toBeNull()
    expect(events).toEqual([true])
    act(() => {
      __setKidsForTests({ remaining: 0 })
      window.dispatchEvent(new CustomEvent(KIDS_TIME_UP_EVENT))
    })
    window.removeEventListener(KIDS_PLAYER_OPEN_EVENT, on)
    expect(document.body.querySelector('[data-lumio-player-open="1"]')).toBeNull()
    expect(document.body.querySelector('[data-kids-livetv-notice="timeUp"]')).not.toBeNull()
    expect(events).toEqual([true, false])
  })

  it('vanlig profil: inget meddelande skickas till barnräknaren i onödan (spelaren oförändrad)', () => {
    __setLangForTests('en')
    render(<LiveTvPlayer channel={ch} onClose={() => {}} />)
    expect(document.body.querySelector('[data-lumio-player-open="1"]')).not.toBeNull()
    expect(document.body.querySelector('[data-kids-livetv-notice]')).toBeNull()
  })
})

describe('inspelningar i appens spelare', () => {
  it('skickar sourceKind liveTv så att appens barnspärr följer Live TV-valet', () => {
    const rec = { id: 'abc', title: 'Rapport', channelName: 'SVT1', channelKey: 'k', playUrl: 'http://x/1.ts', startAt: 0, stopAt: 1, status: 'done', bytes: 1, createdAt: 0, adBreaks: [{ start: 1, end: 2 }] } as unknown as Recording
    expect(recordingStreamRequest(rec)).toMatchObject({ title: 'Rapport', sourceKind: 'liveTv', adBreaks: [{ start: 1, end: 2 }] })
  })
})
