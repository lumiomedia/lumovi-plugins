import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { useZap } from './use-zap'

const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const list = [ch('A'), ch('B'), ch('C'), ch('D'), ch('E')]

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function setup(start = 0, blocked = false) {
  const onSwitch = vi.fn()
  const hook = renderHook((p: { channel: typeof list[number]; blocked: boolean }) => useZap({ channel: p.channel, list, blocked: p.blocked, onSwitch }), { initialProps: { channel: list[start], blocked } })
  return { onSwitch, hook }
}

describe('useZap', () => {
  it('ett tryck byter kanal efter 0,8 s, inte före', () => {
    const { onSwitch, hook } = setup()
    act(() => hook.result.current.step(1))
    expect(hook.result.current.open).toBe(true)
    act(() => { vi.advanceTimersByTime(799) })
    expect(onSwitch).not.toHaveBeenCalled()
    act(() => { vi.advanceTimersByTime(1) })
    expect(onSwitch).toHaveBeenCalledTimes(1)
    expect(onSwitch).toHaveBeenCalledWith(list[1])
  })
  it('flera tryck: bara den sista kandidaten byts till', () => {
    const { onSwitch, hook } = setup()
    for (let i = 0; i < 3; i += 1) { act(() => hook.result.current.step(1)); act(() => { vi.advanceTimersByTime(300) }) }
    act(() => { vi.advanceTimersByTime(800) })
    expect(onSwitch).toHaveBeenCalledTimes(1)
    expect(onSwitch).toHaveBeenCalledWith(list[3])
  })
  it('kortet stängs 3,5 s efter sista trycket', () => {
    const { hook } = setup()
    act(() => hook.result.current.step(1))
    act(() => { vi.advanceTimersByTime(3499) })
    expect(hook.result.current.open).toBe(true)
    act(() => { vi.advanceTimersByTime(1) })
    expect(hook.result.current.open).toBe(false)
  })
  it('commit byter direkt, cancel byter inte', () => {
    const a = setup()
    act(() => a.hook.result.current.step(1))
    act(() => a.hook.result.current.commit())
    expect(a.onSwitch).toHaveBeenCalledWith(list[1])
    expect(a.hook.result.current.open).toBe(false)
    act(() => { vi.advanceTimersByTime(2000) })
    expect(a.onSwitch).toHaveBeenCalledTimes(1)
    const b = setup()
    act(() => b.hook.result.current.step(1))
    act(() => b.hook.result.current.cancel())
    act(() => { vi.advanceTimersByTime(2000) })
    expect(b.onSwitch).not.toHaveBeenCalled()
    expect(b.hook.result.current.open).toBe(false)
  })
  it('går runt listans ändar', () => {
    const { hook } = setup(4)
    act(() => hook.result.current.step(1))
    expect(hook.result.current.candidate).toBe(list[0])
    act(() => hook.result.current.step(-1))
    act(() => hook.result.current.step(-1))
    expect(hook.result.current.candidate).toBe(list[3])
  })
  it('PIN-rutan öppen: kortet stängs och inget byts', () => {
    const { onSwitch, hook } = setup()
    act(() => hook.result.current.step(1))
    hook.rerender({ channel: list[0], blocked: true })
    act(() => { vi.advanceTimersByTime(2000) })
    expect(onSwitch).not.toHaveBeenCalled()
    expect(hook.result.current.open).toBe(false)
  })
  it('tillbaka på samma kanal byter inte', () => {
    const { onSwitch, hook } = setup()
    act(() => hook.result.current.step(1))
    act(() => hook.result.current.step(-1))
    act(() => { vi.advanceTimersByTime(800) })
    expect(onSwitch).not.toHaveBeenCalled()
  })
  it('kanalen utanför listan: första trycket går till listans början', () => {
    const onSwitch = vi.fn()
    const hook = renderHook(() => useZap({ channel: ch('Utanför'), list, blocked: false, onSwitch }))
    act(() => hook.result.current.step(1))
    expect(hook.result.current.candidate).toBe(list[0])
  })
})
