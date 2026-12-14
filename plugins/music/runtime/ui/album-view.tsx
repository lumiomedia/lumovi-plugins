import { useState } from 'react'
import { getTvGlassMenu, type TvGlassMenuAction, type TvGlassMenuTarget } from '@/lib/plugin-sdk'
import { Icons, TV, station } from '../../../_shared/tv-kit/tv-ui'
import { MobileSheet } from '../../../_shared/tv-kit/mobile/mobile-sheet'
import type { Album, Playlist, Track } from '../model'
import { useMusicText } from '../music-strings'
import { musicPlayer, usePlayerField } from '../player/engine'
import { clientFor, listSources } from '../sources/source-store'
import { Cover, CoverBackdrop, formatDuration, pagePad, tvSize, type Platform } from './cover'
import { errorKey } from './errors'
import { Equalizer } from './music-styles'
import { PillButton } from './music-home'
import { usePageFill } from './page-fill'
import { rememberPlayed } from './recent'
import { startRadio } from '../player/radio'
import { LOCAL_SOURCE_ID, asPlaylist, getLocalPlaylist, removeLocalPlaylist } from '../playlists/local-playlists'
import { useAsync } from './use-async'
import { collectionState, downloadCollection, offlineTracksOf, removeCollection, useMusicOffline, type OfflineCollection } from '../offline/music-offline'
import { useMusicFeature } from '../plus'
import type { MusicStringKey } from '../music-strings'

export interface AlbumViewProps {
  kind: 'album' | 'playlist'
  id: string
  sourceId: string
  platform: Platform
  pushLayer: (close: () => void) => () => void
  /** Stäng vyn (spellistan togs bort). */
  onClose?: () => void
}

type Loaded = { head: Album | Playlist; tracks: Track[] }

function shuffledCopy<T>(list: T[]): T[] {
  const out = [...list]
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[out[i], out[j]] = [out[j], out[i]]
  }
  return out
}

export function AlbumView({ kind, id, sourceId, platform, pushLayer, onClose }: AlbumViewProps) {
  const fill = usePageFill()
  const { mt } = useMusicText()
  const queue = usePlayerField((p) => p.queue)
  const isPlaying = usePlayerField((p) => p.playing)
  const [menu, setMenu] = useState<{ title: string; element: HTMLElement | null; actions: TvGlassMenuAction[] } | null>(null)
  // Radion startar först när servern svarat; ett tomt svar sägs ut i stället för tystnad.
  const [radioEmpty, setRadioEmpty] = useState(false)
  const radioOn = (t: Track) => { setRadioEmpty(false); void startRadio(t, mt('radioOf', { title: t.title })).then((ok) => { if (!ok) setRadioEmpty(true) }) }
  const local = kind === 'playlist' && sourceId === LOCAL_SOURCE_ID
  const [removing, setRemoving] = useState(false)
  const load = useAsync<Loaded>(async () => {
    if (local) {
      // Lumovis egen spellista: läses ur enheten, låtarna pekar på sina källor.
      const p = getLocalPlaylist(id)
      if (!p) throw new Error('Playlist not found')
      return { head: asPlaylist(p), tracks: p.tracks }
    }
    try {
      const src = listSources().find((s) => s.id === sourceId)
      if (!src) throw new Error('Source not found')
      const c = clientFor(src)
      if (kind === 'album') { const r = await c.album(id); return { head: r.album, tracks: r.tracks } }
      const r = await c.playlist(id); return { head: r.playlist, tracks: r.tracks }
    } catch (e) {
      // Utan nät (eller utan källan): det nedladdade räcker för att lyssna.
      const offline = offlineTracksOf({ kind, id, sourceId, title: '' })
      if (offline.length === 0) throw e
      const first = offline[0]!
      const head = kind === 'album'
        ? { id, sourceId, title: first.album, artist: first.artist, coverId: first.coverId, songCount: offline.length }
        : { id, sourceId, title: first.album, songCount: offline.length }
      return { head, tracks: offline }
    }
  }, [kind, id, sourceId])

  const phone = platform === 'phone'
  if (load.error) {
    return (
      <div style={{ padding: phone ? 16 : 40, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'flex-start' }}>
        <div style={{ fontSize: phone ? 19 : 26, fontWeight: 600 }}>{mt(errorKey(load.error))}</div>
        <PillButton init onPress={load.reload}>{mt('retry')}</PillButton>
      </div>
    )
  }
  if (!load.data) return <div style={{ padding: phone ? 16 : 40, color: TV.dim }}>{mt('loading')}</div>

  const { head, tracks } = load.data
  const isAlbum = kind === 'album'
  const artist = isAlbum ? (head as Album).artist : ''
  const year = isAlbum ? (head as Album).year : undefined
  const count = head.songCount ?? tracks.length
  const total = (isAlbum ? (head as Album).durationSec : undefined) ?? tracks.reduce((n, t) => n + (t.durationSec ?? 0), 0)
  const meta = [artist, year, mt('songs', { count }), total > 0 ? mt('minutes', { count: Math.round(total / 60) }) : ''].filter((x) => x !== '' && x !== undefined).join(' · ')
  const current = queue.current

  const remember = () => rememberPlayed({ kind, id, sourceId, title: head.title, subtitle: isAlbum ? artist : mt('songs', { count }), coverId: head.coverId })
  const playFrom = (index: number) => { if (tracks.length === 0) return; musicPlayer.play(tracks, index, head.title); remember() }
  const playShuffled = () => { if (tracks.length === 0) return; musicPlayer.play(shuffledCopy(tracks), 0, head.title); remember() }
  const openMenu = (t: Track, element: HTMLElement | null) => setMenu({
    title: t.title,
    element,
    actions: [
      { key: 'next', label: mt('playNext'), run: () => musicPlayer.dispatch({ type: 'playNext', track: t }) },
      { key: 'queue', label: mt('addToQueue'), run: () => musicPlayer.dispatch({ type: 'enqueue', track: t }) },
      { key: 'radio', label: mt('startRadio'), run: () => radioOn(t) },
    ],
  })

  const coverSize = phone ? 230 : 400
  const coverSource = ('coverSourceId' in head ? head.coverSourceId : undefined) ?? head.sourceId
  const GlassMenu = getTvGlassMenu()

  return (
    <div style={{ padding: phone ? '12px 16px 24px' : pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: phone ? 18 : 32, position: 'relative' }}>
      <CoverBackdrop sourceId={coverSource} coverId={head.coverId} platform={platform} />
      <div style={{ display: 'flex', flexDirection: phone ? 'column' : 'row', alignItems: phone ? 'center' : 'flex-end', gap: phone ? 16 : 40, textAlign: phone ? 'center' : 'left' }}>
        <Cover sourceId={coverSource} coverId={head.coverId} title={head.title} size={coverSize} radius={phone ? 14 : 18} style={{ boxShadow: '0 24px 64px rgba(0,0,0,0.55)' }} />
        <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? 8 : 14, minWidth: 0, alignItems: phone ? 'center' : 'flex-start' }}>
          <div style={{ fontSize: tvSize(platform, 12, 15, 19), fontWeight: 600, letterSpacing: '0.14em', color: TV.dim }}>{(isAlbum ? mt('album') : mt('playlist')).toUpperCase()}</div>
          <h1 style={{ margin: 0, fontSize: phone ? 28 : 64, fontWeight: 700, lineHeight: 1.05, overflowWrap: 'anywhere', textWrap: 'balance' as never }}>{head.title}</h1>
          <div style={{ fontSize: tvSize(platform, 15, 19, 23), color: TV.muted }}>{meta}</div>
          <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap', justifyContent: phone ? 'center' : 'flex-start', marginTop: 6 }}>
            <PillButton accent init testId="music-play-all" onPress={() => playFrom(0)}><Icons.Play size={20} />{mt('play')}</PillButton>
            <PillButton testId="music-shuffle" onPress={playShuffled}>{mt('shuffle')}</PillButton>
            {tracks.length > 0 ? <PillButton testId="music-radio" onPress={() => radioOn(tracks[0]!)}>{mt('radio')}</PillButton> : null}
            {tracks.length > 0 ? <DownloadButton tracks={tracks} collection={{ kind, id, sourceId, title: head.title, ...(artist ? { artist } : {}), ...(head.coverId ? { coverId: head.coverId } : {}) }} platform={platform} /> : null}
          </div>
          {local ? (
            removing ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: phone ? 'center' : 'flex-start' }}>
                <div style={{ fontSize: tvSize(platform, 16, 19, 23), fontWeight: 600 }}>{mt('removePlaylistConfirm', { name: head.title })}</div>
                <div style={{ fontSize: tvSize(platform, 13, 16, 19), color: TV.muted }}>{mt('removePlaylistBody')}</div>
                <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
                  <PillButton testId="music-playlist-remove-confirm" accent onPress={() => { removeLocalPlaylist(id); onClose?.() }}>{mt('remove')}</PillButton>
                  <PillButton testId="music-playlist-remove-cancel" onPress={() => setRemoving(false)}>{mt('cancel')}</PillButton>
                </div>
              </div>
            ) : (
              <div><PillButton testId="music-playlist-remove" onPress={() => setRemoving(true)}>{mt('removePlaylist')}</PillButton></div>
            )
          ) : null}
          {radioEmpty ? <div role="status" style={{ fontSize: tvSize(platform, 14, 17, 21), color: TV.muted }}>{mt('radioEmpty')}</div> : null}
        </div>
      </div>

      {/* Utanför telefonen: en grå rad per låt med luft emellan (Jerry 2026-12-13). */}
      <div style={{ display: 'flex', flexDirection: 'column', gap: tvSize(platform, 2, 8, 10) }}>
        {tracks.map((t, i) => {
          const playing = current?.id === t.id && current.sourceId === t.sourceId
          return (
            <div
              key={`${t.sourceId}:${t.id}:${i}`}
              {...station(() => playFrom(i), (el) => openMenu(t, el), { 'data-testid': `music-track-${i}` })}
              style={phone
                ? { display: 'flex', alignItems: 'center', gap: 12, padding: '10px 6px', borderRadius: 12, cursor: 'pointer', background: playing ? TV.s06 : undefined }
                : { display: 'flex', alignItems: 'center', gap: 18, padding: platform === 'tv' ? '14px 20px' : '12px 16px', minHeight: platform === 'tv' ? 76 : 64, boxSizing: 'border-box', borderRadius: 16, cursor: 'pointer', background: playing ? TV.s12 : TV.s06, border: `1px solid ${TV.line}` }}
            >
              <div style={{ width: phone ? 28 : 36, textAlign: 'center', color: TV.dim, fontSize: tvSize(platform, 14, 17, 21), flexShrink: 0 }}>
                {playing ? <Equalizer playing={isPlaying} /> : (t.track ?? i + 1)}
              </div>
              {!isAlbum ? <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={phone ? 40 : 52} radius={8} /> : null}
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontSize: tvSize(platform, 15, 19, 23), fontWeight: 600, color: playing ? TV.acc : TV.text, overflowWrap: 'anywhere', lineHeight: 1.25 }}>{t.title}</div>
                <div style={{ fontSize: tvSize(platform, 13, 15, 19), color: TV.dim }}>{t.artist}</div>
              </div>
              <div style={{ fontSize: tvSize(platform, 13, 16, 20), color: TV.dim, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{formatDuration(t.durationSec)}</div>
              {/* Egen station: raden under får varken klicket, OK-tangenten eller hållet. */}
              <div
                data-f=""
                tabIndex={0}
                role="button"
                data-testid={`music-track-dots-${i}`}
                aria-label={mt('more')}
                onClick={(e) => { e.stopPropagation(); openMenu(t, e.currentTarget) }}
                onKeyDown={(e) => {
                  if (e.key !== 'Enter' && e.key !== ' ') return
                  e.preventDefault()
                  e.stopPropagation()
                  openMenu(t, e.currentTarget)
                }}
                onKeyUp={(e) => e.stopPropagation()}
                onPointerDown={(e) => e.stopPropagation()}
                onPointerUp={(e) => e.stopPropagation()}
                onContextMenu={(e) => e.stopPropagation()}
                style={{ width: 44, height: 44, borderRadius: 999, display: 'flex', alignItems: 'center', justifyContent: 'center', color: TV.muted, flexShrink: 0, cursor: 'pointer' }}
              >
                <Icons.Dots />
              </div>
            </div>
          )
        })}
      </div>

      {menu && phone ? (
        <MobileSheet title={menu.title} items={menu.actions} onClose={() => setMenu(null)} pushLayer={pushLayer} cancelLabel={mt('cancel')} testId="music-track-sheet" />
      ) : menu && GlassMenu && menu.element ? (
        <GlassMenu target={{ title: menu.title, element: menu.element, actions: menu.actions } satisfies TvGlassMenuTarget} onClose={() => setMenu(null)} />
      ) : null}
    </div>
  )
}

/** Ladda ner samlingen (Plus): förlopp medan den laddas, sedan "Ta bort nedladdning". */
function DownloadButton({ tracks, collection, platform }: { tracks: Track[]; collection: OfflineCollection; platform: Platform }) {
  const { mt } = useMusicText()
  useMusicOffline()
  const unlocked = useMusicFeature('musicOffline')
  const [note, setNote] = useState<MusicStringKey | null>(null)
  const state = collectionState(collection, tracks.length)
  // Musik som redan ligger på enheten har inget att ladda ner.
  const kinds = new Map(listSources().map((s) => [s.id, s.kind]))
  if (kinds.get(collection.sourceId) === 'local' || tracks.every((t) => kinds.get(t.sourceId) === 'local')) return null
  const noteEl = note ? <div role="status" style={{ flexBasis: '100%', fontSize: tvSize(platform, 14, 17, 21), color: TV.muted }}>{mt(note)}</div> : null
  if (!unlocked) {
    return <><PillButton testId="music-download" onPress={() => setNote('offlinePlus')}>{mt('download')} · Plus</PillButton>{noteEl}</>
  }
  if (state.done >= tracks.length) {
    return <PillButton testId="music-download-remove" onPress={() => { void removeCollection(collection) }}>{mt('removeDownload')}</PillButton>
  }
  const start = () => {
    setNote(null)
    void downloadCollection(tracks, collection).then((r) => { if (r.error) setNote(r.error === 'disk_full' ? 'offlineDiskFull' : 'offlineError') })
  }
  const label = state.active > 0 ? mt('downloadingOf', { done: state.done, total: tracks.length }) : mt('download')
  return <><PillButton testId="music-download" onPress={start}>{label}</PillButton>{noteEl}</>
}
