import type { Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { startRadio } from '../../player/radio'
import { requestMusicQueue } from '../music-nav'
import { usePlayStats } from '../../library/play-stats'
import { listFavoriteTracks, useFavorites } from '../../library/favorites'
import { topArtists } from '../../library/stats'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { Cover, tvSize } from '../cover'
import { CardGrid } from './playlists-page'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Stationer: en per mest spelad artist, sedan favoritartister. Ingen internetradio. */
export function stationSeeds(max = 12): Array<{ artist: string; seed: Track }> {
  const out: Array<{ artist: string; seed: Track }> = []
  const seen = new Set<string>()
  const add = (artist: string, seed: Track) => {
    const k = artist.trim().toLowerCase()
    if (!k || seen.has(k) || out.length >= max) return
    seen.add(k)
    out.push({ artist, seed })
  }
  for (const a of topArtists(max)) add(a.artist, a.seed)
  for (const t of listFavoriteTracks()) add(t.artist, t)
  return out
}

export function RadioSection({ platform }: SectionProps) {
  const { mt } = useMusicText()
  usePlayStats()
  useFavorites()
  const seeds = stationSeeds()
  const size = tvSize(platform, 150, 200, 220)
  return (
    <SectionPage id="radio" title={mt('navRadio')} sub={seeds.length ? mt('radioSub') : undefined} platform={platform}>
      {seeds.length === 0 ? <EmptyNote testId="music-radio-empty" text={mt('radioStationsEmpty')} platform={platform} /> : (
        <CardGrid platform={platform}>
          {seeds.map((s, i) => (
            // En station öppnar Spelas nu med kön direkt (Jerry 2026-12-16), så man ser vad radion valde.
            <div key={s.artist} {...station(() => { void startRadio(s.seed, mt('radioOf', { title: s.artist })).then((ok) => { if (ok) requestMusicQueue() }) }, undefined, { 'data-testid': `music-radio-${s.artist}`, 'data-music-round': '', ...(i === 0 ? { 'data-init': '' } : {}) })}
              style={{ cursor: 'pointer', display: 'flex', flexDirection: 'column', gap: 8, borderRadius: 14 }}>
              <div data-music-round-art="" style={{ position: 'relative', borderRadius: 999 }}>
                <Cover sourceId={s.seed.sourceId} coverId={s.seed.coverId} title={s.artist} size={size} radius={999} style={{ width: '100%', height: 'auto', aspectRatio: '1' }} />
                <span style={{ position: 'absolute', left: 10, bottom: 10, fontSize: tvSize(platform, 11, 11, 15), fontWeight: 800, letterSpacing: '0.12em', padding: '4px 8px', borderRadius: 6, background: 'rgba(0,0,0,0.6)', color: TV.text }}>RADIO</span>
              </div>
              <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, textAlign: 'center', overflowWrap: 'anywhere' }}>{s.artist}</div>
            </div>
          ))}
        </CardGrid>
      )}
    </SectionPage>
  )
}
