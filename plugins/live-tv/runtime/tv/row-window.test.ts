import { describe, expect, it } from 'vitest'
import { rowWindowRange, stepToward } from './row-window'

describe('rowWindowRange', () => {
  const base = { count: 500, pitch: 82, overscan: 6 }
  it('ritar allt innan behållaren är mätt', () => {
    expect(rowWindowRange({ ...base, scrollTop: 0, viewport: 0 })).toEqual({ start: 0, end: 500 })
  })
  it('håller sig till skärmen plus marginalen', () => {
    // 900 px ryms 11 rader; 6 i marginal åt varje håll.
    expect(rowWindowRange({ ...base, scrollTop: 0, viewport: 900 })).toEqual({ start: 0, end: 17 })
    expect(rowWindowRange({ ...base, scrollTop: 82 * 100, viewport: 900 })).toEqual({ start: 94, end: 117 })
  })
  it('stannar vid listans slut', () => {
    expect(rowWindowRange({ ...base, scrollTop: 82 * 495, viewport: 900 })).toEqual({ start: 489, end: 500 })
    expect(rowWindowRange({ ...base, count: 3, scrollTop: 5000, viewport: 900 })).toEqual({ start: 3, end: 3 })
  })
})

describe('stepToward', () => {
  it('flyttar högst två rader per steg, åt båda hållen, och stannar på målet', () => {
    expect(stepToward(10, 15)).toBe(12)
    expect(stepToward(14, 15)).toBe(15)
    expect(stepToward(10, 4)).toBe(8)
    expect(stepToward(5, 4)).toBe(4)
    expect(stepToward(7, 7)).toBe(7)
  })
})
