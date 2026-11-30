import { LIST_CACHE_PREFIX } from './list-source'

/** Indexet över listcachens nycklar — frånkopplingen raderar allt det pekar på. */
export const LIST_INDEX_KEY = `${LIST_CACHE_PREFIX}index`

/// Listkällans och kalenderkällans cache. Nycklarna är dynamiska (en per
/// lista och fönster), och appens lagring kan inte lista en profils nycklar —
/// därför minns cachen själv vad den skrivit, så att frånkopplingen kan radera
/// allt (WeTrakrs villkor: "delete on disconnect").
export function createListCache(store: {
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
}) {
  const index = () => store.readJson<string[]>(LIST_INDEX_KEY) ?? []
  return {
    readJson<T>(key: string): T | null {
      return store.readJson<T>(key)
    },
    writeJson(key: string, value: unknown): void {
      if (!key.startsWith(LIST_CACHE_PREFIX) || key === LIST_INDEX_KEY) throw new Error(`listcachen skriver bara ${LIST_CACHE_PREFIX}*: ${key}`)
      store.writeJson(key, value)
      const known = index()
      if (value !== null && !known.includes(key)) store.writeJson(LIST_INDEX_KEY, [...known, key])
    },
    clear(): void {
      for (const key of index()) store.writeJson(key, null)
      store.writeJson(LIST_INDEX_KEY, null)
    },
  }
}
