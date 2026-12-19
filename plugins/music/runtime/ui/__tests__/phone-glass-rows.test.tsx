import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { saveSource, _setClientFactoryForTest } from '../../sources/source-store'
import { AlbumView } from '../album-view'
import { SearchResults } from '../music-home'
import { TrackList } from '../track-list'
import { PHONE_ROW_GAP, PHONE_ROW_GLASS } from '../phone-row'
import { fakeClient, track } from './fake-client'

/*
  Jerry 2026-12-19 (telefonen, förhandsvisat i sökresultatet): varje låt är en
  egen glasplatta med lite mellanrum. Hela raden bär glaset; ikonknapparna i
  raden gör det inte (i första förhandsvisningen fick de varsin platta med luft,
  och texten knuffades). Samma rader i sök, Songs och på albumsidan.
*/
const SRC = { id: 'src-1', kind: 'subsonic' as const, label: 'NAS', url: 'http://nas.local:4533', user: 'u' }
const glass = (el: HTMLElement) => ({ background: el.style.background, border: el.style.border, radius: el.style.borderRadius })
const GLASS = { background: 'rgba(255, 255, 255, 0.07)', border: '1px solid rgba(255, 255, 255, 0.10)', radius: '14px' }
const bare = (row: HTMLElement) => [...row.querySelectorAll<HTMLElement>('[data-testid]')].every((b) => !b.style.border.includes('solid') && !b.style.background.includes('0.07'))

beforeEach(() => { __resetScopedStorage(); saveSource(SRC); _setClientFactoryForTest(() => fakeClient()) })
afterEach(() => { cleanup(); _setClientFactoryForTest(null) })

describe('song rows on the phone are glass plates', () => {
  it('names one plate and one gap for all of them', () => {
    expect(PHONE_ROW_GLASS).toEqual({ background: 'rgba(255,255,255,0.07)', border: '1px solid rgba(255,255,255,0.10)', borderRadius: 14 })
    expect(PHONE_ROW_GAP).toBe(8)
  })

  it('search results: the whole row is glass, 8 px apart, and the icon buttons carry none', () => {
    render(<SearchResults results={{ albums: [], tracks: [track('1'), track('2')] }} loading={false} phone coverSize={150} openAlbum={() => {}} />)
    const row = screen.getByTestId('music-search-track-1')
    expect(glass(row)).toEqual(GLASS)
    expect(row.parentElement!.style.gap).toBe('8px')
    expect(bare(row)).toBe(true)
  })

  it('Songs (the shared track list): the same plates', () => {
    render(<TrackList tracks={[track('1'), track('2')]} platform="phone" label="Songs" />)
    const row = screen.getByTestId('music-song-1')
    expect(glass(row)).toEqual(GLASS)
    expect(row.parentElement!.style.gap).toBe('8px')
    expect(bare(row)).toBe(true)
  })

  it('the album page: the same plates instead of ruled lines', async () => {
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={() => () => {}} />)
    await waitFor(() => expect(screen.getByTestId('music-track-0')).toBeTruthy())
    const row = screen.getByTestId('music-track-0')
    expect(glass(row)).toEqual(GLASS)
    expect(row.style.borderBottom).not.toContain('solid rgb(')
    expect(row.parentElement!.style.gap).toBe('8px')
  })

  it('the cover starts on the title\'s line and the length stands under the cover, in Songs, artist songs and search (Jerry 2026-12-19: "lägg låtlängden under omslaget … på alla ställen")', () => {
    render(<><TrackList tracks={[track('1')]} platform="phone" label="Songs" /><SearchResults results={{ albums: [], tracks: [track('2')] }} loading={false} phone coverSize={150} openAlbum={() => {}} /></>)
    for (const id of ['music-song-1', 'music-search-track-2']) {
      const row = screen.getByTestId(id)
      const col = row.children[0] as HTMLElement
      const length = screen.getByTestId(`${id}-length`)
      // Första kolumnen: omslaget överst, längden under. Kolumnen börjar vid radens överkant, inte i mitten.
      expect(col.style.flexDirection).toBe('column')
      expect(col.style.alignSelf).toBe('flex-start')
      expect(col.firstElementChild!.querySelector('img') ?? col.firstElementChild).toBeTruthy()
      expect(col.lastElementChild).toBe(length)
      expect(length.textContent).toContain('3:18')
      // Ingen längd kvar mellan texten och ikonerna: titeln har hela bredden.
      expect([...row.children].slice(1).some((c) => c.contains(length))).toBe(false)
    }
  })

  it('the title runs the full width above the icons, level with the cover; album and icons share the line below (Jerry 2026-12-19: "låt titeln gå hela vägen ut till höger, dvs ovanför ikonerna")', () => {
    render(<><TrackList tracks={[track('1')]} platform="phone" label="Songs" /><SearchResults results={{ albums: [], tracks: [track('2')] }} loading={false} phone coverSize={150} openAlbum={() => {}} /></>)
    for (const id of ['music-song-1', 'music-search-track-2']) {
      const row = screen.getByTestId(id)
      // Två kolumner: omslaget med längden, och textblocket. Ikonerna är inte längre en egen kolumn bredvid titeln.
      expect(row.children).toHaveLength(2)
      const block = row.children[1] as HTMLElement
      expect(block.style.alignSelf).toBe('flex-start')
      const [title, line2] = [...block.children] as HTMLElement[]
      expect(title!.textContent).toMatch(/^Song [12]$/)
      expect(title!.querySelector('[data-testid]')).toBeNull()
      expect(line2!.style.display).toBe('flex')
      expect(line2!.querySelector(`[data-testid="${id}-more"]`)).toBeTruthy()
    }
  })

  it('the album page\'s playlist rows (the ones with a cover) do the same', async () => {
    render(<AlbumView kind="playlist" id="p1" sourceId="src-1" platform="phone" pushLayer={() => () => {}} />)
    await waitFor(() => expect(screen.getByTestId('music-track-0')).toBeTruthy())
    const length = screen.getByTestId('music-track-0-length')
    const col = length.parentElement as HTMLElement
    expect(col.style.flexDirection).toBe('column')
    expect(col.style.alignSelf).toBe('flex-start')
    expect(col.querySelector('img, [data-testid="music-cover-placeholder"]')).toBeTruthy()
  })

  it('on desktop and TV the length keeps its own column', () => {
    render(<TrackList tracks={[track('2')]} platform="desktop" label="Songs" testPrefix="d" />)
    expect(screen.getByTestId('d-2-length').parentElement).toBe(screen.getByTestId('d-2'))
  })

  it('an artist\'s own page does not repeat the artist before every album; a guest artist is still named (Jerry 2026-12-19: "är ju på Bad Religions sidan")', () => {
    render(<TrackList tracks={[track('1', { artist: 'Lina Holm', album: 'Kvällsljus' }), track('2', { artist: 'Lina Holm & Guest', album: 'Duets' })]} platform="phone" label="Lina Holm" testPrefix="a" ownArtist="lina holm " />)
    expect(screen.getByTestId('a-1').children[1]!.children[1]!.textContent).toBe('Kvällsljus')
    expect(screen.getByTestId('a-2').children[1]!.children[1]!.textContent).toBe('Lina Holm & Guest — Duets')
  })

  it('desktop and TV rows are left as they were', () => {
    render(<TrackList tracks={[track('1')]} platform="desktop" label="Songs" />)
    expect(screen.getByTestId('music-song-1').style.background).toBe('rgba(255, 255, 255, 0.03)')
  })
})
