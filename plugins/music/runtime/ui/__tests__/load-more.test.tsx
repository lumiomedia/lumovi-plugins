import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { LoadMore } from '../sections/load-more'

type Cb = (entries: Array<{ isIntersecting: boolean }>) => void
let observers: Array<{ cb: Cb; options?: { rootMargin?: string } }> = []
class FakeIO { constructor(public cb: Cb, public options?: { rootMargin?: string }) { observers.push(this) } observe() {} disconnect() {} }

afterEach(() => { cleanup(); observers = []; vi.unstubAllGlobals() })

describe('loading the next page', () => {
  it('desktop and phone: the next page is asked for when the end of the list comes near, with no button', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const onMore = vi.fn()
    const view = render(<LoadMore platform="desktop" testId="more" more loading={false} onMore={onMore} />)
    expect(screen.getByTestId('more').hasAttribute('data-music-auto-more')).toBe(true)
    expect(screen.queryByText('Load more')).toBeNull()
    expect(observers.at(-1)!.options!.rootMargin).toBe('0px 0px 800px 0px')
    observers.at(-1)!.cb([{ isIntersecting: false }])
    expect(onMore).not.toHaveBeenCalled()
    observers.at(-1)!.cb([{ isIntersecting: true }])
    expect(onMore).toHaveBeenCalledTimes(1)
    // Medan en sida hämtas frågas det inte igen.
    view.rerender(<LoadMore platform="desktop" testId="more" more loading onMore={onMore} />)
    observers.at(-1)!.cb([{ isIntersecting: true }])
    expect(onMore).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('more').textContent).toBe('Loading…')
    view.rerender(<LoadMore platform="desktop" testId="more" more={false} loading={false} onMore={onMore} />)
    expect(screen.queryByTestId('more')).toBeNull()
  })

  it('TV keeps the button (the remote scrolls by moving focus)', () => {
    vi.stubGlobal('IntersectionObserver', FakeIO)
    const onMore = vi.fn()
    render(<LoadMore platform="tv" testId="more" more loading={false} onMore={onMore} />)
    fireEvent.click(screen.getByText('Load more'))
    expect(onMore).toHaveBeenCalledTimes(1)
    expect(observers).toHaveLength(0)
  })
})
