import type { Track } from '../model'
import { musicPlayer } from '../player/engine'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { Cover, formatDuration, tvSize, type Platform } from './cover'
import { QueuedMark, TrackRowTools, useTrackMenu } from './track-actions'
import { PHONE_ROW_GAP, PHONE_ROW_GLASS } from './phone-row'

/** Spårrader: omslag, titel, artist — album, längd. Ett klick spelar listan från raden. */
export function TrackList({ tracks, platform, label, testPrefix = 'music-song', pushLayer, durationBelow = false }: {
  tracks: Track[]; platform: Platform; label: string; testPrefix?: string; pushLayer?: (close: () => void) => () => void
  /** Telefonen: längden som en tredje rad under "artist — album" i stället för en egen kolumn,
   *  så titeln och albumet får radens bredd (Jerry 2026-12-19, artistsidan). */
  durationBelow?: boolean
}) {
  const tv = platform === 'tv'
  const below = durationBelow && platform === 'phone'
  const menu = useTrackMenu(platform, pushLayer)
  return (
    // TV: större rader, varje låt ett eget block med luft emellan (Jerry 2026-12-18, förhandsvisat på Mi Box).
    <div style={{ display: 'flex', flexDirection: 'column', gap: tv ? 16 : platform === 'phone' ? PHONE_ROW_GAP : 2 }}>
      {tracks.map((t, i) => (
        <div key={`${t.sourceId}:${t.id}:${i}`} {...station(() => musicPlayer.play(tracks, i, label), (el) => menu.openTrack(t, el), { 'data-testid': `${testPrefix}-${t.id}` })}
          style={{ display: 'flex', alignItems: 'center', gap: tvSize(platform, 12, 10, 20), padding: platform === 'desktop' ? '6px 12px' : tv ? '9px 12px' : '6px 10px', cursor: 'pointer', boxSizing: 'border-box', ...(platform === 'phone' ? PHONE_ROW_GLASS : { borderRadius: tv ? 14 : 10, background: tv ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.03)' }) }}>
          <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tvSize(platform, 44, 40, 72)} radius={8} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div style={{ fontSize: tvSize(platform, 15, 14, 30), fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
            <div style={{ fontSize: tvSize(platform, 13, 12, 24), color: TV.dim, overflowWrap: 'anywhere' }}>{[t.artist, t.album].filter(Boolean).join(' — ')}</div>
            {below ? <div data-testid={`${testPrefix}-${t.id}-length`} style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 2, fontSize: 12, color: TV.dim, fontVariantNumeric: 'tabular-nums' }}><QueuedMark t={t} platform={platform} />{formatDuration(t.durationSec)}</div> : null}
          </div>
          {below ? null : <span data-testid={`${testPrefix}-${t.id}-length`} style={{ display: 'inline-flex', alignItems: 'center', gap: tvSize(platform, 6, 6, 10), fontSize: tvSize(platform, 13, 13, 24), color: TV.dim, fontVariantNumeric: 'tabular-nums' }}><QueuedMark t={t} platform={platform} />{formatDuration(t.durationSec)}</span>}
          <TrackRowTools t={t} platform={platform} testId={`${testPrefix}-${t.id}`} menu={menu} />
        </div>
      ))}
      {menu.node}
    </div>
  )
}
