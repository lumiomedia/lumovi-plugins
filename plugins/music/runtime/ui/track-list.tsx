import type { Track } from '../model'
import { musicPlayer } from '../player/engine'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { Cover, formatDuration, tvSize, type Platform } from './cover'
import { QueuedMark, TrackRowTools, useTrackMenu } from './track-actions'
import { PHONE_ROW_GAP, PHONE_ROW_GLASS, PhoneSongRow } from './phone-row'

/** Spårrader: omslag, titel, artist — album, längd. Ett klick spelar listan från raden. */
export function TrackList({ tracks, platform, label, testPrefix = 'music-song', pushLayer, ownArtist }: {
  tracks: Track[]; platform: Platform; label: string; testPrefix?: string; pushLayer?: (close: () => void) => () => void
  /** Sidans egen artist (artistsidan): namnet upprepas inte före varje album. En gästartist står kvar. */
  ownArtist?: string
}) {
  const tv = platform === 'tv'
  const phone = platform === 'phone'
  const own = ownArtist?.trim().toLowerCase()
  const menu = useTrackMenu(platform, pushLayer)
  return (
    // TV: större rader, varje låt ett eget block med luft emellan (Jerry 2026-12-18, förhandsvisat på Mi Box).
    <div style={{ display: 'flex', flexDirection: 'column', gap: tv ? 16 : platform === 'phone' ? PHONE_ROW_GAP : 2 }}>
      {tracks.map((t, i) => (
        <div key={`${t.sourceId}:${t.id}:${i}`} {...station(() => musicPlayer.play(tracks, i, label), (el) => menu.openTrack(t, el), { 'data-testid': `${testPrefix}-${t.id}` })}
          style={{ display: 'flex', alignItems: 'center', gap: tvSize(platform, 12, 10, 20), padding: platform === 'desktop' ? '6px 12px' : tv ? '9px 12px' : '6px 10px', cursor: 'pointer', boxSizing: 'border-box', ...(platform === 'phone' ? PHONE_ROW_GLASS : { borderRadius: tv ? 14 : 10, background: tv ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.03)' }) }}>
          {(() => {
            const sub = [own && t.artist.trim().toLowerCase() === own ? '' : t.artist, t.album].filter(Boolean).join(' — ')
            const tools = <TrackRowTools t={t} platform={platform} testId={`${testPrefix}-${t.id}`} menu={menu} />
            // Telefonen: titeln över hela bredden, ikonerna på raden under (phone-row.tsx).
            if (phone) return <PhoneSongRow title={t.title} sub={sub} tools={tools} lengthTestId={`${testPrefix}-${t.id}-length`} length={formatDuration(t.durationSec)} mark={<QueuedMark t={t} platform={platform} />} cover={<Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={44} radius={8} />} />
            return (
              <>
                <Cover sourceId={t.sourceId} coverId={t.coverId} title={t.title} size={tvSize(platform, 44, 40, 72)} radius={8} />
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ fontSize: tvSize(platform, 15, 14, 30), fontWeight: 600, overflowWrap: 'anywhere' }}>{t.title}</div>
                  <div style={{ fontSize: tvSize(platform, 13, 12, 24), color: TV.dim, overflowWrap: 'anywhere' }}>{sub}</div>
                </div>
                <span data-testid={`${testPrefix}-${t.id}-length`} style={{ display: 'inline-flex', alignItems: 'center', gap: tvSize(platform, 6, 6, 10), fontSize: tvSize(platform, 13, 13, 24), color: TV.dim, fontVariantNumeric: 'tabular-nums' }}><QueuedMark t={t} platform={platform} />{formatDuration(t.durationSec)}</span>
                {tools}
              </>
            )
          })()}
        </div>
      ))}
      {menu.node}
    </div>
  )
}
