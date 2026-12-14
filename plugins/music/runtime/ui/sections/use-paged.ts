import { useCallback, useEffect, useRef, useState } from 'react'
import type { MusicSource } from '../../model'
import type { Page } from '../../library/catalog'

/**
 * En lista som laddas en sida i taget ("Load more"). Byts källorna börjar den
 * om. Sidorna läggs efter varandra, och hela listan sorteras med `sort` så två
 * källors sidor hamnar rätt sinsemellan.
 */
export function usePaged<T>(sources: MusicSource[], load: (sources: MusicSource[], page: number) => Promise<Page<T>>, sort: (a: T, b: T) => number) {
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const [state, setState] = useState<{ items: T[]; missing: string[]; more: boolean; page: number; loading: boolean }>({ items: [], missing: [], more: false, page: -1, loading: true })
  const gen = useRef(0)
  const fetchPage = useCallback((page: number, reset: boolean) => {
    const my = ++gen.current
    setState((s) => ({ ...(reset ? { items: [], missing: [], more: false, page: -1 } : s), loading: true }))
    void load(sources, page).then((r) => {
      if (gen.current !== my) return
      setState((s) => {
        const items = [...(reset ? [] : s.items), ...r.items].sort(sort)
        return { items, missing: [...new Set([...(reset ? [] : s.missing), ...r.missing])], more: r.more, page, loading: false }
      })
    }, () => { if (gen.current === my) setState((s) => ({ ...s, loading: false })) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { if (sources.length) fetchPage(0, true) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { ...state, loadMore: () => fetchPage(state.page + 1, false) }
}
