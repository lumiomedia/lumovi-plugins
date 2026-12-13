import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetForTests, __setTvModeForTests } from '@/lib/plugin-sdk'

// Profilen har en PIN (1234). Samma app-API:er som sektionstestet stubbar.
vi.mock('@/lib/plugin-sdk', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/plugin-sdk')>()
  return {
    ...actual,
    getHomeOverridePluginId: () => null,
    onHomeOverridePluginChanged: () => () => {},
    onProfileChanged: () => () => {},
    tryEnableHomeOverridePlugin: () => ({ ok: true }),
    disableHomeOverridePlugin: () => {},
    activeProfileHasPin: () => true,
    verifyActiveProfilePin: async (pin: string) => pin === '1234',
  }
})

import { LiveTvSettingsSection } from './live-tv-settings-section'
import { setTvSettings } from './tv/tv-settings-store'
import { __resetPinSessionForTests } from './channel-locks'

beforeEach(() => {
  __resetForTests()
  __resetPinSessionForTests()
  __setTvModeForTests(false)
  window.sessionStorage.setItem('lumio.liveTv.settingsOpen', JSON.stringify(['playlists', 'behaviour']))
  vi.stubGlobal('fetch', (() => Promise.resolve({ ok: true, status: 200, json: async () => ({}) } as unknown as Response)) as typeof fetch)
})

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
})

describe('LiveTvSettingsSection bakom PIN', () => {
  it('visar inte sidan förrän PIN:en stämmer när inställningarna är låsta', async () => {
    setTvSettings({ pinForSettings: true })
    render(<LiveTvSettingsSection />)
    expect(screen.queryByTestId('lt-start-view')).toBeNull()
    const input = screen.getByRole('dialog').querySelector('input') as HTMLInputElement
    fireEvent.change(input, { target: { value: '1234' } })
    await act(async () => { fireEvent.keyDown(input, { key: 'Enter' }) })
    await waitFor(() => expect(screen.getByTestId('lt-start-view')).toBeTruthy())
  })

  it('stängd PIN-ruta lämnar en låst sida med en knapp som öppnar den igen', () => {
    setTvSettings({ pinForSettings: true })
    render(<LiveTvSettingsSection />)
    fireEvent.keyDown(screen.getByRole('dialog').querySelector('input') as HTMLInputElement, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.queryByTestId('lt-start-view')).toBeNull()
    fireEvent.click(screen.getByTestId('lt-settings-locked-unlock'))
    expect(screen.getByRole('dialog')).toBeTruthy()
  })

  it('utan låsta inställningar visas sidan direkt', () => {
    render(<LiveTvSettingsSection />)
    expect(screen.getByTestId('lt-start-view')).toBeTruthy()
  })
})
