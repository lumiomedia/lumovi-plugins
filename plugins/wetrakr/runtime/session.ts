export const SESSION_EXPIRED_KEY = 'wetrakr_session_expired'

/// Skiljer "anslut igen" från "aldrig ansluten". Tracker-kitet raderar token
/// när WeTrakr avvisar förnyelsen (utgången eller återkallad på wetrakr.com);
/// utan den här flaggan såg det ut som att man aldrig anslutit, och ingen fick
/// veta att scrobble och synk stannat. En uttrycklig frånkoppling sätter den inte.
export function createSessionWatch(storage: { get(key: string): string | null; set(key: string, value: string): void; remove(key: string): void }) {
  let explicit = false
  return {
    onTokenWritten(hasToken: boolean): void {
      if (hasToken) storage.remove(SESSION_EXPIRED_KEY)
      else if (!explicit) storage.set(SESSION_EXPIRED_KEY, '1')
    },
    async disconnecting(run: () => Promise<void>): Promise<void> {
      explicit = true
      try { await run() } finally { explicit = false }
      storage.remove(SESSION_EXPIRED_KEY)
    },
    expired: (): boolean => storage.get(SESSION_EXPIRED_KEY) === '1',
  }
}

/** Efter ett 401 som förnyelsen inte löste: finns token kvar var det tillfälligt (backoff), annars "anslut igen". */
export function connectionAfterAuthFailure<C extends string>(hasToken: boolean, current: C): C | 'bad-key' {
  return hasToken ? current : 'bad-key'
}
