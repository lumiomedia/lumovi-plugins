import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage, __setTvModeForTests } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { getPlayerSnapshot, _resetPlayerForTest } from '../../player/engine'
import { album, fakeClient, playlist, track } from '../../ui/__tests__/fake-client'
import { useFakeAudio } from '../../ui/__tests__/player-fixture'
import { MusicAppHomeRow, TV_ROW_COLUMNS, tvRowCardWidth } from '../app-home-row'
import { isFavoriteAlbum } from '../../library/favorites'
import { _resetRowDataForTest, encodeRowOption, parseRowOption, pickRowAlbums, rowChoices, loadRowChoices } from '../row-data'
import { registerMusicHomeRow } from '../register'

const LIB = [
  album('j1', { title: 'Blue', artist: 'Miles', genre: 'Jazz', year: 1959 }),
  album('j2', { title: 'Green', artist: 'Miles', genre: 'Jazz', year: 1961 }),
  album('r1', { title: 'Loud', artist: 'Riot', genre: 'Rock', year: 1994 }),
  album('r2', { title: 'Louder', artist: 'Riot', genre: 'Rock', year: 1996 }),
]

beforeEach(() => { __resetScopedStorage(); _resetRowDataForTest(); useFakeAudio() })
afterEach(() => { cleanup(); _setClientFactoryForTest(null); _resetPlayerForTest() })

const withSource = (over = {}) => {
  saveSource({ id: 'src-1', kind: 'subsonic', label: 'NAS', url: 'http://nas.local:4533', user: 'u' })
  _setClientFactoryForTest(() => fakeClient({ albums: vi.fn(async (o: number) => (o === 0 ? LIB : [])), playlists: vi.fn(async () => [playlist('p1', { title: 'Morning' })]), ...over }))
}

describe('music row on the app home: the choice', () => {
  it('reads and writes the row choice; anything unknown is the standard row', () => {
    expect(parseRowOption(null)).toEqual({ kind: 'random' })
    expect(parseRowOption('nonsense')).toEqual({ kind: 'random' })
    expect(parseRowOption(encodeRowOption({ kind: 'genre', name: 'Jazz' }))).toEqual({ kind: 'genre', name: 'Jazz' })
    expect(parseRowOption(encodeRowOption({ kind: 'decade', decade: 1990 }))).toEqual({ kind: 'decade', decade: 1990 })
    expect(parseRowOption(encodeRowOption({ kind: 'artist', name: 'AC/DC: Live' }))).toEqual({ kind: 'artist', name: 'AC/DC: Live' })
    expect(parseRowOption(encodeRowOption({ kind: 'playlist', sourceId: 's:1', id: 'p:9' }))).toEqual({ kind: 'playlist', sourceId: 's:1', id: 'p:9' })
    expect(parseRowOption('recent')).toEqual({ kind: 'recent' })
  })

  it('picks by genre, decade and artist; random is the same all day', () => {
    expect(pickRowAlbums({ kind: 'genre', name: 'jazz' }, LIB, 20, 1).map((a) => a.id).sort()).toEqual(['j1', 'j2'])
    expect(pickRowAlbums({ kind: 'decade', decade: 1990 }, LIB, 20, 1).map((a) => a.id).sort()).toEqual(['r1', 'r2'])
    expect(pickRowAlbums({ kind: 'artist', name: 'RIOT' }, LIB, 20, 1).map((a) => a.id)).toEqual(['r1', 'r2'])
    const day = Date.UTC(2026, 11, 16, 12)
    expect(pickRowAlbums({ kind: 'random' }, LIB, 3, day)).toEqual(pickRowAlbums({ kind: 'random' }, LIB, 3, day + 3600_000))
    expect(pickRowAlbums({ kind: 'random' }, LIB, 3, day)).toHaveLength(3)
  })

  it('offers random, recent, each genre, decade, artist and playlist once the library is known', async () => {
    withSource()
    expect(rowChoices('en').map((c) => c.value)).toEqual(['', 'recent'])
    await loadRowChoices()
    const labels = rowChoices('en').map((c) => c.label)
    expect(labels).toContain('Genre: Jazz')
    expect(labels).toContain('1990s')
    expect(labels).toContain('Artist: Miles')
    expect(labels).toContain('Playlist: Morning')
  })
})

describe('music row on the app home: the row', () => {
  const props = (over = {}) => ({ onNavigate: vi.fn(), layout: 'slider' as const, count: 20, ...over })

  it('draws nothing without a music source', () => {
    const { container } = render(<MusicAppHomeRow {...props()} />)
    expect(container.textContent).toBe('')
  })

  it('shows the chosen albums with the app card classes; a click opens the album in Music', async () => {
    withSource()
    const p = props({ option: encodeRowOption({ kind: 'genre', name: 'Jazz' }) })
    render(<MusicAppHomeRow {...p} />)
    const card = await screen.findByTestId('music-app-row-album-j1')
    expect(screen.queryByTestId('music-app-row-album-r1')).toBeNull()
    expect(screen.getByTestId('music-app-row').textContent).toContain('Jazz')
    // Appens blänk och VHS-fodral kommer ur de här klasserna.
    expect(card.classList.contains('group')).toBe(true)
    expect(card.querySelector('.vhs-box > .poster-card-radius')).toBeTruthy()
    expect(card.hasAttribute('data-f')).toBe(true)
    fireEvent.click(card)
    expect(p.onNavigate).toHaveBeenCalledWith({ pageId: 'music', params: { album: 'j1', source: 'src-1' } })
  })

  it('the play button beside the title starts the first song and stays on the page', async () => {
    withSource()
    const p = props({ option: encodeRowOption({ kind: 'artist', name: 'Riot' }) })
    render(<MusicAppHomeRow {...p} />)
    fireEvent.click(await screen.findByTestId('music-app-row-play-r1'))
    await waitFor(() => expect(getPlayerSnapshot().queue.current?.id).toBe('1'))
    expect(p.onNavigate).not.toHaveBeenCalled()
  })

  it("follows the row's own choices in the host's home settings: VHS per row, and Expand cards", async () => {
    withSource()
    const jazz = encodeRowOption({ kind: 'genre', name: 'Jazz' })
    const a = render(<MusicAppHomeRow {...props({ option: jazz, vhs: 'shelf' })} />)
    let card = await screen.findByTestId('music-app-row-album-j1')
    // Appens CSS läser radens val från data-row-vhs på fodralet; blänket är grunden.
    expect(card.querySelector('.vhs-box')!.getAttribute('data-row-vhs')).toBe('shelf')
    expect(card.getAttribute('data-fx')).toBe('glare')
    a.unmount()
    const b = render(<MusicAppHomeRow {...props({ option: jazz })} />)
    card = await screen.findByTestId('music-app-row-album-j1')
    // 'auto' (följ temat): inget attribut, så appens globala inställning gäller.
    expect(card.querySelector('.vhs-box')!.hasAttribute('data-row-vhs')).toBe(false)
    b.unmount()
    // Fäll ut kort kräver en uppmätt kortbredd (testmiljön mäter 0): mallen får en bredd här.
    const rect = vi.spyOn(HTMLElement.prototype, 'getBoundingClientRect').mockReturnValue({ width: 160, height: 0, top: 0, left: 0, right: 160, bottom: 0, x: 0, y: 0, toJSON: () => ({}) } as DOMRect)
    render(<MusicAppHomeRow {...props({ option: jazz, expandCards: true, vhs: 'focus' })} />)
    card = await screen.findByTestId('music-app-row-album-j1')
    await waitFor(() => expect(card.getAttribute('data-fx')).toBe('expand'))
    expect(card.querySelector('[data-music-expand]')!.textContent).toContain('Miles')
    // Ett utfällt kort vrids aldrig, som appens egna.
    expect(card.querySelector('.vhs-box')!.getAttribute('data-row-vhs')).toBe('off')
    rect.mockRestore()
  })

  it('a playlist row shows the albums its songs come from', async () => {
    withSource({ playlist: vi.fn(async (id: string) => ({ playlist: playlist(id, { title: 'Morning' }), tracks: [track('1', { albumId: 'j2', album: 'Green', artist: 'Miles' }), track('2', { albumId: 'r1', album: 'Loud', artist: 'Riot' })] })) })
    render(<MusicAppHomeRow {...props({ option: encodeRowOption({ kind: 'playlist', sourceId: 'src-1', id: 'p1' }) })} />)
    expect(await screen.findByTestId('music-app-row-album-j2')).toBeTruthy()
    expect(screen.getByTestId('music-app-row-album-r1')).toBeTruthy()
    expect(screen.getByTestId('music-app-row').textContent).toContain('Morning')
  })
})

describe('music row on the app home: TV', () => {
  beforeEach(() => { __setTvModeForTests(true) })
  afterEach(() => { __setTvModeForTests(false) })
  // SDK-stubbens glasmeny ritar raderna som knappar med radens text.
  const pick = async (label: string) => { const menu = await screen.findByTestId('tv-glass-menu'); fireEvent.click(Array.from(menu.querySelectorAll('button')).find((b) => b.textContent === label)!) }

  it('has no play button under the cards; holding a card opens a menu with play, view album, queue and favourite', async () => {
    withSource({ album: vi.fn(async () => ({ album: LIB[2], tracks: [track('t1', { albumId: 'r1' }), track('t2', { albumId: 'r1' })] })) })
    const onNavigate = vi.fn()
    render(<MusicAppHomeRow onNavigate={onNavigate} option={encodeRowOption({ kind: 'genre', name: 'Rock' })} />)
    const card = await screen.findByTestId('music-app-row-album-r1')
    expect(screen.queryByTestId('music-app-row-play-r1')).toBeNull()
    expect(card.hasAttribute('data-hold')).toBe(true)
    fireEvent.contextMenu(card)
    const menu = await screen.findByTestId('tv-glass-menu')
    expect(menu.firstElementChild?.textContent).toBe('Loud')
    expect(Array.from(menu.querySelectorAll('button')).map((b) => b.textContent)).toEqual(['Play', 'View album', 'Add to queue', 'Favourite'])

    await pick('View album')
    expect(onNavigate).toHaveBeenCalledWith({ pageId: expect.any(String), params: { album: 'r1', source: 'src-1' } })

    fireEvent.contextMenu(card)
    await pick('Add to queue')
    await waitFor(() => { const q = getPlayerSnapshot().queue; expect(q.upNext.length + (q.current ? 1 : 0)).toBe(2) })
    expect(onNavigate).toHaveBeenCalledTimes(1)

    fireEvent.contextMenu(card)
    await pick('Favourite')
    await waitFor(() => expect(isFavoriteAlbum(LIB[2])).toBe(true))
  })

  it('lays out its own width on TV: six whole albums and a piece of the seventh', () => {
    // Raden syns ut till skärmkanten, cirka 1,28 radbredder (uppmätt i Jerrys skärmbild 2026-12-16).
    const visible = TV_ROW_COLUMNS * 1.28
    expect(visible).toBeGreaterThan(6.5)
    expect(visible).toBeLessThan(7)
    expect(tvRowCardWidth()).toBe('calc((100% - 3.1875rem) / 5.25)')
  })
})

describe('music row on the app home: registration', () => {
  it('registers one row and one source with a choice; an older host without the slots is left alone', () => {
    const rows: Array<{ id: string; showOnHome?: boolean }> = []
    const sources: Array<{ id: string; rowId: string; option?: { choices(): unknown[] } }> = []
    registerMusicHomeRow({ registerHomeRow: (r: never) => rows.push(r), registerHomeSource: (s: never) => sources.push(s) } as never)
    expect(rows).toHaveLength(1)
    expect(rows[0]!.showOnHome).toBe(false)
    expect(sources[0]!.rowId).toBe(rows[0]!.id)
    expect(sources[0]!.option!.choices().length).toBeGreaterThanOrEqual(2)
    expect(() => registerMusicHomeRow({} as never)).not.toThrow()
  })
})
