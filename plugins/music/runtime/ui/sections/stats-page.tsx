import { TV, cardStyle, station } from '../../../../_shared/tv-kit/tv-ui'
import type { Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { musicPlayer } from '../../player/engine'
import { usePlayStats } from '../../library/play-stats'
import { recentlyPlayed, topAlbums, topArtists, topTracks, totalPlays } from '../../library/stats'
import { Cover, tvSize, type Platform } from '../cover'
import { Section } from '../music-home'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Statistik ur appens spelräknare: mest spelat, senast spelat och totalen. */
export function StatsSection({ platform, openAlbum }: SectionProps) {
  const { mt, lang } = useMusicText()
  usePlayStats()
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const total = totalPlays()
  if (total === 0) return <SectionPage id="stats" title={mt('navStats')} platform={platform}><EmptyNote testId="music-stats-empty" text={mt('statsEmpty')} platform={platform} /></SectionPage>
  const songs = topTracks(10)
  const recent = recentlyPlayed(10)
  const playAll = (list: Track[], i: number, label: string) => musicPlayer.play(list, i, label)
  return (
    <SectionPage id="stats" title={mt('navStats')} platform={platform} sub={undefined}>
      <div data-testid="music-stats-total" style={{ ...cardStyle, padding: phone ? 16 : 24, fontSize: tvSize(platform, 18, 20, 28), fontWeight: 700, alignSelf: 'flex-start' }}>{total === 1 ? mt('statsTotalOne') : mt('statsTotal', { count: total.toLocaleString(lang) })}</div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap: phone ? 18 : tv ? 32 : 20 }}>
        <Section title={mt('statsTopSongs')} phone={phone} tv={tv}>
          <Rows platform={platform} rows={songs.map((s, i) => ({ key: `${s.t.sourceId}:${s.t.id}`, t: s.t, title: s.t.title, sub: s.t.artist, n: s.n, run: () => playAll(songs.map((x) => x.t), i, mt('statsTopSongs')) }))} />
        </Section>
        <Section title={mt('statsTopArtists')} phone={phone} tv={tv}>
          <Rows platform={platform} rows={topArtists(10).map((a) => ({ key: a.artist, t: a.seed, title: a.artist, sub: '', n: a.plays, round: true }))} />
        </Section>
        <Section title={mt('statsTopAlbums')} phone={phone} tv={tv}>
          <Rows platform={platform} rows={topAlbums(10).map((a) => ({ key: `${a.seed.sourceId}:${a.album}`, t: a.seed, title: a.album, sub: a.artist, n: a.plays,
            run: a.seed.albumId ? () => openAlbum({ id: a.seed.albumId!, sourceId: a.seed.sourceId, title: a.album, artist: a.artist, coverId: a.seed.coverId }) : undefined }))} />
        </Section>
        <Section title={mt('statsRecent')} phone={phone} tv={tv}>
          <Rows platform={platform} rows={recent.map((s, i) => ({ key: `r:${s.t.sourceId}:${s.t.id}`, t: s.t, title: s.t.title, sub: s.t.artist, run: () => playAll(recent.map((x) => x.t), i, mt('statsRecent')) }))} />
        </Section>
      </div>
    </SectionPage>
  )
}

type Row = { key: string; t: Track; title: string; sub: string; n?: number; round?: boolean; run?: () => void }

function Rows({ rows, platform }: { rows: Row[]; platform: Platform }) {
  const { mt } = useMusicText()
  const tv = platform === 'tv'
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      {rows.map((r, i) => {
        const inner = (
          <>
            <span style={{ width: tv ? 32 : 24, textAlign: 'right', color: TV.dim, fontVariantNumeric: 'tabular-nums', fontSize: tvSize(platform, 13, 13, 19) }}>{i + 1}</span>
            <Cover sourceId={r.t.sourceId} coverId={r.t.coverId} title={r.title} size={tvSize(platform, 44, 40, 56)} radius={r.round ? 999 : 8} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{r.title}</div>
              {r.sub ? <div style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim }}>{r.sub}</div> : null}
            </div>
            {r.n !== undefined ? <span style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.dim, whiteSpace: 'nowrap' }}>{(r.n === 1 ? mt('playsCountOne') : mt('playsCount', { count: r.n }))}</span> : null}
          </>
        )
        const style = { display: 'flex', alignItems: 'center', gap: tvSize(platform, 12, 10, 16), padding: '6px 8px', borderRadius: platform === 'desktop' ? 10 : 12, cursor: r.run ? 'pointer' : 'default' } as const
        return r.run
          ? <div key={r.key} {...station(r.run)} style={style}>{inner}</div>
          : <div key={r.key} style={style}>{inner}</div>
      })}
    </div>
  )
}
