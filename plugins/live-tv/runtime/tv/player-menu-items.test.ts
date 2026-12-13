import { describe, expect, it } from 'vitest'
import { filterPlayerMenu, sanitizePlayerMenuHidden, togglePlayerMenuKey } from './player-menu-items'

const actions = [{ key: 'guide' }, { key: 'multi' }, { key: 'fav' }]

describe('spelarens meny', () => {
  it('dolda poster faller bort', () => {
    expect(filterPlayerMenu(actions, ['multi']).map((a) => a.key)).toEqual(['guide', 'fav'])
  })
  it('allt dolt: menyn blir aldrig tom', () => {
    expect(filterPlayerMenu(actions, ['guide', 'multi', 'fav'])).toHaveLength(3)
  })
  it('lagrat skräp rensas, dubbletter tas bort', () => {
    expect(sanitizePlayerMenuHidden(['fav', 'nope', 'fav', 3])).toEqual(['fav'])
    expect(sanitizePlayerMenuHidden('x')).toEqual([])
  })
  it('växla av och på', () => {
    expect(togglePlayerMenuKey([], 'fav')).toEqual(['fav'])
    expect(togglePlayerMenuKey(['fav'], 'fav')).toEqual([])
  })
})
