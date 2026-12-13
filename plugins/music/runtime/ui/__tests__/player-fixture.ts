import { vi } from 'vitest'
import { _setAudioFactoryForTest } from '../../player/engine'

export class FakeAudio extends EventTarget {
  src = ''
  currentTime = 0
  duration = 200
  paused = true
  preload = ''
  play = vi.fn(async () => { this.paused = false; this.dispatchEvent(new Event('playing')) })
  pause = vi.fn(() => { this.paused = true; this.dispatchEvent(new Event('pause')) })
  removeAttribute = vi.fn((name: string) => { if (name === 'src') this.src = '' })
  load = vi.fn()
}

export function useFakeAudio(): FakeAudio {
  const audio = new FakeAudio()
  _setAudioFactoryForTest(() => audio as unknown as HTMLAudioElement)
  return audio
}
