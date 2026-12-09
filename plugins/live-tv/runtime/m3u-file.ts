/**
 * M3U SOM FIL (Jerry 2026-12-09: "ladda upp m3u filer, inte bara urler").
 *
 * Appen sparar filen på enheten och ger den en egen adress,
 * `lumovi-file://<id>/<namn>`. Den adressen går sedan samma väg som en vanlig
 * M3U-länk: listposten, importen och den dagliga uppdateringen läser filen
 * igen. Filen finns bara på enheten den laddades upp på.
 *
 * En äldre app saknar vägen (app < 0.1.654) — då visas inte raden.
 */
const ENDPOINT = '/api/live-tv/m3u-file'
export const M3U_FILE_SCHEME = 'lumovi-file://'

let supported: Promise<boolean> | null = null

export function m3uFileUploadSupported(): Promise<boolean> {
  supported ??= fetch(ENDPOINT, { cache: 'no-store' })
    .then(async (res) => res.ok && ((await res.json()) as { supported?: unknown })?.supported === true)
    .catch(() => false)
  return supported
}

export function __resetM3uFileForTests(): void { supported = null }

export function isM3uFileUrl(url: string): boolean {
  return url.startsWith(M3U_FILE_SCHEME)
}

/** Filens namn utan ändelse — listans namn i stället för adressens id. */
export function m3uFileListName(url: string): string {
  const name = url.slice(M3U_FILE_SCHEME.length).split('/').slice(1).join('/')
  return name.replace(/\.(m3u8?|txt)$/i, '') || 'M3U'
}

/** Skickar filen till appen. Svarar med dess adress, eller appens felmeddelande. */
export async function uploadM3uFile(file: File): Promise<{ url: string } | { error: string }> {
  try {
    const res = await fetch(`${ENDPOINT}?name=${encodeURIComponent(file.name)}`, { method: 'POST', body: file })
    const body = (await res.json().catch(() => null)) as { url?: string; error?: string } | null
    if (res.ok && body?.url) return { url: body.url }
    return { error: body?.error ?? `HTTP ${res.status}` }
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) }
  }
}
