'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { LIVE_TV_GLOBAL_EPG_ID, getAllLiveTvEpgUrls, getLiveTvLists, onLiveTvListsChanged, EPG_REFRESHED_EVENT } from '../live-tv-data'
import { clearEpg, epgStatus, refreshEpg, waitForJob, type EpgStatus } from '../index-client'
import { guideFlagsFrom, setEpgGuideFlags, wasBusyEpgJob } from '../epg-guide-flags'
import { getTvSettings } from '../tv/tv-settings-store'

/**
 * Tablåns tillstånd — EN gång för hela ytan, inte per spellista. Delad mellan
 * skrivbordets `EpgStatusCard` (epg-sources-section.tsx) och TV-inställningarnas
 * EPG-flik, så de två ytorna aldrig kan visa olika siffror för samma butik.
 *
 * Butiken är GLOBAL (ett lager för alla list-id). Därför tar hooken INGA
 * argument, och därför ligger diagnostiken på skrivbordet ÖVER listkorten i
 * stället för i varje kort: renderad per lista blev det N statusläsningar av
 * samma sak och N "Hämta om EPG"-knappar som alla gjorde exakt samma globala
 * omhämtning — men med var sitt `refreshing`, så de andra knapparna såg
 * overksamma ut medan en av dem arbetade.
 *
 * VARNING till anroparen: `urls` är en NY array vid varje rendering (den
 * härleds ur listorna). Lägg den aldrig i en beroendelista — använd
 * `urls.join('|')` om något ska köras om när adresserna ändras, precis som
 * hooken själv gör internt.
 *
 * Fram till v2 höll pluginet en EGEN XMLTV-cache (`epg/cache.ts`) bara för att
 * kunna skriva "3 kanaler · 812 program" under varje adress: så länge
 * inställningarna var öppna laddade webviewn ner hela tablån en gång till,
 * parallellt med appens hämtning. Siffrorna kommer nu ur appens butik
 * (`/api/live-tv/epg/status`), som ändå är den vyerna får sin tablå ifrån.
 */
export function useEpgStatus(): {
  status: EpgStatus | null
  urls: string[]
  refreshing: boolean
  refresh: (opts?: { queue?: boolean }) => Promise<void>
  reload: () => Promise<void>
  clear: () => Promise<void>
} {
  const [status, setStatus] = useState<EpgStatus | null>(null)
  const [refreshing, setRefreshing] = useState(false)
  /**
   * In-flight-vakt i en ref, inte i `refreshing`: `refresh` är memoiserad och
   * skulle läsa ett inaktuellt `refreshing` ur sin stängning. Utan vakten
   * startade ett dubbeltryck (eller skrivbordskortet och TV-fliken samtidigt)
   * en ANDRA global XMLTV-hämtning över samma adresser.
   */
  const refreshingRef = useRef(false)
  const [lists, setLists] = useState(() => getLiveTvLists())
  const urls = getAllLiveTvEpgUrls(lists)
  const urlsKey = urls.join('|')

  const readStatus = useCallback(async (): Promise<EpgStatus | null> => {
    try {
      return await epgStatus(LIVE_TV_GLOBAL_EPG_ID)
    } catch {
      // Äldre app utan endpointen, eller ett övergående fel: resten av
      // inställningarna ska fortsätta fungera utan siffror.
      return null
    }
  }, [])

  // Adresserna redigeras i samma vy som läser det här; utan prenumerationen
  // visade hooken den uppsättning som råkade gälla vid monteringen.
  useEffect(() => onLiveTvListsChanged(() => setLists(getLiveTvLists())), [])

  // En bakgrundshämtning (live-tv-model.ts) som blir klar medan panelen är
  // öppen: läs om, annars står "aldrig hämtad" kvar fast tablån finns.
  useEffect(() => {
    const onRefreshed = () => { void readStatus().then((next) => setStatus(next)) }
    window.addEventListener(EPG_REFRESHED_EVENT, onRefreshed)
    return () => window.removeEventListener(EPG_REFRESHED_EVENT, onRefreshed)
  }, [readStatus])

  const reload = useCallback(async () => {
    setStatus(await readStatus())
  }, [readStatus])

  useEffect(() => {
    // Utan EPG-adresser finns ingen butik att fråga om — och blocket ritas
    // inte heller ut hos anroparen.
    if (urlsKey.length === 0) return
    let cancelled = false
    void readStatus().then((next) => { if (!cancelled) setStatus(next) })
    return () => { cancelled = true }
  }, [urlsKey, readStatus])

  // Ett nytt hämtval medan en hämtning pågår (`queue`): en till hämtning
  // när den är klar, så valet alltid kommer med. Ett vanligt andra tryck
  // startar däremot ingen andra hämtning.
  const againRef = useRef(false)
  const refresh = useCallback(async (opts?: { queue?: boolean }): Promise<void> => {
    if (refreshingRef.current) { if (opts?.queue === true) againRef.current = true; return }
    refreshingRef.current = true
    setRefreshing(true)
    // Lyckad hämtning: signalen nedan får hookens egen lyssnare att läsa om.
    let announced = false
    try {
      const current = getLiveTvLists()
      setLists(current)
      const sources = current.map((list) => list.source).filter((source): source is string => Boolean(source))
      const historyDays = getTvSettings().guideHistoryDays
      setEpgGuideFlags(guideFlagsFrom(getTvSettings()))
      const urls = getAllLiveTvEpgUrls(current)
      const job = await (historyDays > 0 ? refreshEpg(LIVE_TV_GLOBAL_EPG_ID, urls, sources, true, historyDays) : refreshEpg(LIVE_TV_GLOBAL_EPG_ID, urls, sources, true))
      await waitForJob(job)
      // Appen höll redan på (bakgrundshämtningen): den körde med de gamla
      // valen — en egen, tvingad hämtning till.
      if (wasBusyEpgJob(job)) {
        const again = await (historyDays > 0 ? refreshEpg(LIVE_TV_GLOBAL_EPG_ID, urls, sources, true, historyDays) : refreshEpg(LIVE_TV_GLOBAL_EPG_ID, urls, sources, true))
        await waitForJob(again)
      }
      // Samma signal som bakgrundshämtningen: guidens cache och övriga vyer
      // läser om (annars "ingen tablå" i upp till fem minuter).
      try { window.dispatchEvent(new Event(EPG_REFRESHED_EVENT)); announced = true } catch { /* ingen DOM */ }
    } catch {
      // Utfallet syns i statusen (failedAt / per-adress `error`), som läses om
      // oavsett.
    } finally {
      if (!announced) setStatus(await readStatus())
      refreshingRef.current = false
      setRefreshing(false)
      if (againRef.current) { againRef.current = false; void refresh({ queue: true }) }
    }
  }, [readStatus])

  // Rensa guidedata: appens butik bort, sedan en ny hämtning från noll.
  // En äldre app utan endpointen: hämtningen görs ändå (tvingad).
  const clear = useCallback(async () => {
    if (refreshingRef.current) return
    try { await clearEpg(LIVE_TV_GLOBAL_EPG_ID) } catch { /* äldre app */ }
    setStatus(null)
    await refresh()
  }, [refresh])

  return { status, urls, refreshing, refresh, reload, clear }
}
