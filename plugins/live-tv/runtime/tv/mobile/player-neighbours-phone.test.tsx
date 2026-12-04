import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen } from '@testing-library/react'
import { mountPhone } from './__phone-mount'

// Spelaren ritar sina grannar (kanallistan under bilden) så att de kan läsas av.
vi.mock('../../live-tv-player', () => ({
  LiveTvPlayer: ({ tv }: { tv?: { neighbours: { name: string }[] } }) => <div data-testid="player-neighbours">{tv?.neighbours.map((c) => c.name).join(',')}</div>,
}))

// Fixturen: A och B i Sport, C i News.
describe('Spelarens kanallista följer kategorin kanalen startades från', () => {
  it('Channels-fliken: vald kategori → bara den kategorins kanaler', async () => {
    mountPhone({ view: 'hub' })
    const grid = await screen.findByTestId('all-channels')
    fireEvent.click(screen.getByTestId('chip-News'))
    fireEvent.click(grid.querySelectorAll('[data-f]')[0])
    expect(await screen.findByTestId('player-neighbours')).toHaveTextContent(/^C$/)
  })
  it('Channels-fliken utan kategori: hela listan', async () => {
    mountPhone({ view: 'hub' })
    const grid = await screen.findByTestId('all-channels')
    fireEvent.click(grid.querySelectorAll('[data-f]')[2])
    expect(await screen.findByTestId('player-neighbours')).toHaveTextContent(/^A,B,C$/)
  })
  it('Guiden: vald kategori → bara den kategorins kanaler', async () => {
    mountPhone({ view: 'guide' })
    fireEvent.click(await screen.findByTestId('chip-Sport'))
    fireEvent.click(screen.getAllByTestId('guide-row')[1])
    expect(await screen.findByTestId('player-neighbours')).toHaveTextContent(/^A,B$/)
  })
})
