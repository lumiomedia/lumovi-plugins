import { describe, expect, it } from 'vitest'
import { WINDOW_MS, cellBox, programmeAt, scrollFirst, stepProgramme, ticks, windowStart } from './guide-grid'

const M = 60_000
const noon = Date.UTC(2026, 11, 28, 12, 5)
const at = (min: number) => noon + min * M
const list = [{ start: at(-60), stop: at(-20) }, { start: at(-20), stop: at(40) }, { start: at(40), stop: at(50) }, { start: at(50), stop: at(110) }]

describe('guidens rutnät', () => {
  it('fönstret börjar strax före nu, på jämn halvtimme, och flyttar med långt fram', () => {
    expect(windowStart(noon, noon)).toBe(Date.UTC(2026, 11, 28, 11, 30))
    expect(windowStart(noon, at(80))).toBe(Date.UTC(2026, 11, 28, 11, 30))
    // Mer än 90 min fram: en halvtimme före det man står på.
    expect(windowStart(noon, at(115))).toBe(Date.UTC(2026, 11, 28, 13, 30))
  })
  it('rutan klipps till fönstret och smala rutor tappar text', () => {
    const from = windowStart(noon, noon)
    expect(cellBox({ start: at(-600), stop: at(-300) }, from, 8)).toBeNull()
    const cut = cellBox(list[0], from, 8)!
    expect(cut.x).toBe(0)
    expect(cut.width).toBe(15 * 8 - 8)
    expect(cellBox(list[2], from, 8)).toMatchObject({ showTitle: true, showTime: false })
    expect(cellBox({ start: at(40), stop: at(44) }, from, 8)).toMatchObject({ showTitle: false })
    expect(cellBox({ start: at(100), stop: at(900) }, from, 8)!.width).toBe(((from + WINDOW_MS - at(100)) / M) * 8 - 8)
  })
  it('upp och ner behåller tiden: programmet som sänds vid fokustiden', () => {
    expect(programmeAt(list, noon)).toBe(1)
    expect(programmeAt(list, at(45))).toBe(2)
    expect(programmeAt([], noon)).toBe(-1)
    expect(programmeAt(list, at(-600))).toBe(0)
    expect(programmeAt(list, at(600))).toBe(3)
  })
  it('vänster/höger går till föregående/nästa program; det som sänds nu får tiden nu', () => {
    expect(stepProgramme(list, noon, 1, noon)).toBe(at(40))
    expect(stepProgramme(list, at(40), -1, noon)).toBe(noon)
    expect(stepProgramme(list, noon, -1, noon)).toBe(at(-60))
    expect(stepProgramme(list, at(50), 1, noon)).toBe(at(50))
  })
  it('tidsmarkeringarna närmast nu döljs', () => {
    const from = windowStart(noon, noon)
    const marks = ticks(from, noon).map((t) => (t - from) / M)
    expect(marks).toEqual([0, 60, 90, 120, 150])
  })
  it('rullningen håller fokus bland raderna som syns', () => {
    expect(scrollFirst(-1, 7, 100, 5)).toBe(7)
    expect(scrollFirst(7, 8, 100, 5)).toBe(7)
    expect(scrollFirst(7, 12, 100, 5)).toBe(8)
    expect(scrollFirst(7, 6, 100, 5)).toBe(6)
    expect(scrollFirst(-1, 99, 100, 5)).toBe(95)
    expect(scrollFirst(3, -1, 100, 5)).toBe(3)
    expect(scrollFirst(-1, 0, 2, 5)).toBe(0)
  })
})
