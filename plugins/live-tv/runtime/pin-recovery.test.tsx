import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'

const host = vi.hoisted(() => ({ has: true, reset: vi.fn(async (word: string) => word === 'solros') }))
vi.mock('@/lib/plugin-sdk', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  activeProfileHasRecoveryWord: () => host.has,
  resetActiveProfilePinWithRecoveryWord: host.reset,
}))

import { __resetForTests } from '@/lib/plugin-sdk'
import { PinGate } from './live-tv-ui'
import { PIN_MAX_FAILS, pinLockedOutFor } from './pin-lockout'

afterEach(cleanup)
beforeEach(() => { __resetForTests(); host.has = true; host.reset.mockClear() })

const gate = (onUnlocked = vi.fn()) => {
  render(<PinGate open title="PIN" wrongText="Wrong PIN" unlockLabel="Unlock" cancelLabel="Cancel" onVerify={async () => false} onClose={() => {}} onUnlocked={onUnlocked} />)
  return onUnlocked
}

describe('Glömt PIN? (2026-12-13)', () => {
  it('rätt återställningsord tar bort PIN:en och släpper in', async () => {
    const unlocked = gate()
    fireEvent.click(screen.getByText('Forgot PIN?'))
    const input = screen.getByTestId('pin-gate-recovery-input')
    fireEvent.change(input, { target: { value: 'solros' } })
    fireEvent.click(screen.getByText('Unlock'))
    await waitFor(() => expect(unlocked).toHaveBeenCalled())
    expect(host.reset).toHaveBeenCalledWith('solros')
  })

  it('fel ord visar felet och räknas mot spärren', async () => {
    const unlocked = gate()
    fireEvent.click(screen.getByText('Forgot PIN?'))
    for (let i = 0; i < PIN_MAX_FAILS; i++) {
      fireEvent.change(screen.getByTestId('pin-gate-recovery-input'), { target: { value: `fel${i}` } })
      fireEvent.click(screen.getByText('Unlock'))
      await waitFor(() => expect(host.reset).toHaveBeenCalledTimes(i + 1))
    }
    expect(await screen.findByRole('alert')).toBeTruthy()
    expect(pinLockedOutFor()).toBeGreaterThan(0)
    expect(unlocked).not.toHaveBeenCalled()
  })

  it('utan sparat ord finns inget Glömt PIN?', () => {
    host.has = false
    gate()
    expect(screen.queryByText('Forgot PIN?')).toBeNull()
  })
})
