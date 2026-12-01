/** Under så här många sedda hos WeTrakr ser kontot nytt ut — då erbjuds Trakt-importen. */
export const IMPORT_THRESHOLD = 20
export const IMPORT_DISMISSED_KEY = 'wetrakr_import_dismissed'
/** WeTrakrs Inställningar → Data, där Trakt-importen finns. */
export const IMPORT_URL = 'https://wetrakr.com/settings/data'

/// "Ta med din Trakt-historik": WeTrakrs egen import på wetrakr.com ger
/// omtittningar, datum och betyg — API:t har ingen import. Visas bara när
/// Trakt är kopplat i Lumovi och WeTrakr-kontot är nästan tomt.
export function shouldOfferImport(v: { traktConnected: boolean; remoteWatchedCount: number | null; dismissed: boolean }): boolean {
  return v.traktConnected && !v.dismissed && v.remoteWatchedCount != null && v.remoteWatchedCount < IMPORT_THRESHOLD
}
