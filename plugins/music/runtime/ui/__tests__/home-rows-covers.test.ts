import { describe, expect, it } from 'vitest'
import { withLibraryCovers } from '../home-rows'
import type { Album } from '../../model'

const al = (over: Partial<Album>): Album => ({ id: 'x', sourceId: 's', title: 'T', artist: 'A', ...over })

describe('withLibraryCovers (Jerry 2026-12-19: "en del skivor får inget omslag, fast de syns på andra ställen")', () => {
  it('fills a missing cover from the same album in the library, by id first, then by title and artist', () => {
    const library = [
      al({ id: 'x1', sourceId: 'nas', title: 'Against the Grain', artist: 'Bad Religion', coverId: 'c-x1' }),
      al({ id: 'm7', sourceId: 'nas', title: 'Murder Ballads', artist: 'Nick Cave', coverId: 'c-m7' }),
    ]
    const out = withLibraryCovers([
      al({ id: 'x1', sourceId: 'nas', title: 'Against the Grain', artist: 'Bad Religion' }),
      al({ id: 'zz', sourceId: 'local', title: 'murder ballads', artist: 'nick cave' }),
      al({ id: 'k', sourceId: 'nas', title: 'Kept', artist: 'Own', coverId: 'mine' }),
      al({ id: 'n', sourceId: 'nas', title: 'Nowhere', artist: 'None' }),
    ], library)
    expect(out.map((a) => a.coverId)).toEqual(['c-x1', 'c-m7', 'mine', undefined])
    // Träff i en annan källa: bibliotekets album tar platsen (omslaget hör till den källan).
    expect(out[1]).toEqual(expect.objectContaining({ id: 'm7', sourceId: 'nas' }))
    expect(out[0]).toEqual(expect.objectContaining({ id: 'x1', sourceId: 'nas' }))
  })
})
