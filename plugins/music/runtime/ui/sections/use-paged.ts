import { useCallback, useEffect, useRef, useState } from 'react'
import type { MusicSource } from '../../model'
import type { Page, PageCursor } from '../../library/catalog'

interface PagedState<T> { items: T[]; missing: string[]; more: boolean; cursor: PageCursor; loading: boolean }

/**
 * En lista som laddas en sida i taget ("Load more"). Byts källorna börjar den
 * om. Varje källa går från sin egen plats (`cursor`): en som inte svarade
 * frågas igen från samma ställe, en som är slut frågas inte mer. Hela listan
 * sorteras med `sort` så två källors sidor hamnar rätt sinsemellan.
 */
export function usePaged<T>(sources: MusicSource[], load: (sources: MusicSource[], cursor: PageCursor) => Promise<Page<T>>, sort: (a: T, b: T) => number) {
  const key = sources.map((s) => `${s.id}:${s.url}:${s.user}`).join('|')
  const [state, setState] = useState<PagedState<T>>({ items: [], missing: [], more: false, cursor: {}, loading: true })
  const gen = useRef(0)
  const fetchPage = useCallback((cursor: PageCursor, reset: boolean) => {
    const my = ++gen.current
    setState((s) => ({ ...(reset ? { items: [], missing: [], more: false, cursor: {} } : s), loading: true }))
    const asked = new Set(sources.filter((s) => cursor[s.id] !== 'done').map((s) => s.label))
    void load(sources, cursor).then((r) => {
      if (gen.current !== my) return
      setState((s) => {
        const items = [...(reset ? [] : s.items), ...r.items].sort(sort)
        // Källor som inte frågades nu (slut) behåller sin rad; de frågade får dagens svar.
        const kept = reset ? [] : s.missing.filter((label) => !asked.has(label))
        return { items, missing: [...new Set([...kept, ...r.missing])], more: r.more, cursor: r.next, loading: false }
      })
    }, () => { if (gen.current === my) setState((s) => ({ ...s, loading: false })) })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key])
  useEffect(() => { if (sources.length) fetchPage({}, true) }, [key]) // eslint-disable-line react-hooks/exhaustive-deps
  return { items: state.items, missing: state.missing, more: state.more, loading: state.loading, loadMore: () => { if (!state.loading) fetchPage(state.cursor, false) } }
}
