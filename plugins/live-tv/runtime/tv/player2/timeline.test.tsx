import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { PlayerTimeline } from './timeline'
import { getTimeline, type TimelineInput } from './timeline-model'
import { P2 } from './tokens'

afterEach(cleanup)

// 2026-12-27 15:00:00 UTC som "nu"; programmet 14:00–16:00.
const NOW = Date.UTC(2026, 11, 27, 15, 0, 0) / 1000
const base: TimelineInput = { now: NOW, lag: 0, bufferStart: NOW - 1800, program: { start: NOW - 3600, end: NOW + 3600 }, scrubbing: false, liveToleranceS: 2 }
const draw = (i: Partial<TimelineInput>, props: Partial<Parameters<typeof PlayerTimeline>[0]> = {}) => {
  const input = { ...base, ...i }
  return render(<PlayerTimeline tl={getTimeline(input)} surface="tv" focused={false} pending={false} lag={input.lag} locale="en-GB" timeZone="UTC" {...props} />)
}

describe('PlayerTimeline', () => {
  it('live: sedd del röd, ingen gul del', () => {
    draw({})
    expect(screen.getByTestId('tl-seen').style.background).toBe(P2.live)
    expect(screen.getByTestId('tl-ahead').style.width).toBe('0%')
    expect(screen.getByTestId('tl-uncached').style.width).toBe('25%')
  })
  it('efter live: sedd del gul, blek del fram till live-strecket', () => {
    draw({ lag: 900 })
    expect(screen.getByTestId('tl-seen').style.background).toBe(P2.behind)
    expect(screen.getByTestId('tl-ahead').style.left).toBe('37.5%')
    expect(screen.getByTestId('tl-ahead').style.width).toBe('12.5%')
    expect(screen.getByTestId('tl-live-tick').style.left).toBe('50%')
  })
  it('programskala skriver start och slut', () => {
    draw({})
    expect(screen.getByTestId('tl-from')).toHaveTextContent('14:00')
    expect(screen.getByTestId('tl-to')).toHaveTextContent('16:00')
  })
  it('cacheskala skriver cachens start och Live', () => {
    draw({ program: null })
    expect(screen.getByTestId('tl-from')).toHaveTextContent('14:30')
    expect(screen.getByTestId('tl-to')).toHaveTextContent('Live')
  })
  it('fokus förstorar pricken och visar bubblan med eftersläpningen', () => {
    draw({ lag: 45, scrubbing: true }, { focused: true })
    expect(screen.getByTestId('tl-knob').style.width).toBe('32px')
    expect(screen.getByTestId('tl-track').style.height).toBe('14px')
    expect(screen.getByTestId('tl-bubble')).toHaveTextContent('14:59')
    expect(screen.getByTestId('tl-bubble')).toHaveTextContent('−0:45')
  })
  it('utan fokus: liten prick, ingen bubbla', () => {
    draw({ lag: 45 })
    expect(screen.getByTestId('tl-knob').style.width).toBe('22px')
    expect(screen.queryByTestId('tl-bubble')).toBeNull()
  })
  it('utan cache: ingen prick, live-strecket står kvar', () => {
    draw({ bufferStart: null })
    expect(screen.queryByTestId('tl-knob')).toBeNull()
    expect(screen.getByTestId('tl-live-tick')).toBeTruthy()
    expect(screen.getByTestId('tl-uncached').style.width).toBe('0%')
  })
  it('väntläge märks', () => {
    draw({ lag: 60 }, { pending: true })
    expect(screen.getByRole('slider')).toHaveAttribute('aria-busy', 'true')
  })
  it('klick på linjen ger procent', () => {
    const onSeekPct = vi.fn()
    draw({}, { surface: 'desktop', onSeekPct })
    const hit = screen.getByTestId('tl-hit')
    hit.getBoundingClientRect = () => ({ left: 100, width: 400, top: 0, height: 20, right: 500, bottom: 20, x: 100, y: 0, toJSON: () => ({}) })
    fireEvent.pointerDown(hit, { clientX: 200 })
    fireEvent.pointerUp(hit, { clientX: 200 })
    expect(onSeekPct).toHaveBeenCalledWith(25)
  })
})
