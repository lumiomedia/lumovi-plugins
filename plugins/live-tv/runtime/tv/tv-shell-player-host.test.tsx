import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { TV_SCENE_BOX_ATTR, TV_SCENE_NARROW_ATTR, TV_SCENE_PHONE_ATTR, __resetForTests, __setTvModeForTests, writePluginJson } from '@/lib/plugin-sdk'
import { seedLiveTvIndex } from '../../src/__test-stubs__/live-tv-index'
import { LIVE_TV_PLUGIN_ID, type LiveTvList } from '../live-tv-data'

/**
 * MINISPELAREN UTANFÖR LIVE TV (fas 2, Jerry 2026-12-09: "betyder att jag ej
 * kan lämna live tv fönstret, och browsa appen helt"). Spelaren ritas av en
 * värd som alltid är monterad (bootstrap), så att den överlever att skalet
 * avmonteras — samma instans, ingen omstart av strömmen.
 */
const sdk = vi.hoisted(() => ({ openPage: vi.fn() }))
// Stubben saknar en del exporter som riktiga koden läser valfritt
// (`getAccent` …); ett mockat modulobjekt kastar på saknade nycklar, en
// Proxy svarar `undefined` som den omockade stubben gör.
vi.mock('@/lib/plugin-sdk', async () => {
  const actual = await vi.importActual<Record<string, unknown>>('@/lib/plugin-sdk')
  const mocked: Record<string, unknown> = { ...actual, requestOpenBrowsePage: sdk.openPage }
  return new Proxy(mocked, { has: () => true, get: (target, key) => target[key as string] })
})

const mounts = vi.hoisted(() => ({ count: 0 }))
vi.mock('../live-tv-player', () => ({
  LiveTvPlayer: (props: { channel: { name: string }; mini?: boolean; onMinimize?: () => void; onExpand?: () => void; onClose: () => void }) => {
    useEffect(() => { mounts.count += 1 }, [])
    return (
      <div data-testid="player" data-mini={props.mini ? '1' : '0'}>
        {props.channel.name}
        {props.onMinimize ? <button type="button" data-testid="stub-minimize" onClick={props.onMinimize}>min</button> : null}
        {props.onExpand ? <button type="button" data-testid="stub-expand" onClick={props.onExpand}>exp</button> : null}
        <button type="button" data-testid="stub-close" onClick={props.onClose}>close</button>
      </div>
    )
  },
}))

import { LiveTvTvShell } from './tv-shell'
import { LiveTvPlayerHost, __resetPlayerHost, __setDetachSupportedForTests } from './player-host'
import { __resetSurfaceCutouts } from './surface-cutouts'

const ch = (name: string, group: string) => ({ name, logo: null, group, url: `http://x/${name}`, tvgId: null })
const list: LiveTvList = { id: 'l1', name: 'Xtream', channels: [ch('A', 'Sport'), ch('B', 'News')], createdAt: '', urlTvg: null, epgUrls: [], autoEpgDisabled: false, fetchedAt: null }

let box: HTMLElement | null = null
let appRoot: HTMLElement | null = null
afterEach(() => {
  cleanup()
  box?.remove()
  box = null
  appRoot?.remove()
  appRoot = null
  document.documentElement.classList.remove('mpv-playing')
  __resetSurfaceCutouts()
  __resetPlayerHost()
  __setDetachSupportedForTests(false)
})
beforeEach(() => {
  __resetForTests()
  __setTvModeForTests(false)
  writePluginJson(LIVE_TV_PLUGIN_ID, 'lists', [list])
  writePluginJson(LIVE_TV_PLUGIN_ID, 'pins', [])
  seedLiveTvIndex()
  sdk.openPage.mockReset()
  __setDetachSupportedForTests(true)
  mounts.count = 0
})

/** Appen: en sida som byts (Live TV eller något annat) och värden bredvid. */
function App({ page, phone }: { page: 'live' | 'home'; phone: boolean }) {
  return (
    <>
      <div data-page="">
        {page === 'live' ? <ShellBox phone={phone} /> : <div data-testid="home-page">Home</div>}
      </div>
      <LiveTvPlayerHost />
    </>
  )
}

function ShellBox({ phone }: { phone: boolean }) {
  return (
    <div {...{ [TV_SCENE_BOX_ATTR]: '1' }} {...(phone ? { [TV_SCENE_NARROW_ATTR]: '1', [TV_SCENE_PHONE_ATTR]: '1' } : {})}>
      <LiveTvTvShell pageId="live-tv-browse" params={{}} onNavigate={() => {}} onOpenDetails={() => {}} />
    </div>
  )
}

function mountApp(phone: boolean) {
  appRoot = document.createElement('div')
  appRoot.id = 'root'
  document.body.appendChild(appRoot)
  const view = render(<App page="live" phone={phone} />, { container: appRoot })
  return { goTo: (page: 'live' | 'home') => view.rerender(<App page={page} phone={phone} />) }
}

async function playCard(name: string) {
  const cards = await screen.findAllByText(name, { ignore: '[data-initials], [data-testid="player"]' })
  const card = cards.map((el) => el.closest('[data-f]')).find(Boolean) as HTMLElement
  fireEvent.click(card)
}

async function playAndMinimize(app: ReturnType<typeof mountApp>) {
  await playCard('A')
  fireEvent.click(await screen.findByTestId('stub-minimize'))
  await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1'))
  app.goTo('home')
  await screen.findByTestId('home-page')
}

describe('minispelaren lever kvar utanför Live TV', () => {
  it('att lämna Live TV med minirutan igång behåller samma spelare i miniläge', async () => {
    const app = mountApp(true)
    await playAndMinimize(app)
    expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1')
    expect(screen.getByTestId('player')).toHaveTextContent('A')
    expect(mounts.count).toBe(1)
  })

  it('✕ på minirutan utanför Live TV stänger spelaren', async () => {
    const app = mountApp(true)
    await playAndMinimize(app)
    fireEvent.click(screen.getByTestId('stub-close'))
    await waitFor(() => expect(screen.queryByTestId('player')).toBeNull())
  })

  it('förstora utanför Live TV öppnar Live TV, och spelaren går i helskärm där', async () => {
    const app = mountApp(true)
    await playAndMinimize(app)
    fireEvent.click(screen.getByTestId('stub-expand'))
    // MED vy: en begäran utan params studsar vidare till Hem när det är
    // startvyn (vod-home.ts), och kanalen blev en ruta igen — "när jag klickar
    // på den går den ej tillbaka" (Jerry 2026-12-09).
    expect(sdk.openPage).toHaveBeenCalledWith({ pageId: 'live-tv-browse', params: { view: 'hub' } })
    app.goTo('live')
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '0'))
    expect(screen.queryByTestId('mobile-tab-bar')).toBeNull()
    expect(mounts.count).toBe(1)
  })

  it('tillbaka till Live TV utan att förstora: rutan spelar vidare i miniläge', async () => {
    const app = mountApp(true)
    await playAndMinimize(app)
    app.goTo('live')
    await screen.findByTestId('mobile-tab-bar')
    expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1')
    // Skalet äger spelaren igen: Bakåt-vägarna är skalets.
    fireEvent.click(screen.getByTestId('stub-expand'))
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '0'))
    expect(sdk.openPage).not.toHaveBeenCalled()
    expect(mounts.count).toBe(1)
  })

  it('appens egen spelare (html.mpv-playing) stänger minirutan utanför Live TV', async () => {
    const app = mountApp(true)
    await playAndMinimize(app)
    act(() => { document.documentElement.classList.add('mpv-playing') })
    await waitFor(() => expect(screen.queryByTestId('player')).toBeNull())
  })

  it('utan stöd i appen (videon ovanpå webbvyn) stänger spelaren när man lämnar Live TV', async () => {
    __setDetachSupportedForTests(false)
    const app = mountApp(true)
    await playCard('A')
    fireEvent.click(await screen.findByTestId('stub-minimize'))
    await waitFor(() => expect(screen.getByTestId('player')).toHaveAttribute('data-mini', '1'))
    app.goTo('home')
    await screen.findByTestId('home-page')
    expect(screen.queryByTestId('player')).toBeNull()
  })

  it('skrivbordet: att lämna Live TV stänger spelaren som förut', async () => {
    const app = mountApp(false)
    await playCard('A')
    await screen.findByTestId('player')
    app.goTo('home')
    await screen.findByTestId('home-page')
    expect(screen.queryByTestId('player')).toBeNull()
  })
})
