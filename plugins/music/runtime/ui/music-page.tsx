import { useEffect, useRef, useState } from 'react'
import { useTvMode, type BrowsePageProps } from '@/lib/plugin-sdk'
import { TV, TvFocusStyle } from '../../../_shared/tv-kit/tv-ui'
import { usePhoneSurface } from '../../../_shared/tv-kit/hooks/usePhoneSurface'
import type { Album, Playlist } from '../model'
import { AlbumView } from './album-view'
import type { Platform } from './cover'
import { useLayers } from './layers'
import { MusicHome } from './music-home'
import { MusicStyles } from './music-styles'

type Sub =
  | { view: 'album' | 'playlist'; id: string; sourceId: string }
  | { view: 'sources' }

export function MusicPage(_props: BrowsePageProps) {
  const rootRef = useRef<HTMLDivElement | null>(null)
  const isTv = useTvMode()
  const phone = usePhoneSurface(rootRef) && !isTv
  const platform: Platform = isTv ? 'tv' : phone ? 'phone' : 'desktop'
  const { pushLayer } = useLayers(rootRef)
  // Undersidor som en stack: varje öppnad sida är ett lager, så Bakåt går ett steg.
  const [stack, setStack] = useState<Sub[]>([])
  const top = stack[stack.length - 1]

  const open = (sub: Sub) => {
    setStack((s) => [...s, sub])
    const off = pushLayer(() => { off(); setStack((s) => s.slice(0, -1)) })
  }
  const openAlbum = (a: Album) => open({ view: 'album', id: a.id, sourceId: a.sourceId })
  const openPlaylist = (p: Playlist) => open({ view: 'playlist', id: p.id, sourceId: p.sourceId })
  const openSources = () => open({ view: 'sources' })

  // Nytt lager: fokus till dess data-init (TV), annars överst.
  useEffect(() => {
    const root = rootRef.current
    if (!root) return
    const t = setTimeout(() => {
      const init = root.querySelector<HTMLElement>('[data-init]')
      if (isTv && init) init.focus({ preventScroll: false })
      root.scrollTo?.({ top: 0 })
    }, 0)
    return () => clearTimeout(t)
  }, [stack.length, isTv])

  return (
    <div
      ref={rootRef}
      data-music-root=""
      data-live-tv-tv-root=""
      data-lt-phone={phone ? '1' : undefined}
      style={{ minHeight: '100%', background: TV.bg, color: TV.text, fontFamily: TV.font, position: 'relative' }}
    >
      <TvFocusStyle />
      <MusicStyles />
      {!top ? (
        <MusicHome platform={platform} openAlbum={openAlbum} openPlaylist={openPlaylist} openSources={openSources} />
      ) : top.view === 'sources' ? (
        <div data-testid="music-sources-placeholder" />
      ) : (
        <AlbumView key={`${top.view}:${top.sourceId}:${top.id}`} kind={top.view} id={top.id} sourceId={top.sourceId} platform={platform} pushLayer={pushLayer} />
      )}
    </div>
  )
}
