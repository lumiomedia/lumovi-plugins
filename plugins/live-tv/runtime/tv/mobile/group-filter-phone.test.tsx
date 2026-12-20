import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PhoneGroupFilter } from './group-filter-phone'
import { setTvSettings } from '../tv-settings-store'
import { MORE_GROUPS } from '../group-chips'

afterEach(() => { cleanup(); act(() => { setTvSettings({ phoneGroupFilter: 'dropdown' }) }) })

const items = [
  { key: null, label: 'All', id: 'all' },
  { key: 'Sport', label: 'Sport', id: 'Sport' },
  { key: 'News', label: 'News', id: 'News' },
  { key: MORE_GROUPS, label: 'All groups (40)', id: 'more-groups' },
]
const layer = () => vi.fn((_close: () => void) => () => {})

describe('PhoneGroupFilter', () => {
  it('med inställningen rullande rad: chipraden, ingen dropdown', () => {
    act(() => { setTvSettings({ phoneGroupFilter: 'chips' }) })
    render(<PhoneGroupFilter items={items} value="Sport" onChange={vi.fn()} testId="guide-groups" pushLayer={layer()} />)
    expect(screen.getByTestId('guide-groups')).toHaveAttribute('data-row')
    expect(screen.getByTestId('chip-Sport').getAttribute('aria-pressed')).toBe('true')
    expect(screen.queryByTestId('guide-groups-dropdown')).toBeNull()
  })

  it('dropdown är standard: en knapp med den valda kategorin, och ingen chiprad', () => {
    render(<PhoneGroupFilter items={items} value="Sport" onChange={vi.fn()} testId="guide-groups" pushLayer={layer()} />)
    const button = screen.getByTestId('guide-groups-dropdown')
    expect(button).toHaveTextContent('Sport')
    expect(button.getAttribute('aria-expanded')).toBe('false')
    expect(parseFloat(button.style.minHeight)).toBeGreaterThanOrEqual(44)
    // Samma textstorlek som Nu/Tablå/Listor-väljaren ovanför (14 px), inte större.
    expect(button.style.fontSize).toBe('14px')
    expect(screen.queryByTestId('chip-News')).toBeNull()
    expect(screen.queryByTestId('group-menu')).toBeNull()
  })

  it('knappen öppnar en glasmeny med alla kategorier, den valda markerad', () => {
    act(() => { setTvSettings({ phoneGroupFilter: 'dropdown' }) })
    const pushLayer = layer()
    render(<PhoneGroupFilter items={items} value="Sport" onChange={vi.fn()} testId="guide-groups" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('guide-groups-dropdown'))
    const menu = screen.getByTestId('group-menu')
    expect(menu.style.backdropFilter).toContain('blur')
    // Ljus glasfyllning med skiftning: läses som glas även mot guidens mörka sida.
    expect(menu.style.backgroundColor.replace(/ /g, '')).toContain('rgba(52,56,66,0.6')
    expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(['All', 'Sport', 'News', 'All groups (40)'])
    expect(screen.getByTestId('group-menu-Sport').getAttribute('aria-selected')).toBe('true')
    expect(screen.getByTestId('group-menu-News').getAttribute('aria-selected')).toBe('false')
    // Bakåt stänger menyn: den anmäler sig som ett lager.
    expect(pushLayer).toHaveBeenCalledTimes(1)
    act(() => { pushLayer.mock.calls[0]![0]() })
    expect(screen.queryByTestId('group-menu')).toBeNull()
  })

  it('ett val ropar onChange med nyckeln och stänger menyn; Alla är null', () => {
    act(() => { setTvSettings({ phoneGroupFilter: 'dropdown' }) })
    const onChange = vi.fn()
    render(<PhoneGroupFilter items={items} value="Sport" onChange={onChange} testId="guide-groups" pushLayer={layer()} />)
    fireEvent.click(screen.getByTestId('guide-groups-dropdown'))
    fireEvent.click(screen.getByTestId('group-menu-News'))
    expect(onChange).toHaveBeenCalledWith('News')
    expect(screen.queryByTestId('group-menu')).toBeNull()
    fireEvent.click(screen.getByTestId('guide-groups-dropdown'))
    fireEvent.click(screen.getByTestId('group-menu-all'))
    expect(onChange).toHaveBeenLastCalledWith(null)
  })

  it('"Alla grupper" i menyn lämnar över till anroparen som i chipraden, och ett tryck utanför stänger', () => {
    act(() => { setTvSettings({ phoneGroupFilter: 'dropdown' }) })
    const onChange = vi.fn()
    render(<PhoneGroupFilter items={items} value={null} onChange={onChange} testId="guide-groups" pushLayer={layer()} />)
    expect(screen.getByTestId('guide-groups-dropdown')).toHaveTextContent('All')
    fireEvent.click(screen.getByTestId('guide-groups-dropdown'))
    fireEvent.click(screen.getByTestId('group-menu-more-groups'))
    expect(onChange).toHaveBeenCalledWith(MORE_GROUPS)
    fireEvent.click(screen.getByTestId('guide-groups-dropdown'))
    fireEvent.click(screen.getByTestId('group-menu-shade'))
    expect(screen.queryByTestId('group-menu')).toBeNull()
    expect(onChange).toHaveBeenCalledTimes(1)
  })
})
