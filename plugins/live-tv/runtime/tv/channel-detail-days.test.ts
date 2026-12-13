import { describe, expect, it } from 'vitest'
import { dayOffsetsFor } from './channel-detail'

describe('kanalsidans dagar (guidehistorik 2026-12-13)', () => {
  it('två dagar bakåt som förut, fler när historiken räcker längre', () => {
    expect(dayOffsetsFor(0)).toEqual([-2, -1, 0, 1, 2])
    expect(dayOffsetsFor(1)).toEqual([-2, -1, 0, 1, 2])
    expect(dayOffsetsFor(7)).toEqual([-7, -6, -5, -4, -3, -2, -1, 0, 1, 2])
  })
})
