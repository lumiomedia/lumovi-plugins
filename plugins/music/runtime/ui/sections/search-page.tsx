import { useEffect, useState } from 'react'
import type { Album, Track } from '../../model'
import { useMusicText } from '../../music-strings'
import { clientFor, useSources } from '../../sources/source-store'
import { withSourceDeadline } from '../../sources/deadline'
import { TV } from '../../../../_shared/tv-kit/tv-ui'
import { tvSize } from '../cover'
import { ErrorCard, NoSourcesCard, SearchResults, interleave } from '../music-home'
import { useAsync } from '../use-async'
import { useTvTextGate } from '../tv-text-gate'
import { SectionPage, type SectionProps } from './section-shell'

/** Sök som egen sida: fältet får fokus direkt, träffarna som på hemmet. */
export function SearchSection({ platform, openAlbum, openSources }: SectionProps) {
  const { mt } = useMusicText()
  const sources = useSources()
  const gate = useTvTextGate(platform === 'tv', 'search')
  const [query, setQuery] = useState('')
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const t = setTimeout(() => setDebounced(query.trim()), 300)
    return () => clearTimeout(t)
  }, [query])
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const results = useAsync(async () => {
    if (!debounced) return null
    const per = await Promise.allSettled(sources.map((s) => withSourceDeadline(clientFor(s).search(debounced, 30))))
    const ok = per.filter((p): p is PromiseFulfilledResult<{ albums: Album[]; tracks: Track[] }> => p.status === 'fulfilled').map((p) => p.value)
    const firstError = per.find((p): p is PromiseRejectedResult => p.status === 'rejected')
    return { albums: interleave(ok.map((r) => r.albums)), tracks: interleave(ok.map((r) => r.tracks)), failed: ok.length === 0 && firstError ? (firstError.reason as unknown) : null }
  }, [debounced, key])
  const phone = platform === 'phone'
  if (sources.length === 0) return <SectionPage id="search" title={mt('navSearch')} platform={platform}><NoSourcesCard platform={platform} openSources={openSources} /></SectionPage>
  return (
    <SectionPage id="search" title={mt('navSearch')} platform={platform}>
      <input
        data-testid="music-search"
        data-f=""
        data-init=""
        autoFocus={platform !== 'tv'}
        {...gate}
        type="search"
        value={query}
        placeholder={mt('search')}
        onChange={(e) => setQuery(e.target.value)}
        style={{ width: '100%', maxWidth: 720, height: tvSize(platform, 48, 40, 64), boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: platform === 'desktop' ? '0 18px' : '0 24px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit' }}
      />
      {debounced ? (
        results.data?.failed
          ? <ErrorCard error={results.data.failed} phone={phone} openSources={openSources} retry={results.reload} />
          : <SearchResults results={results.data ?? null} loading={results.loading} phone={phone} coverSize={tvSize(platform, 140, 200, 220)} openAlbum={openAlbum} />
      ) : null}
    </SectionPage>
  )
}
