import { describe, expect, it } from 'vitest'
import { activeLine, parseLrc, plainLines } from '../lrc'

describe('parseLrc', () => {
  it('reads minutes, seconds and hundredths', () => {
    expect(parseLrc('[00:33.80] Look at the stars\n[00:36.23] Look how they shine')).toEqual([
      { timeSec: 33.8, text: 'Look at the stars' },
      { timeSec: 36.23, text: 'Look how they shine' },
    ])
  })

  it('accepts thousandths, a colon before the fraction, and no fraction at all', () => {
    expect(parseLrc('[01:02.345]a\n[01:03:50]b\n[02:00]c').map((l) => l.timeSec)).toEqual([62.345, 63.5, 120])
  })

  it('a line with several stamps appears once per stamp, in time order', () => {
    expect(parseLrc('[00:10.00][00:30.00]Chorus\n[00:20.00]Verse')).toEqual([
      { timeSec: 10, text: 'Chorus' },
      { timeSec: 20, text: 'Verse' },
      { timeSec: 30, text: 'Chorus' },
    ])
  })

  it('keeps empty timed lines: they are the pauses', () => {
    expect(parseLrc('[00:10.00]a\n[00:15.00]\n[00:20.00]b').map((l) => l.text)).toEqual(['a', '', 'b'])
  })

  it('the offset tag shifts every line (milliseconds, positive = earlier)', () => {
    expect(parseLrc('[offset:500]\n[00:10.00]a')[0]!.timeSec).toBe(9.5)
    expect(parseLrc('[offset:-250]\n[00:10.00]a')[0]!.timeSec).toBe(10.25)
  })

  it('skips tags, word stamps and lines without a stamp', () => {
    expect(parseLrc('[ar:Someone]\n[ti:Song]\nloose text\n[00:05.00]<00:05.00>one <00:05.50>two')).toEqual([{ timeSec: 5, text: 'one two' }])
  })

  it('never goes below zero, and survives junk', () => {
    expect(parseLrc('[offset:5000]\n[00:01.00]a')[0]!.timeSec).toBe(0)
    expect(parseLrc('')).toEqual([])
    expect(parseLrc('[xx:yy]nope')).toEqual([])
  })
})

describe('plainLines', () => {
  it('splits unsynced text into trimmed lines and keeps blank lines as breaks', () => {
    expect(plainLines('one\r\n two \n\nthree\n')).toEqual(['one', 'two', '', 'three'])
  })
})

describe('activeLine', () => {
  const lines = parseLrc('[00:10.00]a\n[00:20.00]b\n[00:30.00]c')
  it('is the last line that has started', () => {
    expect(activeLine(lines, 0)).toBe(-1)
    expect(activeLine(lines, 10)).toBe(0)
    expect(activeLine(lines, 19.99)).toBe(0)
    expect(activeLine(lines, 25)).toBe(1)
    expect(activeLine(lines, 999)).toBe(2)
  })
  it('the listener can nudge it (seconds, positive = lyrics later)', () => {
    expect(activeLine(lines, 20.4, 0.5)).toBe(0)
    expect(activeLine(lines, 19.6, -0.5)).toBe(1)
  })
  it('no lines, no line', () => {
    expect(activeLine([], 5)).toBe(-1)
  })
})
