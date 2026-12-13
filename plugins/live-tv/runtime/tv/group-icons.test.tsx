import { describe, expect, it } from 'vitest'
import { groupIconKind } from './group-icons'

describe('groupIconKind', () => {
  it('gissar ur gruppnamnet på flera språk', () => {
    expect(groupIconKind('SE: Sport')).toBe('sport')
    expect(groupIconKind('UK | Premier Football')).toBe('sport')
    expect(groupIconKind('US NFL Sunday')).toBe('sport')
    expect(groupIconKind('Nyheter')).toBe('news')
    expect(groupIconKind('DE Nachrichten')).toBe('news')
    expect(groupIconKind('Barn')).toBe('kids')
    expect(groupIconKind('Kids Sport')).toBe('kids')
    expect(groupIconKind('Film')).toBe('movies')
    expect(groupIconKind('Musik')).toBe('music')
    expect(groupIconKind('Dokumentär')).toBe('docs')
  })
  it('ord inuti andra ord räknas inte för korta nyckelord', () => {
    expect(groupIconKind('Informativ')).toBeNull()
    expect(groupIconKind('Underhållning')).toBeNull()
    expect(groupIconKind(null)).toBeNull()
  })
})
