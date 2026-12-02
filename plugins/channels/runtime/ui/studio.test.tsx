import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { createChannel, emptyDraft, type ChannelDef } from '../model/channel'
import type { PoolItem } from '../data/pool'

const state = vi.hoisted(() => ({
  calls: { library: 0, watchlist: 0 } as Record<string, number>,
  saved: [] as unknown[],
  deleted: [] as string[],
  watchlistExtra: [] as unknown[],
  libraryFails: false,
  searches: [] as string[],
}))

const item = (ref: string, over: Partial<PoolItem> = {}): PoolItem => ({
  ref, title: ref, runtimeMin: 60, runtimeKnown: true, year: 1985, kind: 'movie', source: 'library', genres: ['Drama'],
  play: { type: 'library', key: ref, mediaType: 'movie' }, ...over,
})

vi.mock('@/lib/plugin-sdk', () => ({
  waitForStartIdle: () => Promise.resolve(),
  Card: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  Switch: ({ checked }: { checked: boolean }) => <span data-checked={String(checked)} />,
  TOKENS: {},
  inputStyle: {},
  useLang: () => ({ lang: 'sv' }),
  resolvePluginText: (text: { sv: string }) => text.sv,
  getTvKeyboardPanel: () => null,
}))
vi.mock('../host', () => ({
  sourceDeps: {},
  searchTmdbTitles: (q: string) => {
    state.searches.push(q)
    return Promise.resolve([{ kind: 'movie', tmdbId: 355460, title: 'Adventure Time', year: 2007 }])
  },
}))
vi.mock('../data/sources', () => ({
  loadLibraryItems: () => {
    state.calls.library! += 1
    return state.libraryFails ? Promise.reject(new Error('nät')) : Promise.resolve([item('a'), item('b', { genres: ['Action'] })])
  },
  loadWatchlistItems: () => { state.calls.watchlist! += 1; return Promise.resolve([item('c', { source: 'watchlist', tmdbId: 9 }), ...state.watchlistExtra]) },
  loadVodItems: () => Promise.resolve([item('vod1', { source: 'vod' })]),
  loadTitleFallback: () => Promise.resolve(),
}))
vi.mock('../state/store', () => ({
  saveChannel: (def: unknown) => { state.saved.push(def) },
  deleteChannel: (id: string) => { state.deleted.push(id) },
}))

import { ChannelStudio } from './studio'
import { useText } from './use-text'

function Harness({ studio, channels, onDone }: { studio: string; channels: ChannelDef[]; onDone(id?: string): void }) {
  const t = useText()
  return <ChannelStudio studio={studio} channels={channels} isTv={false} isMobile={false} t={t} onDone={onDone} />
}

const flush = () => act(async () => { await new Promise((r) => setTimeout(r, 0)) })
const summary = (c: HTMLElement) => c.querySelector('[data-studio-summary]')!.textContent

beforeEach(() => {
  state.calls = { library: 0, watchlist: 0 }
  state.saved = []
  state.deleted = []
  state.watchlistExtra = []
  state.libraryFails = false
  state.searches = []
})
afterEach(cleanup)

describe('Kanalstudion', () => {
  it('hämtar bara valda källor, en gång, och förhandsvisningen följer reglerna lokalt', async () => {
    const { container } = render(<Harness studio="new" channels={[]} onDone={() => {}} />)
    expect(summary(container)).toBe('Hämtar titlar…')
    await flush()
    // Ny kanal: bibliotek och watchlist förvalda; IPTV-VOD av men räknad. Ingen molnkälla.
    expect(state.calls).toEqual({ library: 1, watchlist: 1 })
    expect(container.querySelector('[data-source="cloud"]')).toBeNull()
    expect(container.querySelector('[data-studio-refresh]')).toBeNull()
    expect(container.querySelector('[data-source="vod"]')!.textContent).toBe('IPTV-VOD1')
    expect(container.querySelector('[data-source="vod"]')!.getAttribute('aria-pressed')).toBe('false')
    fireEvent.click(container.querySelector('[data-source="watchlist"]')!)
    expect(summary(container)).toContain('≈ 2 titlar')
    fireEvent.click(screen.getByText('Drama'))
    expect(summary(container)).toContain('≈ 1 titlar')
    fireEvent.click(container.querySelector('[data-source="watchlist"]')!)
    await flush()
    fireEvent.click(container.querySelector('[data-source="watchlist"]')!)
    fireEvent.click(container.querySelector('[data-source="watchlist"]')!)
    await flush()
    // Av och på igen hämtar inte på nytt.
    expect(state.calls).toEqual({ library: 1, watchlist: 1 })
    expect(summary(container)).toContain('≈ 2 titlar')
    expect(container.querySelector('[data-studio-warning]')!.textContent).toContain('Färre än 5 titlar')
  })

  it('namnfel visas först efter sparförsöket; ny kanal sparas med förhandsvisningens frö', async () => {
    const onDone = vi.fn()
    const { container } = render(<Harness studio="new" channels={[]} onDone={onDone} />)
    await flush()
    expect(screen.queryByText('Ge kanalen ett namn')).toBeNull()
    fireEvent.click(screen.getByText('Skapa kanal'))
    expect(screen.getByText('Ge kanalen ett namn')).toBeTruthy()
    expect(state.saved).toHaveLength(0)
    fireEvent.change(container.querySelector('input[data-studio-name]')!, { target: { value: '  Natt ' } })
    fireEvent.click(screen.getByText('Skapa kanal'))
    expect(state.saved).toHaveLength(1)
    const saved = state.saved[0] as ChannelDef
    expect(saved).toMatchObject({ name: 'Natt', number: 1, sources: ['library', 'watchlist'] })
    expect(onDone).toHaveBeenCalledWith(saved.id)
  })

  it('redigering behåller id, nummer, färgton och frö; borttagning kräver två klick', async () => {
    const existing: ChannelDef = { ...createChannel({ ...emptyDraft(), name: 'Gammal' }, [], 1, () => 0.4), id: 'k7', number: 7 }
    const onDone = vi.fn()
    const { container } = render(<Harness studio="k7" channels={[existing]} onDone={onDone} />)
    await flush()
    expect((container.querySelector('input[data-studio-name]') as HTMLInputElement).value).toBe('Gammal')
    fireEvent.click(screen.getByText('Kvällar 18–02'))
    fireEvent.click(screen.getByText('Spara'))
    expect(state.saved[0]).toMatchObject({ id: 'k7', number: 7, hue: existing.hue, seed: existing.seed, airWindow: 'evenings' })
    expect(onDone).toHaveBeenLastCalledWith('k7')

    fireEvent.click(screen.getByText('Ta bort kanal'))
    expect(state.deleted).toEqual([])
    fireEvent.click(screen.getByText('Bekräfta borttagning'))
    expect(state.deleted).toEqual(['k7'])
    expect(onDone).toHaveBeenLastCalledWith()
  })

  it('bekräftelsen för borttagning går ut efter 3 s', async () => {
    vi.useFakeTimers()
    try {
      const existing: ChannelDef = { ...createChannel({ ...emptyDraft(), name: 'X' }, []), id: 'k1' }
      render(<Harness studio="k1" channels={[existing]} onDone={() => {}} />)
      fireEvent.click(screen.getByText('Ta bort kanal'))
      expect(screen.getByText('Bekräfta borttagning')).toBeTruthy()
      act(() => { vi.advanceTimersByTime(3000) })
      expect(screen.getByText('Ta bort kanal')).toBeTruthy()
    } finally {
      vi.useRealTimers()
    }
  })

  it('en kanal som bara hade molnkällan öppnas utan källor och kräver ett nytt källval för att sparas', async () => {
    const existing: ChannelDef = { ...createChannel({ ...emptyDraft(), name: 'D' }, []), id: 'kd', sources: [] }
    const { container } = render(<Harness studio="kd" channels={[existing]} onDone={() => {}} />)
    await flush()
    expect([...container.querySelectorAll('[data-source]')].filter((e) => e.getAttribute('aria-pressed') === 'true')).toHaveLength(0)
    fireEvent.click(screen.getByText('Spara'))
    expect(screen.getByText('Välj minst en källa')).toBeTruthy()
    expect(state.saved).toHaveLength(0)
    fireEvent.click(container.querySelector('[data-source="library"]')!)
    fireEvent.click(screen.getByText('Spara'))
    expect(state.saved[0]).toMatchObject({ id: 'kd', sources: ['library'] })
  })

  it('en källa som inte svarar visar "—" och ingen få-titlar-varning', async () => {
    state.libraryFails = true
    const { container } = render(<Harness studio="new" channels={[]} onDone={() => {}} />)
    await flush()
    expect(container.querySelector('[data-source="library"]')!.textContent).toBe('Bibliotek—')
    expect(container.querySelector('[data-studio-warning]')).toBeNull()
  })

  it('genrechip väljer över stavningar: sparad "Sci-Fi" visas vald som Science Fiction', async () => {
    const existing: ChannelDef = { ...createChannel({ ...emptyDraft(), name: 'S', genres: ['Sci-Fi'] }, []), id: 'ks' }
    render(<Harness studio="ks" channels={[existing]} onDone={() => {}} />)
    await flush()
    const chip = screen.getByText('Sci-fi').closest('button')!
    expect(chip.getAttribute('aria-pressed')).toBe('true')
    fireEvent.click(chip)
    fireEvent.click(screen.getByText('Spara'))
    expect((state.saved[0] as ChannelDef).genres).toEqual([])
  })

  it('titelfältet: lokala förslag direkt, TMDb efter debounce, chip + tonade regler, namn och ordning från titeln', async () => {
    const at = (n: number) => item(`at${n}`, {
      kind: 'episode', title: `Avsnitt ${n}`, seriesTitle: 'Adventure Time', seriesKey: 'wl:tv:15260', tmdbId: 15260, season: 1, episode: n,
      source: 'watchlist', genres: ['Animation'], play: { type: 'stream', imdbId: 'tt1305826', mediaType: 'series', season: 1, episode: n },
    })
    state.watchlistExtra = [at(1), at(2)]
    const { container } = render(<Harness studio="new" channels={[]} onDone={() => {}} />)
    await flush()
    const input = container.querySelector('input[data-studio-titles]')!
    fireEvent.change(input, { target: { value: 'adven' } })
    // Lokalt: direkt, utan anrop.
    expect([...container.querySelectorAll('[data-title-suggestion]')].map((e) => e.textContent)).toEqual(['Adventure TimeSerie · 1985 · I dina källor'])
    expect(state.searches).toEqual([])
    await act(async () => { await new Promise((r) => setTimeout(r, 400)) })
    expect(state.searches).toEqual(['adven'])
    expect(container.querySelectorAll('[data-title-suggestion]')).toHaveLength(2)
    fireEvent.click(container.querySelector('[data-title-suggestion]')!)
    expect(container.querySelector('[data-title-chip]')!.textContent).toContain('Adventure Time (1985)')
    expect(container.querySelector('[data-titles-hint]')).toBeTruthy()
    expect(container.querySelector('[data-studio-field="fieldGenre"]')!.hasAttribute('data-dimmed')).toBe(true)
    expect(container.querySelector('[data-studio-field="fieldOrder"]')!.hasAttribute('data-dimmed')).toBe(false)
    expect(summary(container)).toContain('≈ 2 titlar')
    expect(container.querySelector('input[data-studio-name]')!.getAttribute('placeholder')).toBe('Adventure Time')
    fireEvent.click(screen.getByText('Skapa kanal'))
    expect(state.saved[0]).toMatchObject({
      name: 'Adventure Time', order: 'episodes',
      titles: [{ kind: 'tv', tmdbId: 15260, title: 'Adventure Time', year: 1985 }],
    })
  })

  it('utan titlar sparas kanalen utan titelfält', async () => {
    const { container } = render(<Harness studio="new" channels={[]} onDone={() => {}} />)
    await flush()
    fireEvent.change(container.querySelector('input[data-studio-name]')!, { target: { value: 'Vanlig' } })
    fireEvent.click(screen.getByText('Skapa kanal'))
    expect(state.saved[0]).not.toHaveProperty('titles')
    expect(container.querySelector('[data-studio-field="fieldGenre"]')!.hasAttribute('data-dimmed')).toBe(false)
  })

  it('profilens utseende: Slate-grund, valda chips i accent med pillerform, ingen orange eller röd knapp', async () => {
    const existing: ChannelDef = { ...createChannel({ ...emptyDraft(), name: 'Gammal' }, [], 1, () => 0.4), id: 'k9', number: 9 }
    const { container } = render(<Harness studio="k9" channels={[existing]} onDone={() => {}} />)
    await flush()
    const root = container.querySelector<HTMLElement>('[data-channels-studio]')!
    expect(root.style.background).toMatch(/#161a23|rgb\(22, 26, 35\)/)
    const on = container.querySelector<HTMLElement>('[data-source="library"]')!
    expect(on.getAttribute('aria-pressed')).toBe('true')
    expect(on.style.borderRadius).toBe('999px')
    // happy-dom kastar rgb(var(--accent-500)) — valt läge syns på kanten (genomskinlig) och på att grunden inte är chipets.
    expect(on.style.borderColor).toBe('transparent')
    const off = container.querySelector<HTMLElement>('[data-source="vod"]')!
    expect(off.style.background).toContain('252, 252, 255')
    const html = container.innerHTML
    expect(html).not.toMatch(/255, ?90, ?106|ff5a6a|ff8b5a|255, ?139, ?90/i)
    const save = container.querySelector<HTMLElement>('[data-studio-save]')!
    expect(save.style.borderColor).toBe('transparent')
    expect(save.style.borderRadius).toBe('999px')
  })
})

