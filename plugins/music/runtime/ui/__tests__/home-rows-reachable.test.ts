import { describe, expect, it } from 'vitest'
import { preferReachable } from '../home-rows'
import type { Album } from '../../model'

const al = (over: Partial<Album>): Album => ({ id: 'x', sourceId: 's', title: 'T', artist: 'A', ...over })

describe('preferReachable (Jerry 2026-12-19: two servers, one not reachable — covers stayed empty and the album said "Can\'t reach the server")', () => {
  const library = [
    al({ id: 'h1', sourceId: 'home', title: 'Against the Grain', artist: 'Bad Religion', coverId: 'c-h1' }),
    al({ id: 'w1', sourceId: 'work', title: 'Against the Grain', artist: 'Bad Religion', coverId: 'c-w1' }),
    al({ id: 'w2', sourceId: 'work', title: 'Only At Work', artist: 'Solo', coverId: 'c-w2' }),
  ]
  const down = (id: string) => id === 'work'

  it('an album whose server is down is replaced by the same album on a server that answers', () => {
    const out = preferReachable([al({ id: 'w1', sourceId: 'work', title: 'against the grain', artist: 'bad religion', coverId: 'c-w1' })], library, down)
    expect(out).toEqual([library[0]])
  })

  it('keeps the album when no other server has it, and leaves albums on working servers alone', () => {
    const only = al({ id: 'w2', sourceId: 'work', title: 'Only At Work', artist: 'Solo', coverId: 'c-w2' })
    const fine = al({ id: 'h9', sourceId: 'home', title: 'Fine', artist: 'Ok', coverId: 'c-h9' })
    expect(preferReachable([only, fine], library, down)).toEqual([only, fine])
  })

  it('does not show the same album twice when both copies were in the row', () => {
    const out = preferReachable([library[1]!, library[0]!], library, down)
    expect(out).toEqual([library[0]])
  })

  it('changes nothing while every server answers', () => {
    const row = [library[1]!, library[0]!]
    expect(preferReachable(row, library, () => false)).toBe(row)
  })
})
