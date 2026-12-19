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

  it('the album page keeps its ruled lines and its own row, with no glass (Jerry 2026-12-19: "på album, behåll utan glass och med linje, söken är glass så den bryter av bra")', async () => {
    render(<AlbumView kind="album" id="a1" sourceId="src-1" platform="phone" pushLayer={() => () => {}} />)
    await waitFor(() => expect(screen.getByTestId('music-track-0')).toBeTruthy())
    const row = screen.getByTestId('music-track-0')
    expect(row.style.borderBottom).toContain('1px solid')
    expect(row.style.background).toBe('')
    expect(row.style.borderRadius).toBe('')
    expect(row.parentElement!.style.gap).toBe('2px')
    // Egen rad, inte standardraden: ikonerna och längden är radens egna kolumner.
    expect(screen.getByTestId('music-track-heart-0').parentElement).toBe(row)
  })

  /*
    STANDARDRADEN (Jerry 2026-12-19, förhandsvisad steg för steg på telefonen, "perfekt … ska vara
    standard på alla ställen där man ser enkla låtar så här"):
      omslag | Titel (en rad, klipps med …)   ♥ ＋ ⋯   (ikonerna tätt ihop)
             | Album  2:48                              (tätt under titeln, längden till höger om albumet)
  */
  const shape = (row: HTMLElement, id: string, moreId: string) => {
    expect(row.children).toHaveLength(2)
    const lead = row.children[0] as HTMLElement
    const block = row.children[1] as HTMLElement
    // Omslaget (eller numret) står i höjd med titeln, inte mitt i raden.
    expect(lead.style.alignSelf).toBe('flex-start')
    expect(block.style.alignSelf).toBe('flex-start')
    const [line1, line2] = [...block.children] as HTMLElement[]
    const title = line1!.children[0] as HTMLElement
    expect(title.style.whiteSpace).toBe('nowrap')
    expect(title.style.textOverflow).toBe('ellipsis')
    expect(title.style.overflow).toBe('hidden')
    expect(line1!.querySelector(`[data-testid="${moreId}"]`)).toBeTruthy()
    const length = screen.getByTestId(`${id}-length`)
    expect(length.parentElement).toBe(line2)
    expect(line2!.lastElementChild).toBe(length)
    expect(line2!.style.marginTop).toBe('1px')
    expect(length.textContent).toContain('3:18')
    return { line1: line1!, line2: line2!, title }
  }

  it('Songs, artist songs and search all draw the standard row', () => {
    render(<><TrackList tracks={[track('1')]} platform="phone" label="Songs" /><SearchResults results={{ albums: [], tracks: [track('2')] }} loading={false} phone coverSize={150} openAlbum={() => {}} /></>)
    const a = shape(screen.getByTestId('music-song-1'), 'music-song-1', 'music-song-1-more')
    expect(a.title.textContent).toBe('Song 1')
    expect(a.line2.children[0]!.textContent).toBe('Lina Holm — Kvällsljus')
    shape(screen.getByTestId('music-search-track-2'), 'music-search-track-2', 'music-search-track-2-more')
  })

  it('the icons stand tight together: 32 px each, no gap', () => {
    render(<TrackList tracks={[track('1')]} platform="phone" label="Songs" />)
    const heart = screen.getByTestId('music-song-1-heart')
    expect(heart.style.width).toBe('32px')
    expect(heart.style.height).toBe('32px')
    expect(heart.parentElement!.style.gap).toMatch(/^0(px)?$/)
  })

  it('on desktop and TV the length keeps its own column', () => {
    render(<TrackList tracks={[track('2')]} platform="desktop" label="Songs" testPrefix="d" />)
    expect(screen.getByTestId('d-2-length').parentElement).toBe(screen.getByTestId('d-2'))
  })

  it('an artist\'s own page does not repeat the artist before every album; a guest artist is still named (Jerry 2026-12-19: "är ju på Bad Religions sidan")', () => {
    render(<TrackList tracks={[track('1', { artist: 'Lina Holm', album: 'Kvällsljus' }), track('2', { artist: 'Lina Holm & Guest', album: 'Duets' })]} platform="phone" label="Lina Holm" testPrefix="a" ownArtist="lina holm " />)
    expect(screen.getByTestId('a-1').children[1]!.children[1]!.children[0]!.textContent).toBe('Kvällsljus')
    expect(screen.getByTestId('a-2').children[1]!.children[1]!.children[0]!.textContent).toBe('Lina Holm & Guest — Duets')
  })

  it('desktop and TV rows are left as they were', () => {
    render(<TrackList tracks={[track('1')]} platform="desktop" label="Songs" />)
    expect(screen.getByTestId('music-song-1').style.background).toBe('rgba(255, 255, 255, 0.03)')
  })
})
