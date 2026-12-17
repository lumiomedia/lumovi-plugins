import { beforeEach, describe, expect, it } from 'vitest'
import { __resetScopedStorage } from '@/lib/plugin-sdk'
import { addToLocalPlaylist, createLocalPlaylist, getLocalPlaylist, saveLocalPlaylist } from '../local-playlists'
import { track } from '../../ui/__tests__/fake-client'

beforeEach(() => { __resetScopedStorage() })

describe('making your own playlists (Jerry 2026-12-17: "kan ej skapa playlists")', () => {
  it('a new playlist starts with the songs it was made from and has no Spotify mark', () => {
    const id = createLocalPlaylist('Closer', [track('1'), track('2')])
    const p = getLocalPlaylist(id)!
    expect(p.title).toBe('Closer')
    expect(p.tracks.map((t) => t.id)).toEqual(['1', '2'])
    expect(p.origin).toBeUndefined()
  })

  it('adding songs puts them last and skips the ones already there', () => {
    const id = createLocalPlaylist('Mine', [track('1')])
    expect(addToLocalPlaylist(id, [track('1'), track('2'), track('3')])).toBe(2)
    expect(getLocalPlaylist(id)!.tracks.map((t) => t.id)).toEqual(['1', '2', '3'])
    expect(addToLocalPlaylist('missing', [track('4')])).toBe(0)
  })

  it('an imported Spotify playlist keeps its mark when songs are added', () => {
    const id = saveLocalPlaylist({ title: 'From Spotify', tracks: [track('1')], origin: 'spotify' })
    addToLocalPlaylist(id, [track('9')])
    expect(getLocalPlaylist(id)!.origin).toBe('spotify')
  })
})
