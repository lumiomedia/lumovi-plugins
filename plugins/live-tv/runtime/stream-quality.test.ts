import { describe, expect, it } from 'vitest'
import { hlsJsLevel, mpvHlsBitrate, nativeQualityOption, nextStreamQuality, sanitizeStreamQuality } from './stream-quality'

describe('fast videokvalitet', () => {
  it('hls.js: högsta eller lägsta nivån efter bithastighet, -1 = adaptivt', () => {
    const levels = [{ bitrate: 3_000_000 }, { bitrate: 800_000 }, { bitrate: 6_000_000 }]
    expect(hlsJsLevel(levels, 'best')).toBe(2)
    expect(hlsJsLevel(levels, 'lowest')).toBe(1)
    expect(hlsJsLevel(levels, 'auto')).toBe(-1)
    expect(hlsJsLevel([], 'best')).toBe(-1)
  })
  it('mpv: lägsta → min, annars max (mpv:s förval)', () => {
    expect(mpvHlsBitrate('lowest')).toBe('min')
    expect(mpvHlsBitrate('best')).toBe('max')
    expect(mpvHlsBitrate('auto')).toBe('max')
  })
  it('Android: bara det som avviker skickas', () => {
    expect(nativeQualityOption('auto', false)).toEqual({})
    expect(nativeQualityOption('best', true)).toEqual({ quality: 'best', tunneling: true })
  })
  it('sanering och växling', () => {
    expect(sanitizeStreamQuality('lowest')).toBe('lowest')
    expect(sanitizeStreamQuality('x')).toBe('auto')
    expect([nextStreamQuality('auto'), nextStreamQuality('best'), nextStreamQuality('lowest')]).toEqual(['best', 'lowest', 'auto'])
  })
})
