import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { __resetForTests } from '@/lib/plugin-sdk'
import { GroupsSection } from './group-arrange'
import { getTvSettings } from './tv-settings-store'
import { tvText } from './tv-strings'

const tt = (key: Parameters<typeof tvText>[1], vars?: Record<string, string | number>) => tvText('en', key, vars)
const nav = { pushLayer: () => () => {} }

beforeEach(() => __resetForTests())
afterEach(cleanup)

describe('Grupper i inställningarna', () => {
  it('Visa bara favoriter växlar inställningen', () => {
    render(<GroupsSection model={{ groups: ['News'] }} nav={nav} tt={tt} />)
    fireEvent.click(screen.getByTestId('setting-favouritesOnly'))
    expect(getTvSettings().favouritesOnly).toBe(true)
  })
  it('Ordna grupper: ▼ flyttar och slår om till egen ordning; Återställ går tillbaka', () => {
    render(<GroupsSection model={{ groups: ['News', 'Sport', 'Kids'] }} nav={nav} tt={tt} />)
    fireEvent.click(screen.getByTestId('setting-arrangeGroups'))
    fireEvent.click(screen.getByTestId('group-down-News'))
    expect(getTvSettings().groupCustomOrder).toEqual(['Sport', 'News', 'Kids'])
    expect(getTvSettings().groupOrder).toBe('custom')
    fireEvent.click(screen.getByTestId('group-arrange-reset'))
    expect(getTvSettings().groupCustomOrder).toEqual([])
    expect(getTvSettings().groupOrder).toBe('playlist')
  })
})
