import { describe, expect, it, vi, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MobileTabBar, tabForView } from './mobile-tab-bar'
import { MT } from './mobile-tokens'

afterEach(cleanup)

describe('MobileTabBar', () => {
  it('ritar sex flikar med etiketter och markerar den aktiva', () => {
    render(<MobileTabBar view="guide" onGo={vi.fn()} onMore={vi.fn()} />)
    for (const label of ['Home', 'Channels', 'Guide', 'Sport', 'Search', 'More']) expect(screen.getByText(label)).toBeInTheDocument()
    expect(screen.getByTestId('tab-guide')).toHaveAttribute('aria-current', 'page')
    expect(screen.getByTestId('tab-hub')).not.toHaveAttribute('aria-current')
    expect(screen.getByTestId('tab-home')).not.toHaveAttribute('aria-current')
  })
  it('kanaldetalj räknas som Guide, multivy och inställningar som More', () => {
    expect(tabForView('channel')).toBe('guide')
    expect(tabForView('multi')).toBe('more')
    expect(tabForView('settings')).toBe('more')
    expect(tabForView('favs')).toBe('more')
    expect(tabForView('sport')).toBe('sport')
    expect(tabForView('hub')).toBe('hub')
  })
  it('tryck går till vyn, More ropar onMore', () => {
    const onGo = vi.fn(); const onMore = vi.fn()
    render(<MobileTabBar view="hub" onGo={onGo} onMore={onMore} />)
    fireEvent.click(screen.getByTestId('tab-sport'))
    expect(onGo).toHaveBeenCalledWith('sport')
    fireEvent.click(screen.getByTestId('tab-home'))
    expect(onGo).toHaveBeenCalledWith('home')
    fireEvent.click(screen.getByTestId('tab-hub'))
    expect(onGo).toHaveBeenCalledWith('hub')
    fireEvent.click(screen.getByTestId('tab-more'))
    expect(onMore).toHaveBeenCalled()
  })
  it('varje flik är minst 44 px hög', () => {
    render(<MobileTabBar view="hub" onGo={vi.fn()} onMore={vi.fn()} />)
    for (const id of ['home', 'hub', 'guide', 'sport', 'search', 'more']) expect(parseFloat(screen.getByTestId(`tab-${id}`).style.minHeight)).toBeGreaterThanOrEqual(44)
  })
  it('synläget: bara vald flik har etikett, alla flikar finns kvar och är minst 48 px', () => {
    document.documentElement.dataset.largeText = '1'
    document.documentElement.style.setProperty('--lt-text', '1.7')
    try {
      render(<MobileTabBar view="guide" onGo={vi.fn()} onMore={vi.fn()} />)
      expect(screen.getByText('Guide')).toBeInTheDocument()
      for (const hidden of ['Home', 'Channels', 'Sport', 'Search', 'More']) expect(screen.queryByText(hidden)).toBeNull()
      for (const id of ['home', 'hub', 'guide', 'sport', 'search', 'more']) {
        expect(screen.getByTestId(`tab-${id}`)).toHaveAttribute('aria-label')
        expect(parseFloat(screen.getByTestId(`tab-${id}`).style.minHeight)).toBeGreaterThanOrEqual(48)
      }
    } finally {
      delete document.documentElement.dataset.largeText
      document.documentElement.style.removeProperty('--lt-text')
    }
  })

  // Android-webviewen ger env(safe-area-inset-bottom) = 0 även med ett
  // navigeringsfält (Galaxy S21+, Android 15: 0 px mot värdens 48 px) — flik-
  // raden, arken och spelarens infokolumn hamnade under systemknapparna.
  // (happy-dom tappar calc/env i stilar, därför prövas token direkt.)
  it('bottenmarginalen tar värdens --android-inset-bottom, inte bara env()', () => {
    expect(MT.SAFE_BOTTOM).toContain('var(--android-inset-bottom')
    expect(MT.SAFE_BOTTOM).toContain('env(safe-area-inset-bottom')
  })
  it('publicerar sin höjd för app-övergripande ytor (musikens mini-spelare) och tar bort den när den försvinner', () => {
    const { unmount } = render(<MobileTabBar view="hub" onGo={vi.fn()} onMore={vi.fn()} />)
    expect(document.documentElement.style.getPropertyValue('--lumio-phone-tab-bar')).toContain(`${MT.TAB_BAR}px`)
    unmount()
    expect(document.documentElement.style.getPropertyValue('--lumio-phone-tab-bar')).toBe('')
  })
})
