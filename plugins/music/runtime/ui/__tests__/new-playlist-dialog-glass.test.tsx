import { afterEach, describe, expect, it } from 'vitest'
import { act, cleanup, render, screen } from '@testing-library/react'
import { useEffect } from 'react'
import { useNewPlaylistDialog } from '../new-playlist-dialog'

afterEach(() => cleanup())

function Host() {
  const dialog = useNewPlaylistDialog('desktop')
  useEffect(() => { dialog.ask([], 'My list') }, []) // eslint-disable-line react-hooks/exhaustive-deps
  return <>{dialog.node}</>
}

describe('the playlist name dialog is glass, like the menus', () => {
  it('draws a blurred translucent box over a light scrim', async () => {
    await act(async () => { render(<Host />) })
    const box = screen.getByTestId('music-new-playlist-box')
    // happy-dom tappar sammansatta bakgrunder: färgen och oskärpan räcker som bevis.
    expect(box.style.backgroundColor).toBe('rgba(28, 30, 33, 0.55)')
    expect(box.style.backdropFilter).toBe('blur(26px) saturate(150%)')
    expect(box.style.borderRadius).toBe('22px')
    // Sidan bakom ska synas genom glaset.
    expect(screen.getByTestId('music-new-playlist-dialog').style.backgroundColor).toBe('rgba(0, 0, 0, 0.35)')
  })
})
