import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { lt, useLargeText } from './use-large-text'

afterEach(() => {
  cleanup()
  delete document.documentElement.dataset.largeText
  document.documentElement.style.removeProperty('--lt-text')
})

function Probe() {
  const { active, textScale } = useLargeText()
  return <span data-testid="probe">{`${active}:${textScale}`}</span>
}

describe('useLargeText (appens synläge via <html>)', () => {
  it('av när appen inte märkt synläget', () => {
    render(<Probe />)
    expect(screen.getByTestId('probe').textContent).toBe('false:1')
  })
  it('läser attributet och textskalan, och följer ändringar', async () => {
    render(<Probe />)
    await act(async () => {
      document.documentElement.dataset.largeText = '1'
      document.documentElement.style.setProperty('--lt-text', '1.778')
      await new Promise((r) => setTimeout(r, 0))
    })
    expect(screen.getByTestId('probe').textContent).toBe('true:1.778')
  })
})

describe('lt', () => {
  it('skalar px bara i synläget', () => {
    expect(lt(15, { active: false, textScale: 1.8 })).toBe(15)
    expect(lt(15, { active: true, textScale: 1.8 })).toBe(27)
  })
})
