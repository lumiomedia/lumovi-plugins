import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { renderHook, waitFor } from '@testing-library/react'
import { toneSampleUrl, useImageTone } from './backdrop'

/*
  Mi Box 2026-12-13: the rail around the home screen never took the hero's
  colour. The web view already held the hero image in its cache WITHOUT
  cross-origin rights (it is shown as a plain background image), and asking
  for the very same address with crossOrigin was refused — the sample failed
  and the rail fell back to its grey. Another address for the same picture
  loads fine.
*/
const HERO = 'https://image.tmdb.org/t/p/w1280/abc.jpg'
let asked: string[] = []
let refuse: (src: string) => boolean

beforeEach(() => {
  asked = []
  refuse = () => false
  try { window.localStorage.removeItem('lumio.sport.backdrop-tones.v1') } catch { /* no store in this environment */ }
  class FakeImage {
    crossOrigin = ''
    decoding = ''
    onload: (() => void) | null = null
    onerror: (() => void) | null = null
    set src(value: string) {
      asked.push(value)
      queueMicrotask(() => (refuse(value) ? this.onerror?.() : this.onload?.()))
    }
  }
  vi.stubGlobal('Image', FakeImage)
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
    drawImage: () => {},
    getImageData: () => ({ data: new Uint8ClampedArray([100, 96, 64, 255, 98, 98, 66, 255]) }),
  } as unknown as CanvasRenderingContext2D)
})
afterEach(() => { vi.unstubAllGlobals(); vi.restoreAllMocks() })

describe('the tone of a picture the page already shows', () => {
  it('a TMDB picture is sampled from its small size', () => {
    expect(toneSampleUrl(HERO)).toBe('https://image.tmdb.org/t/p/w300/abc.jpg')
  })

  it('any other address gets a marker, so the cached copy is not reused', () => {
    expect(toneSampleUrl('https://example.org/art/cover.jpg')).toBe('https://example.org/art/cover.jpg?lumio-tone=1')
    expect(toneSampleUrl('https://example.org/art/cover.jpg?size=2')).toBe('https://example.org/art/cover.jpg?size=2&lumio-tone=1')
  })

  it('a local or data picture has no other address', () => {
    expect(toneSampleUrl('/sport-backgrounds/hockey.webp')).toBeNull()
    expect(toneSampleUrl('data:image/png;base64,AAAA')).toBeNull()
  })

  it('when the shown address is refused, the tone comes from the other address', async () => {
    refuse = (src) => src === HERO
    const { result } = renderHook(() => useImageTone(HERO, true))
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(asked).toEqual([HERO, 'https://image.tmdb.org/t/p/w300/abc.jpg'])
  })

  it('a picture that loads at once is asked for only once', async () => {
    const other = 'https://image.tmdb.org/t/p/w1280/def.jpg'
    const { result } = renderHook(() => useImageTone(other, true))
    await waitFor(() => expect(result.current).not.toBeNull())
    expect(asked).toEqual([other])
  })

  it('refused at both addresses: no tone, and no endless retry', async () => {
    refuse = () => true
    const gone = 'https://image.tmdb.org/t/p/w1280/gone.jpg'
    const { result } = renderHook(() => useImageTone(gone, true))
    await waitFor(() => expect(asked.length).toBe(2))
    expect(result.current).toBeNull()
  })
})
