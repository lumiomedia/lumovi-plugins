import type { ReactNode } from 'react'
import { TV, cardStyle, station } from '../../../../_shared/tv-kit/tv-ui'
import type { Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { musicPlayer } from '../../player/engine'
import { listPlayStats, usePlayStats } from '../../library/play-stats'
import { recentlyPlayed, topAlbums, topArtists, topTracks, totalPlays } from '../../library/stats'
import { Cover, tvSize, type Platform } from '../cover'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Så många rader per panel: lika många i alla, så panelerna blir lika höga. */
const PANEL_ROWS = 5

/**
 * Statistik ur appens spelräknare (Jerry 2026-12-15: "strukturen är rörig").
 * Överst fyra nyckeltal i en rad; under dem fyra lika stora paneler — mest
 * spelade låtar, artister och album samt senast spelat — med samma radmall.
 */
export function StatsSection({ platform, openAlbum }: SectionProps) {
  const { mt, lang } = useMusicText()
  usePlayStats()
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const total = totalPlays()
  if (total === 0) return <SectionPage id="stats" title={mt('navStats')} platform={platform}><EmptyNote testId="music-stats-empty" text={mt('statsEmpty')} platform={platform} /></SectionPage>
  const songs = topTracks(PANEL_ROWS)
  const recent = recentlyPlayed(PANEL_ROWS)
  const allArtists = topArtists(Number.MAX_SAFE_INTEGER)
  const allAlbums = topAlbums(Number.MAX_SAFE_INTEGER)
  const playAll = (list: Track[], i: number, label: string) => musicPlayer.play(list, i, label)
  const num = (n: number) => n.toLocaleString(lang)
  const gap = phone ? 10 : tv ? 20 : 12
  return (
    <SectionPage id="stats" title={mt('navStats')} platform={platform} sub={undefined}>
      <div data-testid="music-stats-tiles" style={{ display: 'grid', gridTemplateColumns: phone ? 'repeat(2, minmax(0, 1fr))' : 'repeat(4, minmax(0, 1fr))', gap }}>
        <Tile platform={platform} testId="music-stats-total" value={num(total)} label={mt('statsPlays')} />
        <Tile platform={platform} value={num(listPlayStats().length)} label={mt('navSongs')} />
        <Tile platform={platform} value={num(allArtists.length)} label={mt('navArtists')} />
        <Tile platform={platform} value={num(allAlbums.length)} label={mt('navAlbums')} />
      </div>
      <div style={{ display: 'grid', gridTemplateColumns: phone ? '1fr' : 'repeat(2, minmax(0, 1fr))', gap, alignItems: 'stretch' }}>
        <Panel platform={platform} title={mt('statsTopSongs')}>
          <Rows platform={platform} rows={songs.map((s, i) => ({ key: `${s.t.sourceId}:${s.t.id}`, t: s.t, title: s.t.title, sub: s.t.artist, n: s.n, run: () => playAll(songs.map((x) => x.t), i, mt('statsTopSongs')) }))} />
        </Panel>
        <Panel platform={platform} title={mt('statsTopArtists')}>
          <Rows platform={platform} rows={allArtists.slice(0, PANEL_ROWS).map((a) => ({ key: a.artist, t: a.seed, title: a.artist, sub: '', n: a.plays, round: true }))} />
        </Panel>
        <Panel platform={platform} title={mt('statsTopAlbums')}>
          <Rows platform={platform} rows={allAlbums.slice(0, PANEL_ROWS).map((a) => ({ key: `${a.seed.sourceId}:${a.album}`, t: a.seed, title: a.album, sub: a.artist, n: a.plays,
            run: a.seed.albumId ? () => openAlbum({ id: a.seed.albumId!, sourceId: a.seed.sourceId, title: a.album, artist: a.artist, coverId: a.seed.coverId }) : undefined }))} />
        </Panel>
        <Panel platform={platform} title={mt('statsRecent')}>
          <Rows platform={platform} rows={recent.map((s, i) => ({ key: `r:${s.t.sourceId}:${s.t.id}`, t: s.t, title: s.t.title, sub: s.t.artist, run: () => playAll(recent.map((x) => x.t), i, mt('statsRecent')) }))} />
        </Panel>
      </div>
    </SectionPage>
  )
}

/** Ett nyckeltal: stor siffra, spärrad etikett under. */
function Tile({ platform, value, label, testId }: { platform: Platform; value: string; label: string; testId?: string }) {
  return (
    <div data-testid={testId} style={{ ...cardStyle, padding: tvSize(platform, 14, 16, 24), display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <div style={{ fontSize: tvSize(platform, 24, 28, 40), fontWeight: 700, lineHeight: 1.1, fontVariantNumeric: 'tabular-nums' }}>{value}</div>
      <div style={{ fontSize: tvSize(platform, 11, 11, 17), fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: TV.dim }}>{label}</div>
    </div>
  )
}

/** En panel med spärrad rubrik; alla fyra har samma ram och samma radmall. */
function Panel({ platform, title, children }: { platform: Platform; title: string; children: ReactNode }) {
  return (
    <section style={{ ...cardStyle, padding: tvSize(platform, 12, 14, 22), display: 'flex', flexDirection: 'column', gap: tvSize(platform, 8, 8, 12), minWidth: 0 }}>
      <h2 style={{ margin: 0, padding: '2px 8px 0', fontSize: tvSize(platform, 11, 11, 17), fontWeight: 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: TV.dim }}>{title}</h2>
      {children}
    </section>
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
            <span style={{ width: tv ? 28 : 18, textAlign: 'right', color: TV.dim, fontVariantNumeric: 'tabular-nums', fontSize: tvSize(platform, 13, 12, 19) }}>{i + 1}</span>
            <Cover sourceId={r.t.sourceId} coverId={r.t.coverId} title={r.title} size={tvSize(platform, 40, 36, 56)} radius={r.round ? 999 : 6} />
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{ fontSize: tvSize(platform, 15, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{r.title}</div>
              {r.sub ? <div style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim }}>{r.sub}</div> : null}
            </div>
            {r.n !== undefined ? <span style={{ fontSize: tvSize(platform, 13, 12, 19), color: TV.dim, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{(r.n === 1 ? mt('playsCountOne') : mt('playsCount', { count: r.n }))}</span> : null}
          </>
        )
        const style = { display: 'flex', alignItems: 'center', gap: tvSize(platform, 10, 10, 16), minHeight: tvSize(platform, 48, 44, 68), boxSizing: 'border-box', padding: '4px 8px', borderRadius: platform === 'desktop' ? 8 : 12, cursor: r.run ? 'pointer' : 'default' } as const
        return r.run
          ? <div key={r.key} {...station(r.run)} style={style}>{inner}</div>
          : <div key={r.key} style={style}>{inner}</div>
      })}
    </div>
  )
}
