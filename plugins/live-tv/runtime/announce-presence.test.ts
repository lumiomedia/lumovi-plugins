import { describe, expect, it, vi } from 'vitest'
import { isPluginPresent } from '../../_shared/plugin-presence'
import { LiveTvPlugin } from './index'

describe('Live TV presence', () => {
  it('announces itself on register, so Music knows Back can go to Live TV', () => {
    const ctx = new Proxy({}, { get: (t: Record<string, unknown>, k: string) => (t[k] ??= vi.fn()) })
    LiveTvPlugin.register(ctx as never)
    expect(isPluginPresent('com.lumio.live-tv')).toBe(true)
  })
})
