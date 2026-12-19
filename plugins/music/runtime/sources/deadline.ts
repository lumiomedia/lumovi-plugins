import { SourceError, type MusicSource } from '../model'

/**
 * Hur länge hem, mixar och räkning väntar på EN källa. En server som är
 * avstängd eller har bytt adress svarar inte alls — anslutningen hänger tills
 * nätverket ger upp (15 s+), och då stod hela musikhemmet tomt (Jerry
 * 2026-12-14, Emby på en gammal IP). Källor i hemnätet svarar på under en
 * sekund; den som inte hunnit hoppas över, resten visas.
 *
 * KÄLLANS HÄLSA (Jerry 2026-12-16: "tar ett par sekunder … söken väldigt
 * långsam"). Med en död källa väntade VARJE sida, sökning och sidbyte hela
 * gränsen. Nu minns vi att källan inte svarade: nästa fråga till den faller
 * direkt (frågan går ändå iväg i bakgrunden, och första svaret gör källan
 * frisk igen). Och har en annan källa redan svarat får de tysta bara en kort
 * frist till (`settleSources`).
 */
const SOURCE_DEADLINE_MS = 5000
const SOURCE_GRACE_MS = 1500
/*
  STARTEN ÄR SEG (Jerry 2026-12-19: "tar lång tid att ladda in biblioteket när man startat
  appen … Can't reach the server"). Medan appen startar tar varje plugin processorn, och
  första frågan till servern hann inte inom 5 s: källan märktes som nere och varje vy sa
  "Can't reach" fast servern var uppe. Första minuten får en källa därför 15 s.
*/
const COLD_START_MS = 60_000
const COLD_DEADLINE_MS = 15_000
let startedAt: number = Date.now()
let deadlineMs: number | null = null
let graceMs: number | null = null
const down = new Set<string>()
const recoveredListeners = new Set<() => void>()

export function _setSourceDeadlineForTest(ms: number | null, grace: number | null = null): void { deadlineMs = ms; graceMs = grace }
export function _resetSourceHealthForTest(): void { down.clear(); healthVersion += 1 }
/** Flytta "starten" i test (null = nu). */
export function _setSourceClockForTest(start: number | null): void { startedAt = start ?? Date.now() }
export function isSourceDown(sourceId: string): boolean { return down.has(sourceId) }

/** Gränsen för en fråga just nu: längre första minuten efter start. */
export function sourceDeadlineMs(now: number = Date.now()): number {
  return now - startedAt < COLD_START_MS ? COLD_DEADLINE_MS : SOURCE_DEADLINE_MS
}

/**
 * En källa som var nere har svarat igen. Vyer som visar "Can't reach" laddar då
 * om av sig själva (Jerry 2026-12-19: "säger att den ej når servern fast andra
 * vyer funkar").
 */
export function onSourceRecovered(cb: () => void): () => void {
  recoveredListeners.add(cb)
  return () => { recoveredListeners.delete(cb) }
}
/**
 * En källa gick ner eller kom tillbaka. Kort och omslag byter då till samma
 * album på en server som svarar (Jerry 2026-12-19: två servrar, jobbet onåbart
 * hemifrån — omslagen stod tomma och albumet sa "Can't reach the server").
 */
const healthListeners = new Set<() => void>()
let healthVersion = 0
export function onSourceHealth(cb: () => void): () => void {
  healthListeners.add(cb)
  return () => { healthListeners.delete(cb) }
}
/** Ett tal som byts varje gång någon källas hälsa ändras (för useSyncExternalStore). */
export function sourceHealthVersion(): number { return healthVersion }
function healthChanged(): void {
  healthVersion += 1
  for (const l of [...healthListeners]) l()
}
function markUp(sourceId: string): void {
  if (!down.delete(sourceId)) return
  for (const l of [...recoveredListeners]) l()
  healthChanged()
}
function markDown(sourceId: string): void {
  if (down.has(sourceId)) return
  down.add(sourceId)
  healthChanged()
}

const unreachable = () => new SourceError('unreachable', "Can't reach the music server")

export function withSourceDeadline<T>(work: Promise<T>, sourceId?: string, ownMs?: number): Promise<T> {
  const ms = ownMs ?? deadlineMs ?? sourceDeadlineMs()
  if (sourceId && down.has(sourceId)) {
    work.then(() => markUp(sourceId), () => {})
    return Promise.reject(unreachable())
  }
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      if (sourceId) { markDown(sourceId); work.then(() => markUp(sourceId), () => {}) }
      reject(unreachable())
    }, ms)
    work.then((v) => { clearTimeout(timer); resolve(v) }, (e: unknown) => { clearTimeout(timer); reject(e) })
  })
}

export type SourceOutcome<T> = { ok: true; value: T } | { ok: false; unsupported: boolean; error?: unknown }

/**
 * Fråga alla källor samtidigt. En källa utan metoden (`ask` ger undefined) är
 * "unsupported". När den första har svarat får resten `SOURCE_GRACE_MS` till;
 * de som fortfarande är tysta räknas som onåbara och sidan visar det som kom.
 */
/**
 * TÅLAMOD FÖR HELA LISTOR. Alla artister är EN fråga per källa över hela
 * biblioteket, och den tar flera sekunder på ett stort bibliotek. Med den
 * korta fristen klipptes varje källa så fort en liten källa hunnit svara:
 * sidan stod tom med "Couldn't reach" för servrar som spelade musik samtidigt
 * (Jerry 2026-12-17). En sådan fråga bär sin egen gräns och frist.
 */
export const PATIENT: SettleOptions = { deadlineMs: 20000, graceMs: 12000 }
export interface SettleOptions { deadlineMs?: number; graceMs?: number }

export function settleSources<T>(sources: MusicSource[], ask: (s: MusicSource) => Promise<T> | undefined, own: SettleOptions = {}): Promise<Array<SourceOutcome<T>>> {
  const grace = own.graceMs ?? graceMs ?? Math.min(SOURCE_GRACE_MS, deadlineMs ?? SOURCE_GRACE_MS)
  return new Promise((resolve) => {
    const out: Array<SourceOutcome<T> | undefined> = sources.map(() => undefined)
    let left = sources.length
    let graceTimer: ReturnType<typeof setTimeout> | null = null
    const works: Array<Promise<T> | undefined> = []
    const finish = () => { if (graceTimer) clearTimeout(graceTimer); resolve(out as Array<SourceOutcome<T>>) }
    const put = (i: number, o: SourceOutcome<T>) => {
      if (out[i]) return
      out[i] = o
      left -= 1
      if (left === 0) { finish(); return }
      if (o.ok && !graceTimer) {
        graceTimer = setTimeout(() => {
          sources.forEach((s, j) => {
            if (out[j]) return
            // Sen, inte nere: bara frågans hårda gräns (withSourceDeadline) räknar en källa som nere.
            // Förut märktes en stor källa som nere så fort en liten hunnit svara, och nästa sökning
            // hoppade över den direkt (Jerry 2026-12-17: "sök funkade en gång, men inte sen").
            put(j, { ok: false, unsupported: false, error: unreachable() })
          })
        }, grace)
      }
    }
    if (sources.length === 0) { resolve([]); return }
    sources.forEach((s, i) => {
      let work: Promise<T> | undefined
      try { work = ask(s) } catch (error) { works[i] = undefined; put(i, { ok: false, unsupported: false, error }); return }
      works[i] = work
      if (!work) { put(i, { ok: false, unsupported: true }); return }
      withSourceDeadline(work, s.id, own.deadlineMs).then((value) => put(i, { ok: true, value }), (error: unknown) => put(i, { ok: false, unsupported: false, error }))
    })
  })
}
