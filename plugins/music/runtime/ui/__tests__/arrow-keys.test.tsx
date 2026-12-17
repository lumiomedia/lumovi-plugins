import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render } from '@testing-library/react'
import { useArrowSteps } from '../arrow-keys'

afterEach(() => { cleanup(); document.body.innerHTML = '' })

function Stepper({ onStep, enabled = true }: { onStep(d: number): void; enabled?: boolean }) {
  useArrowSteps(onStep, enabled)
  return null
}

describe('arrow keys on the desktop (Jerry 2026-12-17: "pilar på datorn borde gå att bläddra med")', () => {
  it('left and right step the view that listens', () => {
    const step = vi.fn()
    render(<Stepper onStep={step} />)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'ArrowLeft' })
    expect(step.mock.calls).toEqual([[1], [-1]])
  })

  it('only the newest view steps: the coverflow over the home takes the keys from the hero', () => {
    const hero = vi.fn()
    const flow = vi.fn()
    const view = render(<><Stepper onStep={hero} /><Stepper onStep={flow} /></>)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(flow).toHaveBeenCalledTimes(1)
    expect(hero).not.toHaveBeenCalled()
    view.rerender(<Stepper onStep={hero} />)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(hero).toHaveBeenCalledTimes(1)
  })

  it('leaves the keys alone while typing, on a slider, with a modifier, or when someone else took them', () => {
    const step = vi.fn()
    render(<Stepper onStep={step} />)
    const input = document.createElement('input')
    document.body.appendChild(input)
    fireEvent.keyDown(input, { key: 'ArrowRight' })
    const slider = document.createElement('div')
    slider.setAttribute('role', 'slider')
    document.body.appendChild(slider)
    fireEvent.keyDown(slider, { key: 'ArrowRight' })
    fireEvent.keyDown(window, { key: 'ArrowRight', metaKey: true })
    const taken = new KeyboardEvent('keydown', { key: 'ArrowRight', cancelable: true, bubbles: true })
    taken.preventDefault()
    window.dispatchEvent(taken)
    expect(step).not.toHaveBeenCalled()
  })

  it('does nothing when switched off (TV: the remote moves focus)', () => {
    const step = vi.fn()
    render(<Stepper onStep={step} enabled={false} />)
    fireEvent.keyDown(window, { key: 'ArrowRight' })
    expect(step).not.toHaveBeenCalled()
  })
})
