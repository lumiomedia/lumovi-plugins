import { useEffect, useState } from 'react'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useTvTextGate } from '../../../_shared/tv-kit/tv-text-gate'
import type { Track } from '../model'
import { useMusicText } from '../music-strings'
import { clientFor, useSources } from '../sources/source-store'
import { settleSources } from '../sources/deadline'
import { addToLocalPlaylist, useLocalPlaylists } from '../playlists/local-playlists'
import { Cover, tvSize, type Platform } from './cover'
import { showMusicToast } from './toast'

/**
 * SÖK UPP LÅTAR DIREKT I EN EGEN SPELLISTA (Jerry 2026-12-17: "skapa playlist
 * direkt på playlist-sidan och söka upp låtar där"). Ett sökfält under
 * listans knappar; varje träff läggs till med ett tryck och visar en bock när
 * den redan finns i listan.
 */
export function PlaylistAddSongs({ playlistId, platform }: { playlistId: string; platform: Platform }) {
  const { mt } = useMusicText()
  const sources = useSources()
  const lists = useLocalPlaylists()
  const inList = new Set((lists.find((p) => p.id === playlistId)?.tracks ?? []).map((t) => `${t.sourceId}:${t.id}`))
  const tv = platform === 'tv'
  const gate = useTvTextGate(tv)
  const [query, setQuery] = useState('')
  const [hits, setHits] = useState<Track[]>([])
  useEffect(() => {
    const q = query.trim()
    if (!q) { setHits([]); return }
    let live = true
    const id = setTimeout(() => {
      void settleSources(sources, (s) => clientFor(s).search(q, 20)).then((per) => {
        if (live) setHits(per.flatMap((o) => (o.ok ? o.value.tracks : [])).slice(0, 30))
      })
    }, 300)
    return () => { live = false; clearTimeout(id) }
  }, [query, sources])
  if (sources.length === 0) return null
  return (
    <section data-testid="music-playlist-add" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <input data-testid="music-playlist-add-search" data-f="" {...gate} type="search" value={query} placeholder={mt('addSongsPlaceholder')} aria-label={mt('addSongs')}
        onChange={(e) => setQuery(e.target.value)}
        style={{ width: '100%', maxWidth: 560, height: tvSize(platform, 44, 40, 64), boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: '0 18px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit', outline: 'none' }} />
      {hits.map((t) => {
        const have = inList.has(`${t.sourceId}:${t.id}`)
        const add = () => {
          if (have) return
          if (addToLocalPlaylist(playlistId, [t]) > 0) showMusicToast(mt('addedToPlaylist', { name: lists.find((p) => p.id === playlistId)?.title ?? '' }))
        }
        return (
          <div key={`${t.sourceId}:${t.id}`} {...station(add, undefined, { 'data-testid': `music-playlist-add-${t.id}`, 'aria-label': `${mt('addToPlaylist')}: ${t.title}` })}
            style={{ display: 'flex', alignItems: 'center', gap: tvSize(platform, 12, 10, 16), padding: '6px 10px', borderRadius: 12, cursor: have ? 'default' : 'pointer', background: 'rgba(255,255,255,0.03)', maxWidth: 720 }}>
            <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tvSize(platform, 40, 36, 52)} radius={8} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: tvSize(platform, 15, 14, 21), fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
              <div style={{ fontSize: tvSize(platform, 13, 12, 18), color: TV.dim }}>{[t.artist, t.album].filter(Boolean).join(' — ')}</div>
            </div>
            <span aria-hidden="true" style={{ width: tvSize(platform, 32, 30, 40), height: tvSize(platform, 32, 30, 40), borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', background: have ? 'transparent' : TV.s10, color: have ? TV.acc : TV.text, fontSize: tvSize(platform, 18, 16, 22), fontWeight: 700 }}>{have ? '✓' : '+'}</span>
          </div>
        )
      })}
    </section>
  )
}
