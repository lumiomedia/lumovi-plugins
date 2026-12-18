import { afterEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { PillButton } from '../music-home'

afterEach(() => cleanup())

const isWhite = (v: string) => v === '#fff' || v === 'rgb(255, 255, 255)' || v === '#ffffff'

describe('primary buttons are white like the home Play button (Jerry 2026-12-18: "samma överallt")', () => {
  it('an accent pill is white with black text', () => {
    render(<PillButton accent testId="p" platform="tv" onPress={() => {}}>Play</PillButton>)
    const el = screen.getByTestId('p')
    expect(isWhite(el.style.background)).toBe(true)
    expect(el.style.color === '#000' || el.style.color === 'rgb(0, 0, 0)').toBe(true)
  })
})
