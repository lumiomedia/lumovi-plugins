/**
 * LISTORNAS CACHE PÅ DISK (Jerry 2026-12-16: "tar ett par sekunder när man
 * startar appen. Borde vara bättre cachat"). Hemmet, första sidan album,
 * artisterna och låtarna sparas i webbläsarens IndexedDB, så sidan ritas
 * direkt vid start medan servern frågas på nytt i bakgrunden.
 *
 * Bara det som redan visats på skärmen (titlar, artister, omslags-id) — aldrig
 * adresser, lösenord eller strömlänkar. Inte i profilens lagring: det här är
 * en cache som får försvinna, och den ska inte synkas eller säkerhetskopieras.
 * Saknas IndexedDB (äldre TV-box, test) finns cachen bara inte.
 */
export interface CacheBackend { get(key: string): Promise<unknown>; put(key: string, value: unknown): Promise<void> }

const DB = 'lumio-music-cache'
const STORE = 'lists'
/** Större poster än så här sparas inte (en lista som vuxit orimligt). */
const MAX_CHARS = 600_000

function openDb(): Promise<IDBDatabase> | null {
  if (typeof indexedDB === 'undefined') return null
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1)
    req.onupgradeneeded = () => { req.result.createObjectStore(STORE) }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

let dbPromise: Promise<IDBDatabase> | null | undefined
const idb: CacheBackend = {
  async get(key) {
    if (dbPromise === undefined) dbPromise = openDb()
    if (!dbPromise) return null
    const db = await dbPromise
    return new Promise((resolve, reject) => {
      const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
      req.onsuccess = () => resolve(req.result ?? null)
      req.onerror = () => reject(req.error)
    })
  },
  async put(key, value) {
    if (dbPromise === undefined) dbPromise = openDb()
    if (!dbPromise) return
    const db = await dbPromise
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(value, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  },
}

let backend: CacheBackend = idb
/** Det som lästs eller skrivits i den här sessionen: nästa läsning är omedelbar. */
const memory = new Map<string, unknown>()

export function _setCacheBackendForTest(b: CacheBackend | null): void { backend = b ?? idb; memory.clear() }

/** Det som redan finns i minnet (synkront, för första ritningen). */
export function cachePeek<T>(key: string): T | undefined { return memory.get(key) as T | undefined }

export async function cacheGet<T>(key: string): Promise<T | null> {
  if (memory.has(key)) return memory.get(key) as T
  try {
    const raw = await backend.get(key)
    if (typeof raw !== 'string') return null
    const value = JSON.parse(raw) as T
    if (!memory.has(key)) memory.set(key, value)
    return memory.get(key) as T
  } catch { return null }
}

export function cachePut(key: string, value: unknown): void {
  memory.set(key, value)
  let raw: string
  try { raw = JSON.stringify(value) } catch { return }
  if (raw.length > MAX_CHARS) return
  void backend.put(key, raw).catch(() => { /* fullt eller stängt: minnet räcker sessionen ut */ })
}
