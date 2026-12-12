import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PlayerErrorActions, nextNeighbour } from './player-error-actions'
import type { M3uChannel } from '../live-tv-data'

const ch = (name: string, url = name): M3uChannel => ({ name, url, logo: null, group: 'g', tvgId: null })

afterEach(cleanup)

describe('nextNeighbour', () => {
  it('returns the channel after the current one and wraps at the end', () => {
    const list = [ch('A'), ch('B'), ch('C')]
    expect(nextNeighbour(list, list[1])?.name).toBe('C')
    expect(nextNeighbour(list, list[2])?.name).toBe('A')
  })
  it('returns null when there is no other channel', () => {
    expect(nextNeighbour([ch('A')], ch('A'))).toBeNull()
    expect(nextNeighbour([], ch('A'))).toBeNull()
  })
})

describe('PlayerErrorActions', () => {
  it('shows Try again, Next channel and the other source, and runs them', () => {
    const onRetry = vi.fn(); const onNext = vi.fn(); const onOther = vi.fn()
    render(<PlayerErrorActions onRetry={onRetry} onNext={onNext} other={ch('SVT1 FHD', 'b/1')} onOther={onOther} />)
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    fireEvent.click(screen.getByRole('button', { name: 'Next channel' }))
    fireEvent.click(screen.getByRole('button', { name: 'Try SVT1 FHD' }))
    expect(onRetry).toHaveBeenCalled()
    expect(onNext).toHaveBeenCalled()
    expect(onOther).toHaveBeenCalled()
  })
  it('leaves out the buttons that have nothing to do', () => {
    render(<PlayerErrorActions onRetry={() => {}} />)
    expect(screen.queryByRole('button', { name: 'Next channel' })).toBeNull()
    expect(screen.queryByRole('button', { name: /^Try (?!again)/ })).toBeNull()
    expect(screen.getByRole('button', { name: 'Try again' })).toBeTruthy()
  })
})
