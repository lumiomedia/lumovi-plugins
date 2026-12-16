import { useCallback, useEffect, useRef, useState } from 'react'
import type { MusicSource } from '../../model'
import type { Page, PageCursor } from '../../library/catalog'
import { cacheGet, cachePeek, cachePut } from '../../library/disk-cache'

interface PagedState<T> { items: T[]; missing: string[]; more: boolean; cursor: PageCursor; loading: boolean }

/**
 * En lista som laddas en sida i taget ("Load more"). Byts källorna börjar den
 * om. Varje källa går från sin egen plats (`cursor`): en som inte svarade
 * frågas igen från samma ställe, en som är slut frågas inte mer. Hela listan
 * sorteras med `sort` så två källors sidor hamnar rätt sinsemellan.
 */
export function usePaged<T>(sources: MusicSource[], load: (sources: MusicSource[], cursor: PageCursor) => Promise<Page<T>>, sort: (a: T, b: T) => number, /** Namn i listcachen: första sidan visas direkt vid nästa start. */ cacheName?: string) {
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const cacheKey = cacheName && sources.length ? `${cacheName}|${key}` : undefined
  // `stale`: raderna kommer ur cachen och byts mot serverns svar när det kommer.
  const [state, setState] = useState<PagedState<T> & { stale?: boolean }>(() => {
    const cached = cacheKey ? cachePeek<T[]>(cacheKey) : undefined
    return { items: cached ?? [], missing: [], more: false, cursor: {}, loading: true, stale: !!cached }
  })
  const gen = useRef(0)
  const fetchPage = useCallback((cursor: PageCursor, reset: boolean) => {
    const my = ++gen.current
    setState((s) => {
      if (!reset) return { ...s, loading: true }
      const cached = cacheKey ? cachePeek<T[]>(cacheKey) : undefined
      return { items: cached ?? [], missing: [], more: false, cursor: {}, loading: true, stale: !!cached }
    })
    if (reset && cacheKey && cachePeek<T[]>(cacheKey) === undefined) {
      void cacheGet<T[]>(cacheKey).then((v) => { if (gen.current === my && v) setState((s) => (s.loading && s.items.length === 0 ? { ...s, items: v, stale: true } : s)) })
    }
    const asked = new Set(sources.filter((s) => cursor[s.id] !== 'done').map((s) => s.label))
    void load(sources, cursor).then((r) => {
      if (gen.current !== my) return
      setState((s) => {
        // En sida där ingen källa svarade får inte tömma det cachen visar.
        if (reset && s.stale && r.items.length === 0 && r.missing.length > 0) return { ...s, missing: r.missing, more: r.more, cursor: r.next, loading: false }
        const items = [...(reset ? [] : s.items), ...r.items].sort(sort)
        if (reset && cacheKey && r.items.length > 0) cachePut(cacheKey, items)
        // Källor som inte frågades nu (slut) behåller sin rad; de frågade får dagens svar.
        const kept = reset ? [] : s.missing.filter((label) => !asked.has(label))
        // En "nästa sida" utan en enda ny rad betyder att bara tysta källor återstår: listan är slut tills källorna ändras.
        // Annars frågade rullmarkören (load-more.tsx) om och om igen efter en källa som aldrig svarar.
        return { items, missing: [...new Set([...kept, ...r.missing])], more: r.more && (reset || r.items.length > 0), cursor: r.next, loading: false, stale: false }
      })
    }, () => { if (gen.current === my) setState((s) => ({ ...s, loading: false })) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { if (sources.length) fetchPage({}, true) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { items: state.items, missing: state.missing, more: state.more, loading: state.loading, loadMore: () => { if (!state.loading) fetchPage(state.cursor, false) } }
}
