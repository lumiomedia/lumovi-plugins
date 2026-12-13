import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
vi.mock('@/lib/plugin-sdk', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/lib/plugin-sdk')
  return { ...actual, isAndroidTauriEnv: false }
})
import { __resetForTests } from '@/lib/plugin-sdk'
import { RecordingSettingsDesktop, RecordingSettingsRows, RecordingSettingsTvRows } from './recording-settings'
import { getTvSettings } from './tv/tv-settings-store'
import { getAutoRecordHere } from './auto-record'
import { tvText, type TvStringKey } from './tv/tv-strings'

const tt = (key: TvStringKey, vars?: Record<string, string | number>) => tvText('en', key, vars)
// Raderna läser inspelningslistan (ledigt utrymme); ingen app i testet.
beforeEach(() => { vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ recordings: [], folder: '/r', freeBytes: 5_000_000_000, keepFreeBytes: 2_000_000_000 }), { status: 200, headers: { 'content-type': 'application/json' } }))) })
afterEach(() => { cleanup(); __resetForTests(); vi.unstubAllGlobals() })

describe('timeshift on this device — not Android', () => {
  it('hides the per-device switch where mpv handles the buffer itself', () => {
    render(<RecordingSettingsRows settings={getTvSettings()} tt={tt} phone onOpen={() => {}} />)
    expect(screen.queryByTestId('setting-timeshiftDevice')).toBeNull()
    expect(screen.getByTestId('setting-timeshiftEnabled')).toBeTruthy()
    cleanup()
    render(<RecordingSettingsDesktop tvSettings={getTvSettings()} tt={tt} />)
    expect(screen.queryByTestId('lt-timeshift-device')).toBeNull()
    cleanup()
    render(<RecordingSettingsTvRows tvSettings={getTvSettings()} tt={tt} />)
    expect(screen.queryByTestId('tv-timeshift-device')).toBeNull()
  })
})

describe('recording settings parity (Jerry 2026-11-10: every setting on every surface)', () => {
  it('the TV rows and the plugin rows carry keep-free and free-space like the desktop card', () => {
    render(<RecordingSettingsTvRows tvSettings={getTvSettings()} tt={tt} />)
    expect(screen.getByTestId('tv-record-keep-free')).toHaveTextContent('Keep free')
    expect(screen.getByTestId('tv-record-free-space')).toBeTruthy()
    cleanup()
    render(<RecordingSettingsRows settings={getTvSettings()} tt={tt} phone onOpen={() => {}} />)
    expect(screen.getByTestId('setting-recordKeepFree')).toHaveTextContent('Keep free')
    expect(screen.getByTestId('setting-recordFreeSpace')).toBeTruthy()
  })
})

describe('Spela in automatiskt på den här enheten', () => {
  it('finns på alla tre ytorna och växlar enhetens val', () => {
    render(<RecordingSettingsDesktop tvSettings={getTvSettings()} tt={tt} />)
    const desk = screen.getByTestId('lt-record-auto-here')
    expect(desk).toHaveTextContent('Record automatically on this device')
    const before = getAutoRecordHere()
    fireEvent.click(desk.querySelector('button, [role="switch"], input') as HTMLElement)
    expect(getAutoRecordHere()).toBe(!before)
    cleanup()
    render(<RecordingSettingsRows settings={getTvSettings()} tt={tt} phone onOpen={() => {}} />)
    fireEvent.click(screen.getByTestId('setting-recordAutoHere'))
    expect(getAutoRecordHere()).toBe(before)
    cleanup()
    render(<RecordingSettingsTvRows tvSettings={getTvSettings()} tt={tt} />)
    expect(screen.getByTestId('tv-record-auto-here')).toHaveTextContent('Record automatically on this device')
  })
})


describe('Radera inspelningar efter N dagar', () => {
  it('finns på alla tre ytorna och skickar keepDays till appen', async () => {
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ recordings: [], folder: '/r', freeBytes: 5_000_000_000, keepFreeBytes: 2_000_000_000, keepDays: 0 }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
    render(<RecordingSettingsDesktop tvSettings={getTvSettings()} tt={tt} />)
    const row = await screen.findByTestId('lt-record-keep-days')
    expect(row).toHaveTextContent('Delete recordings after')
    expect(screen.getByTestId('lt-record-keep-days-0')).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('lt-record-keep-days-0')).toHaveTextContent('Never')
    fireEvent.click(screen.getByTestId('lt-record-keep-days-30'))
    await vi.waitFor(() => expect(posts).toContainEqual({ folder: '/r', keepFreeGb: 2, keepDays: 30 }))
    cleanup()
    render(<RecordingSettingsRows settings={getTvSettings()} tt={tt} phone onOpen={() => {}} />)
    expect(await screen.findByTestId('setting-recordKeepDays')).toHaveTextContent('Delete recordings after')
    cleanup()
    render(<RecordingSettingsTvRows tvSettings={getTvSettings()} tt={tt} />)
    expect(await screen.findByTestId('tv-record-keep-days')).toHaveTextContent('Never')
  })

  it('byte av "håll ledigt" skickar inte keepDays (appen behåller valet)', async () => {
    const posts: Record<string, unknown>[] = []
    vi.stubGlobal('fetch', vi.fn(async (_url: string, init?: RequestInit) => {
      if (init?.method === 'POST') posts.push(JSON.parse(String(init.body)))
      return new Response(JSON.stringify({ recordings: [], folder: '/r', freeBytes: 5, keepFreeBytes: 2_000_000_000, keepDays: 14 }), { status: 200, headers: { 'content-type': 'application/json' } })
    }))
    render(<RecordingSettingsDesktop tvSettings={getTvSettings()} tt={tt} />)
    await screen.findByTestId('lt-record-keep-days')
    fireEvent.click(screen.getByTestId('lt-record-keep-free-5'))
    await vi.waitFor(() => expect(posts.length).toBe(1))
    expect(posts[0]).toEqual({ folder: '/r', keepFreeGb: 5 })
  })
})
