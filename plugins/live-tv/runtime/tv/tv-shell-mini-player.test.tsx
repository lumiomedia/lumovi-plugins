import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TV_SCENE_BOX_ATTR, TV_SCENE_NARROW_ATTR, TV_SCENE_PHONE_ATTR, __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, type LiveTvList } from '../live-tv-data'

/**
 * MINISPELAREN I LIVE TV (telefon). Stubben visar vad skalet skickar in:
 * kanal, om spelaren är i miniläge, och knappar för skalets tre vägar ut
 * (krympa, förstora, stänga).
 */
vi.mock('../live-tv-player', () => ({
  LiveTvPlayer: (props: { channel: { name: string }; mini?: boolean; onMinimize?: () => void; onExpand?: () => void; onClose: () => void }) => (
    <div data-testid="player" data-mini={props.mini ? '1' : '0'}>
      {props.channel.name}
      {props.onMinimize ? <button type="button" data-testid="stub-minimize" onClick={props.onMinimize}>min</button> : null}
      {props.onExpand ? <button type="button" data-testid="stub-expand" onClick={props.onExpand}>exp</button> : null}
      <button type="button" data-testid="stub-close" onClick={props.onClose}>close</button>
    </div>
  ),
}))

import { LiveTvTvShell } from './tv-shell'

const ch = (name: string, group: string) => ({ name, logo: null, group, url: `http://x/${name}`, tvgId: null })
const list: LiveTvList = { id: 'l1', name: 'Xtream', channels: [ch('A', 'Sport'), ch('B', 'News')], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }

let currentBox: HTMLElement | null = null
afterEach(() => {
  cleanup()
  currentBox?.remove()
  currentBox = null
})
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [])
  seedLiveTvIndex()
})

function mount(phone: boolean) {
  const onNavigate = vi.fn()
  const box = document.createElement('div')
  box.setAttribute(TV_SCENE_BOX_ATTR, '1')
  if (phone) {
    box.setAttribute(TV_SCENE_NARROW_ATTR, '1')
    box.setAttribute(TV_SCENE_PHONE_ATTR, '1')
  }
  document.body.appendChild(box)
  currentBox = box
  render(<LiveTvTvShell pageId="live-tv-browse" params={{}} onNavigate={onNavigate} onOpenDetails={() => {}} />, { container: box })
  return { onNavigate }
}

async function playCard(name: string) {
  const cards = await screen.findAllByText(name, { ignore: '[data-initials], [data-testid="player"]' })
  const card = cards.map((el) => el.closest('[data-f]')).find(Boolean) as HTMLElement
  fireEvent.click(card)
}

describe('minispelaren på telefon', () => {
  // Telefonens Bakåt (hårdvaruknappen → Escape) går till spelarens krom
  // medan spelaren är i helskärm; kromet anropar `onMinimize`.
  it('spelarens Bakåt (onMinimize) krymper; förstora tar tillbaka helskärmen', async () => {
    mount(true)
    await playCard('A')
    const minimize = await screen.findByTestId('stub-minimize')
    expect(screen.queryByTestId('mobile-tab-bar')).toBeNull()
    fireEvent.click(minimize)
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1'))
    // Flikraden kommer tillbaka: man bläddrar medan rutan spelar.
    expect(screen.getByTestId('mobile-tab-bar')).toBeInTheDocument()
    fireEvent.click(screen.getByTestId('stub-expand'))
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '0'))
    expect(screen.queryByTestId('mobile-tab-bar')).toBeNull()
  })

  it('stäng i miniläget tar bort spelaren', async () => {
    mount(true)
    await playCard('A')
    fireEvent.click(await screen.findByTestId('stub-minimize'))
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1'))
    fireEvent.click(screen.getByTestId('stub-close'))
    await waitFor(() => expect(screen.queryByTestId('player')).toBeNull())
  })

  it('en annan kanal medan minispelaren går öppnar den i helskärm', async () => {
    mount(true)
    await playCard('A')
    fireEvent.click(await screen.findByTestId('stub-minimize'))
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1'))
    await playCard('B')
    await waitFor(() => expect(screen.getByTestId('player')).toHaveTextContent('B'))
    expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '0')
  })

  it('Bakåt i miniläget backar vyn, spelaren spelar vidare', async () => {
    const { onNavigate } = mount(true)
    await playCard('A')
    fireEvent.click(await screen.findByTestId('stub-minimize'))
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1'))
    await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) })
    expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1')
    // Skalets rotvy: Bakåt lämnar till värden (eller gör inget) — aldrig stäng spelaren.
    void onNavigate
  })

  it('inte på TV/skrivbord: där finns ingen krympning', async () => {
    mount(false)
    await playCard('A')
    await screen.findByTestId('player')
    expect(screen.queryByTestId('stub-minimize')).toBeNull()
    expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '0')
  })
})

describe('hålet genom skalets innehåll', () => {
  it('en minirutas hål klipper <main>; multivyns hål gör det inte', async () => {
    const { registerSurfaceCutout, unregisterSurfaceCutout } = await import('./surface-cutouts')
    mount(true)
    const main = currentBox?.querySelector('main') as HTMLElement
    const multi = Symbol('multi')
    act(() => registerSurfaceCutout(multi, { left: 0, top: 0, width: 100, height: 60, radius: 0 }))
    expect(main.style.clipPath).toBe('')
    const miniKey = Symbol('mini')
    act(() => registerSurfaceCutout(miniKey, { left: 200, top: 600, width: 176, height: 99, radius: 12, clipContent: true }))
    await waitFor(() => expect(main.style.clipPath).toContain('M212 600'))
    act(() => { unregisterSurfaceCutout(miniKey); unregisterSurfaceCutout(multi) })
    await waitFor(() => expect(main.style.clipPath).toBe(''))
  })
})
