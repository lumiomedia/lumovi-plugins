import { LIST_CACHE_PREFIX } from './list-source'

/** Indexet över listcachens nycklar — frånkopplingen raderar allt det pekar på. */
export const LIST_INDEX_KEY = `${LIST_CACHE_PREFIX}index`
/** Kontot cachen hör till — ligger utanför indexet och överlever clear(). */
const ACCOUNT_KEY = `${LIST_CACHE_PREFIX}account`
const CAL_PREFIX = `${LIST_CACHE_PREFIX}cal_`
/** Kalendermånader som sparas; äldre faller bort (de visas sällan igen). */
const MAX_CAL = 12
/** Nycklar som taket aldrig tar: planen läses bara om vid nästa anslutningskoll. */
const PINNED = new Set([`${LIST_CACHE_PREFIX}plan`])
/** Hela cachen: en lista man klistrat in eller sett trenda en gång ska inte ligga kvar för alltid. */
const MAX_KEYS = 200

/// Listkällans och kalenderkällans cache. Nycklarna är dynamiska (en per
/// lista och månad), och appens lagring kan inte lista en profils nycklar —
/// därför minns cachen själv vad den skrivit, så att frånkopplingen kan radera
/// allt (WeTrakrs villkor: "delete on disconnect"). Indexet är i
/// skrivordning; de äldsta nycklarna raderas när taken nås, så cachen aldrig
/// växer tills lagringen tar slut (då slutar ALLA profilens inställningar sparas).
export function createListCache(store: {
  readJson<T>(key: string): T | null
  writeJson(key: string, value: unknown): void
}) {
  const index = () => store.readJson<string[]>(LIST_INDEX_KEY) ?? []
  /** Ökar vid clear(): ett svar som startade före frånkopplingen skrivs inte. */
  let generation = 0
  return {
    generation: () => generation,
    readJson<T>(key: string): T | null {
      return store.readJson<T>(key)
    },
    /** `gen`: generationen när hämtningen startade — en annan än nu släpps. */
    writeJson(key: string, value: unknown, gen?: number): void {
      if (!key.startsWith(LIST_CACHE_PREFIX) || key === LIST_INDEX_KEY) throw new Error(`listcachen skriver bara ${LIST_CACHE_PREFIX}*: ${key}`)
      if (gen !== undefined && gen !== generation) return
      store.writeJson(key, value)
      if (value === null) {
        const known = index()
        if (known.includes(key)) store.writeJson(LIST_INDEX_KEY, known.filter((k) => k !== key))
        return
      }
      let known = [...index().filter((k) => k !== key), key]
      const evict = (victim: string) => { store.writeJson(victim, null); known = known.filter((k) => k !== victim) }
      const cal = known.filter((k) => k.startsWith(CAL_PREFIX))
      for (const victim of cal.slice(0, Math.max(0, cal.length - MAX_CAL))) evict(victim)
      while (known.filter((k) => !PINNED.has(k)).length > MAX_KEYS) evict(known.find((k) => !PINNED.has(k))!)
      store.writeJson(LIST_INDEX_KEY, known)
    },
    clear(): void {
      generation += 1
      for (const key of index()) store.writeJson(key, null)
      store.writeJson(LIST_INDEX_KEY, null)
    },
    /**
     * Kontot som cachen hör till. Ett annat konto (inloggning efter utgången
     * session, utan frånkoppling däremellan) tömmer cachen: förra kontots
     * listor och rekommendationer ska aldrig visas för nästa. Svarar true när
     * cachen tömdes.
     */
    rememberAccount(accountKey: string): boolean {
      const previous = store.readJson<string>(ACCOUNT_KEY)
      if (previous === accountKey) return false
      const changed = previous != null
      if (changed) this.clear()
      store.writeJson(ACCOUNT_KEY, accountKey)
      return changed
    },
  }
}
