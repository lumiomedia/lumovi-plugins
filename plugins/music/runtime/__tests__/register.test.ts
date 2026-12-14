import { describe, expect, it, vi } from 'vitest'
import { isPluginPresent } from '../../../_shared/plugin-presence'
import MusicPlugin from '../index'
import { MUSIC_PAGE_ID } from '../ids'

function ctxSpy() {
  return {
    registerBrowsePage: vi.fn(),
    registerMainMenuItem: vi.fn(),
    registerBootstrap: vi.fn(),
  }
}

describe('music plugin', () => {
  it('registers page and menu item with the same id', () => {
    const ctx = ctxSpy()
    MusicPlugin.register(ctx as never)
    expect(MUSIC_PAGE_ID).toBe('music')
    expect(ctx.registerBrowsePage).toHaveBeenCalledWith(expect.objectContaining({ id: 'music', tvSceneBox: true }))
    expect(ctx.registerMainMenuItem).toHaveBeenCalledWith(expect.objectContaining({ id: 'music', target: { pageId: 'music' }, defaultEnabled: true }))
  })

  it('hides the film hero above the music page (phone showed it on top)', () => {
    const ctx = ctxSpy()
    MusicPlugin.register(ctx as never)
    expect(ctx.registerBrowsePage).toHaveBeenCalledWith(expect.objectContaining({ id: 'music', hideHero: true }))
  })

  it('announces presence on register', () => {
    MusicPlugin.register(ctxSpy() as never)
    expect(isPluginPresent('com.lumio.music')).toBe(true)
  })

  it('registers the app-wide mini player as a bootstrap', () => {
    const ctx = ctxSpy()
    MusicPlugin.register(ctx as never)
    expect(ctx.registerBootstrap).toHaveBeenCalledWith(expect.objectContaining({ id: 'music-mini' }))
  })

  it('registers its own menu as a frame and asks for it around the page', () => {
    const ctx = { ...ctxSpy(), registerLibraryFrame: vi.fn() }
    MusicPlugin.register(ctx as never)
    expect(ctx.registerLibraryFrame).toHaveBeenCalledWith(expect.objectContaining({ id: 'music' }))
    expect(ctx.registerBrowsePage).toHaveBeenCalledWith(expect.objectContaining({ id: 'music', frame: 'music' }))
  })

  it('an older host without frames still gets the page', () => {
    const ctx = ctxSpy()
    expect(() => MusicPlugin.register(ctx as never)).not.toThrow()
    expect(ctx.registerBrowsePage).toHaveBeenCalled()
  })
})
