import { describe, expect, it } from 'vitest'
import { chapterAt, parseChapters } from '../chapters'

describe('parseChapters: the timestamps in a video description', () => {
  it('reads a plain list', () => {
    expect(parseChapters('Great video!\n\n0:00 Intro\n1:30 The build\n12:05 Results\n\nThanks for watching')).toEqual([
      { startSec: 0, title: 'Intro' },
      { startSec: 90, title: 'The build' },
      { startSec: 725, title: 'Results' },
    ])
  })

  it('accepts hours, leading zeros, brackets and the usual separators', () => {
    expect(parseChapters('00:00:00 - Start\n[00:10:00] Middle\n(1:02:03) – End\n').map((c) => [c.startSec, c.title])).toEqual([[0, 'Start'], [600, 'Middle'], [3723, 'End']])
    expect(parseChapters('0:00 | One\n0:30: Two\n1:00 — Three').map((c) => c.title)).toEqual(['One', 'Two', 'Three'])
  })

  it('accepts the stamp after the title too', () => {
    expect(parseChapters('Intro - 0:00\nMain part 2:00\nOutro (10:00)').map((c) => [c.startSec, c.title])).toEqual([[0, 'Intro'], [120, 'Main part'], [600, 'Outro']])
  })

  it('needs at least three stamps, starting at 0:00, in rising order — as YouTube does', () => {
    expect(parseChapters('0:00 Intro\n1:00 More')).toEqual([])
    expect(parseChapters('0:30 Intro\n1:00 More\n2:00 End')).toEqual([])
    expect(parseChapters('0:00 Intro\n5:00 Later\n2:00 Earlier')).toEqual([])
  })

  it('chapters shorter than 10 seconds are not chapters', () => {
    expect(parseChapters('0:00 Intro\n0:05 Blink\n2:00 End')).toEqual([])
  })

  it('a stray time in the prose does not start a list, and lines without a title are skipped', () => {
    expect(parseChapters('We meet at 10:30 every day.\nSee you!')).toEqual([])
    expect(parseChapters('0:00 Intro\n1:00\n2:00 Middle\n3:00 End').map((c) => c.title)).toEqual(['Intro', 'Middle', 'End'])
  })

  it('the first run of stamps that works is used; a second list further down is ignored', () => {
    const got = parseChapters('0:00 A\n1:00 B\n2:00 C\n\nBonus tracks:\n0:00 X\n0:40 Y\n1:20 Z')
    expect(got.map((c) => c.title)).toEqual(['A', 'B', 'C'])
  })

  it('stamps beyond the length of the video are dropped when the length is known', () => {
    expect(parseChapters('0:00 A\n1:00 B\n2:00 C\n9:00 D', 300).map((c) => c.title)).toEqual(['A', 'B', 'C'])
  })

  it('empty and odd input is no chapters', () => {
    expect(parseChapters('')).toEqual([])
    expect(parseChapters('no stamps here')).toEqual([])
  })
})

describe('chapterAt', () => {
  const chapters = parseChapters('0:00 A\n1:00 B\n2:00 C')
  it('is the chapter that has started', () => {
    expect(chapterAt(chapters, 0)).toBe(0)
    expect(chapterAt(chapters, 59.9)).toBe(0)
    expect(chapterAt(chapters, 60)).toBe(1)
    expect(chapterAt(chapters, 999)).toBe(2)
  })
  it('no chapters, no chapter', () => {
    expect(chapterAt([], 10)).toBe(-1)
  })
})
