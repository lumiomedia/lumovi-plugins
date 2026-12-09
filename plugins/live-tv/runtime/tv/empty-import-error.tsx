'use client'

import { useCallback, useState } from 'react'
import { getLiveTvLists, importList, type LiveTvList } from '../live-tv-data'
import { recordListImportOutcome } from '../list-import-flags'

/**
 * Spellistan finns men hämtningen föll (leverantören svarade med ett fel,
 * t.ex. efter en överföring till en server med spärrad IP). Tomvyn ska då
 * säga DET, inte "lägg till en spellista" — och låta en försöka igen.
 */
export function useFailedImport(): { list: LiveTvList; error: string; busy: boolean; retry: () => void } | null {
  const [, bump] = useState(0)
  const [busy, setBusy] = useState(false)
  const list = getLiveTvLists().find((entry) => Boolean(entry.lastImportError)) ?? null
  const retry = useCallback(() => {
    const target = getLiveTvLists().find((entry) => Boolean(entry.lastImportError))
    if (!target) return
    setBusy(true)
    void importList(target)
      .then((status) => recordListImportOutcome(target.id, status.state === 'error' ? status.error ?? 'import failed' : undefined))
      .catch((err: unknown) => recordListImportOutcome(target.id, err instanceof Error ? err.message : String(err)))
      .finally(() => { setBusy(false); bump((n) => n + 1) })
  }, [])
  if (!list || !list.lastImportError) return null
  return { list, error: list.lastImportError, busy, retry }
}
