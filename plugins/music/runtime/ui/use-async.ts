import { useCallback, useEffect, useRef, useState } from 'react'
import { cacheGet, cachePeek, cachePut } from '../library/disk-cache'
import { onSourceRecovered } from '../sources/deadline'

export interface AsyncState<T> {
  data?: T
  error?: unknown
  loading: boolean
  reload(): void
}

export interface AsyncOptions<T> {
  /** Nyckel i listcachen: senaste svaret visas direkt (också efter omstart) medan det hämtas på nytt. */
  cache?: string
  /** Falskt = svaret sparas inte (t.ex. när ingen källa svarade). */
  keep?: (data: T) => boolean
}

/** Ladda när `deps` ändras; ett senare svar vinner alltid över ett äldre. */
export function useAsync<T>(fn: () => Promise<T>, deps: readonly unknown[], opts: AsyncOptions<T> = {}): AsyncState<T> {
  const cacheKey = opts.cache
  const [state, setState] = useState<{ data?: T; error?: unknown; loading: boolean; from?: string }>(() => ({ loading: true, data: cacheKey ? cachePeek<T>(cacheKey) : undefined, from: cacheKey }))
  const [tick, setTick] = useState(0)
  const fnRef = useRef(fn)
  fnRef.current = fn
  const keepRef = useRef(opts.keep)
  keepRef.current = opts.keep
  useEffect(() => {
    let live = true
    let answered = false
    // Ny nyckel (andra källor): det gamla svaret hör inte hit; cachens tar över om den finns.
    setState((s) => ({ ...(cacheKey && s.from !== cacheKey ? { data: cachePeek<T>(cacheKey), from: cacheKey } : s), loading: true, error: undefined }))
    if (cacheKey && cachePeek<T>(cacheKey) === undefined) {
      void cacheGet<T>(cacheKey).then((v) => { if (live && !answered && v !== null) setState((s) => (s.data === undefined ? { ...s, data: v } : s)) })
    }
    fnRef.current().then(
      (data) => {
        answered = true
        if (cacheKey && (keepRef.current ? keepRef.current(data) : true)) cachePut(cacheKey, data)
        if (live) setState({ data, loading: false, from: cacheKey })
      },
      (error: unknown) => { answered = true; if (live) setState((s) => ({ data: cacheKey ? s.data : undefined, error, loading: false, from: cacheKey })) },
    )
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [...deps, tick])
  const reload = useCallback(() => setTick((n) => n + 1), [])
  return { data: state.data, error: state.error, loading: state.loading, reload }
}

/**
 * Visar vyn "Can't reach the server"? Då laddar den om så fort en källa som var
 * nere svarar igen, i stället för att stå kvar med felet (Jerry 2026-12-19).
 */
export function useReloadOnRecover(failed: boolean, reload: () => void): void {
  const reloadRef = useRef(reload)
  reloadRef.current = reload
  useEffect(() => (failed ? onSourceRecovered(() => reloadRef.current()) : undefined), [failed])
}
