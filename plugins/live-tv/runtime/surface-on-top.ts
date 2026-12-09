import { isAndroidTauriEnv } from '@/lib/plugin-sdk'

/**
 * Rita Androids videoyta OVANPÅ webbvyn (true) eller under den (false).
 *
 * För minirutan: ovanpå behövs inga hål genom sidan — hålen fladdrade vid
 * rullning och raderna läckte in över videon (Jerry 2026-12-09). Tryck går
 * fortfarande till webbvyn; bara ritordningen byts.
 *
 * Kommandot finns i appen från 0.1.654 och kräver Android 11. Anropet går
 * rakt mot värdens väg, inte via SDK:t: pluginet bär sin egen SDK-kopia, och
 * en äldre app ska svara `false` här i stället för att sakna en export.
 * Bara `{supported:true}` räknas — en äldre app svarar inte med JSON alls.
 */
export async function setSurfaceOnTop(onTop: boolean): Promise<boolean> {
  if (!isAndroidTauriEnv) return false
  try {
    const res = await fetch('/api/native-player', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ cmd: 'setSurfaceOnTop', onTop }),
    })
    if (!res.ok) return false
    return ((await res.json()) as { supported?: boolean } | null)?.supported === true
  } catch {
    return false
  }
}
