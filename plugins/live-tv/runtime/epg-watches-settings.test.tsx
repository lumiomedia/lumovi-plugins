import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetPluginStorageForTests } from '@/lib/plugin-sdk'
import { addEpgWatch, getEpgWatches, nextEpgWatchAction } from './epg-watches'
import { EpgWatchesCard } from './epg-watches-settings'
import * as supporter from './supporter'

beforeEach(() => __resetPluginStorageForTests())
afterEach(() => { cleanup(); vi.restoreAllMocks() })

describe('Påminn / Spela in / Båda', () => {
  it('nextEpgWatchAction går runt', () => {
    expect(nextEpgWatchAction('remind')).toBe('record')
    expect(nextEpgWatchAction('record')).toBe('both')
    expect(nextEpgWatchAction('both')).toBe('remind')
  })

  it('skrivbordet: valet sparas per sökord, Påminn är förvalt', () => {
    const [w] = addEpgWatch('Bond')
    render(<EpgWatchesCard />)
    const group = screen.getByRole('group', { name: 'Bond — on a match' })
    expect(group).toBeInTheDocument()
    expect(screen.getByTestId(`lt-epg-watch-action-${w.id}-remind`)).toHaveAttribute('aria-pressed', 'true')
    fireEvent.click(screen.getByTestId(`lt-epg-watch-action-${w.id}-record`))
    expect(getEpgWatches()[0].action).toBe('record')
    fireEvent.click(screen.getByTestId(`lt-epg-watch-action-${w.id}-both`))
    expect(getEpgWatches()[0].action).toBe('both')
  })

  it('utan Plus öppnar Spela in supporterinställningarna i stället för att spara', () => {
    vi.spyOn(supporter, 'useFeatureLocked').mockReturnValue(true)
    const open = vi.spyOn(supporter, 'openSupporterSettings').mockImplementation(() => {})
    const [w] = addEpgWatch('Bond')
    render(<EpgWatchesCard />)
    fireEvent.click(screen.getByTestId(`lt-epg-watch-action-${w.id}-record`))
    expect(open).toHaveBeenCalledTimes(1)
    expect(getEpgWatches()[0].action).toBeUndefined()
  })
})
