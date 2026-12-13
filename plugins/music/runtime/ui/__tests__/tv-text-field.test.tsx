import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, createEvent, fireEvent, render, screen } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { SourcesSettings } from '../sources-settings'
import { SpotifyImport } from '../spotify-import'

const pushLayer = () => () => {}
beforeEach(() => { __resetScopedStorage(); __setTvModeForTests(true) })
afterEach(() => { cleanup(); __setTvModeForTests(false) })

/*
  Mi Box 2026-12-13 (Jerry): every time focus moved to a text field the
  on-screen keyboard came up, so the remote could not be used to move down
  through the fields to the buttons. A field that cannot be edited does not
  raise the keyboard: on TV a field is read-only until OK is pressed on it.
*/
describe('text fields on TV: the keyboard comes on OK, not on focus', () => {
  const openForm = () => {
    render(<SourcesSettings platform="tv" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    return screen.getByTestId('music-src-address') as HTMLInputElement
  }

  it('a field that only has focus cannot be typed in, so no keyboard', () => {
    const field = openForm()
    expect(field.readOnly).toBe(true)
    fireEvent.focus(field)
    expect(field.readOnly).toBe(true)
    expect(field.getAttribute('inputmode')).toBe('none')
  })

  it('OK opens it for typing; leaving it closes it again', () => {
    const field = openForm()
    fireEvent.focus(field)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(field.readOnly).toBe(false)
    expect(field.getAttribute('inputmode')).not.toBe('none')
    fireEvent.change(field, { target: { value: 'http://nas.local:4533' } })
    expect(field.value).toBe('http://nas.local:4533')
    fireEvent.blur(field)
    expect(field.readOnly).toBe(true)
  })

  it('while typing, OK (the keyboard\'s Done) and Back stop typing without leaving the form', () => {
    const field = openForm()
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(field.readOnly).toBe(false)
    const back = createEvent.keyDown(field, { key: 'Escape' })
    fireEvent(field, back)
    expect(field.readOnly).toBe(true)
    // The form is still there: Back closed the keyboard, not the form.
    expect(back.defaultPrevented).toBe(true)
    expect(screen.getByTestId('music-src-form')).toBeTruthy()
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(field.readOnly).toBe(false)
    fireEvent.keyDown(field, { key: 'Enter' })
    expect(field.readOnly).toBe(true)
  })

  it('the arrow keys are left alone while the field is closed, so focus can move on', () => {
    const field = openForm()
    const down = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true })
    field.dispatchEvent(down)
    expect(down.defaultPrevented).toBe(false)
    expect(field.readOnly).toBe(true)
  })

  it('the same goes for the ListenBrainz token and the Spotify link', async () => {
    render(<SpotifyImport platform="tv" onCreated={() => {}} />)
    const link = screen.getByTestId('music-import-link') as HTMLInputElement
    expect(link.readOnly).toBe(true)
    fireEvent.keyDown(link, { key: 'Enter' })
    expect(link.readOnly).toBe(false)
  })

  it('desktop and phone fields are ordinary fields', () => {
    __setTvModeForTests(false)
    render(<SourcesSettings platform="desktop" pushLayer={pushLayer} />)
    fireEvent.click(screen.getByTestId('music-src-add'))
    const field = screen.getByTestId('music-src-address') as HTMLInputElement
    expect(field.readOnly).toBe(false)
    expect(field.getAttribute('inputmode')).toBe('url')
  })
})
