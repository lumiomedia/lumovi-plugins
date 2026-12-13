import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { MusicPage } from '../music-page'
import { fakeClient } from './fake-client'

const props = { pageId: 'music', onNavigate: vi.fn(), onOpenDetails: vi.fn() }

beforeEach(() => {
  __resetScopedStorage()
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u', credentialId: 'c1' })
  _setClientFactoryForTest(() => fakeClient())
})
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe('MusicPage', () => {
  it('opens an album and Back returns home', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-album-a1'))
    await waitFor(() => expect(screen.getByText('Song 3')).toBeTruthy())
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(true)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
  })

  it('Back on the home view is left to the host', async () => {
    render(<MusicPage {...props} />)
    await waitFor(() => expect(screen.getByTestId('music-album-a1')).toBeTruthy())
    const ev = new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })
    window.dispatchEvent(ev)
    expect(ev.defaultPrevented).toBe(false)
  })

  it('marks its root for the shared focus styles', () => {
    const { container } = render(<MusicPage {...props} />)
    expect(container.querySelector('[data-live-tv-tv-root][data-music-root]')).not.toBeNull()
  })

  it('Sources opens settings; Back closes the form before the page', async () => {
    render(<MusicPage {...props} />)
    fireEvent.click(screen.getByTestId('music-open-sources'))
    await waitFor(() => expect(screen.getByTestId('music-sources')).toBeTruthy())
    fireEvent.click(screen.getByTestId('music-src-add'))
    expect(screen.getByTestId('music-src-form')).toBeTruthy()
    const back = () => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))
    back()
    await waitFor(() => expect(screen.queryByTestId('music-src-form')).toBeNull())
    expect(screen.getByTestId('music-sources')).toBeTruthy()
    back()
    await waitFor(() => expect(screen.queryByTestId('music-sources')).toBeNull())
  })
})
