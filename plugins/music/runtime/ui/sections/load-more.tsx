import { useEffect, useRef } from 'react'
import { useMusicText } from '../../music-strings'
import type { Platform } from '../cover'
import { PillButton } from '../music-home'

/**
 * NÄSTA SIDA LADDAS NÄR MAN RULLAR NER (Jerry 2026-12-16: "gillar inte load
 * more på desktop. kan man ladda in när man scrollar ner?"). En osynlig
 * markör sist i listan ber om nästa sida redan 800 px innan den syns, så
 * raderna finns där när man kommer fram. Knappen står kvar på TV (fjärren
 * rullar genom att flytta fokus, och då är knappen ett tydligt stopp) och där
 * webbläsaren saknar IntersectionObserver.
 */
export function LoadMore({ platform, testId, more, loading, onMore }: { platform: Platform; testId: string; more: boolean; loading: boolean; onMore(): void }) {
  const { mt } = useMusicText()
  const ref = useRef<HTMLDivElement | null>(null)
  const live = useRef({ loading, onMore })
  live.current = { loading, onMore }
  const auto = platform !== 'tv' && typeof IntersectionObserver !== 'undefined'
  useEffect(() => {
    const el = ref.current
    if (!auto || !more || !el) return
    const io = new IntersectionObserver((entries) => {
      if (entries.some((e) => e.isIntersecting) && !live.current.loading) live.current.onMore()
    }, { rootMargin: '0px 0px 800px 0px' })
    io.observe(el)
    return () => io.disconnect()
    // `loading` med: när en sida kommit och markören fortfarande syns (kort lista, stor skärm) hämtas nästa direkt.
  }, [auto, more, loading])
  if (!more) return null
  if (auto) {
    return (
      <div ref={ref} data-testid={testId} data-music-auto-more="" aria-live="polite" style={{ alignSelf: 'center', minHeight: 24, fontSize: platform === 'phone' ? 14 : 13, color: 'rgba(243,244,248,0.55)' }}>
        {loading ? mt('loading') : ''}
      </div>
    )
  }
  return <PillButton platform={platform} testId={testId} onPress={onMore} style={{ alignSelf: 'center' }}>{loading ? mt('loading') : mt('loadMore')}</PillButton>
}
