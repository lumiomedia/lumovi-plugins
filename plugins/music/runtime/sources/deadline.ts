import { SourceError } from '../model'

/**
 * Hur länge hem, mixar och räkning väntar på EN källa. En server som är
 * avstängd eller har bytt adress svarar inte alls — anslutningen hänger tills
 * nätverket ger upp (15 s+), och då stod hela musikhemmet tomt (Jerry
 * 2026-12-14, Emby på en gammal IP). Källor i hemnätet svarar på under en
 * sekund; den som inte hunnit hoppas över, resten visas.
 */
const SOURCE_DEADLINE_MS = 5000
let deadlineMs: number | null = null

export function _setSourceDeadlineForTest(ms: number | null): void { deadlineMs = ms }

export function withSourceDeadline<T>(work: Promise<T>): Promise<T> {
  const ms = deadlineMs ?? SOURCE_DEADLINE_MS
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new SourceError('unreachable', "Can't reach the music server")), ms)
    work.then((v) => { clearTimeout(timer); resolve(v) }, (e: unknown) => { clearTimeout(timer); reject(e) })
  })
}
