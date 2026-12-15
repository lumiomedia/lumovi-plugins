import { GridFluid, useGridColumns } from '../grid-prefs'
import type { Playlist } from '../../model'
import { useMusicText } from '../../music-strings'
import { clientFor, useSources } from '../../sources/source-store'
import { withSourceDeadline } from '../../sources/deadline'
import { asPlaylist, useLocalPlaylists, LOCAL_SOURCE_ID } from '../../playlists/local-playlists'
import { TV } from '../../../../_shared/tv-kit/tv-ui'
import { tvSize, type Platform } from '../cover'
import { NoSourcesCard, SquareCard } from '../music-home'
import { useAsync } from '../use-async'
import { EmptyNote, SectionPage, type SectionProps } from './section-shell'

/** Alla spellistor: dina egna (importerade) först, sedan varje källas. */
export function PlaylistsSection({ platform, openPlaylist, openSources }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const local = useLocalPlaylists()
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const remote = useAsync(async () => {
    const per = await Promise.allSettled(sources.map((s) => withSourceDeadline(clientFor(s).playlists())))
    return {
      lists: per.flatMap((p) => (p.status === 'fulfilled' ? p.value : [])),
      missing: per.flatMap((p, i) => (p.status === 'rejected' ? [sources[i]!.label] : [])),
    }
  }, [key])
  if (sources.length === 0 && local.length === 0) return <SectionPage id="playlists" title={mt('navPlaylists')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  const all: Playlist[] = [...local.map(asPlaylist), ...(remote.data?.lists ?? [])]
  return (
    <SectionPage id="playlists" title={mt('navPlaylists')} platform={platform}>
      {remote.data?.missing.length ? <MissingNote labels={remote.data.missing} platform={platform} /> : null}
      {remote.loading && all.length === 0 ? <EmptyNote testId="music-playlists-loading" text={mt('loading')} platform={platform} /> : null}
      <CardGrid platform={platform}>
        {all.map((p, i) => (
          <SquareCard key={`${p.sourceId}:${p.id}`} testId={`music-playlist-${p.id}`} init={i === 0} sourceId={p.coverSourceId ?? p.sourceId} coverId={p.coverId} title={p.title}
            sub={p.songCount !== undefined ? mt('songs', { count: p.songCount }) : ''} size={tvSize(platform, 150, 200, 220)} onPress={() => openPlaylist(p)}
            tag={p.sourceId === LOCAL_SOURCE_ID ? 'SPOTIFY' : undefined} />
        ))}
      </CardGrid>
    </SectionPage>
  )
}

/** Rutnät som fyller bredden; kortens bredd följer kolumnen. */
/**
 * Kortens rutnät. Skrivbordet: täta kolumner (12 px, som appens rader) där
 * kortet fyller sin kolumn; antalet per rad är användarens val (grid-prefs.ts),
 * annars så många som ryms.
 */
export function CardGrid({ platform, children }: { platform: Platform; children: React.ReactNode }) {
  const columns = useGridColumns()
  if (platform === 'desktop') {
    return (
      <GridFluid.Provider value={true}>
        <div data-music-grid="" data-music-grid-cols={columns || 'auto'} style={{ display: 'grid', gridTemplateColumns: columns ? `repeat(${columns}, minmax(0, 1fr))` : 'repeat(auto-fill, minmax(168px, 1fr))', columnGap: 12, rowGap: 22, alignItems: 'start' }}>{children}</div>
      </GridFluid.Provider>
    )
  }
  const min = tvSize(platform, 140, 190, 220)
  return <div data-music-grid="" style={{ display: 'grid', gridTemplateColumns: platform === 'phone' ? 'repeat(2, minmax(0, 1fr))' : `repeat(auto-fill, minmax(${min}px, 1fr))`, gap: platform === 'phone' ? 14 : 22 }}>{children}</div>
}

/** "Couldn't reach: NAS" — sidan visar resten ändå. */
export function MissingNote({ labels, platform }: { labels: string[]; platform: Platform }) {
  const { mt } = useMusicText()
  return <div data-testid="music-missing-sources" style={{ color: TV.dim, fontSize: tvSize(platform, 13, 14, 19) }}>{mt('couldNotReach', { sources: labels.join(', ') })}</div>
}
