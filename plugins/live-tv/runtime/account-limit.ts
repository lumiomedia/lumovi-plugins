'use client'

import { useEffect, useMemo, useState } from 'react'
import { fetchXtreamAccount, getXtreamLogins, type XtreamLogin } from './live-tv-data'

/**
 * KONTOTS ANSLUTNINGSGRÄNS I MULTIVYN (punkt 5). Ett Xtream-konto med
 * `max_connections 2` kastar ut den äldsta strömmen när en tredje öppnas — i
 * multivyn betydde det att rutorna slog ut varandra i en slinga. Rutor över
 * gränsen visas därför som stillbild med en förklaring i stället för att öppnas.
 *
 * Kanalerna bär inte vilken lista de kom ur, men en Xtream-ström har kontots
 * användarnamn i adressen (`{bas}/live/{användare}/{lösen}/{id}.ts`).
 */
export function loginIdForUrl(url: string, logins: Pick<XtreamLogin, 'id' | 'base' | 'username'>[]): string | null {
  for (const login of logins) {
    if (!login.base || !login.username) continue
    const base = login.base.replace(/\/+$/, '')
    if (!url.startsWith(`${base}/`)) continue
    const rest = url.slice(base.length + 1).split('/')
    const user = rest[0] === 'live' || rest[0] === 'timeshift' ? rest[1] : rest[0]
    if (user && decodeURIComponent(user) === login.username) return login.id
  }
  return null
}

export type AccountLimitFor = (url: string | null) => { loginId: string; max: number } | null

/**
 * Vilka rutor som ligger över sitt kontos gräns. Ljudrutan får sin plats
 * först (den är den man tittar på), sedan rutorna i ordning.
 */
export function blockedByAccount(urls: (string | null)[], audioIndex: number, limitFor: AccountLimitFor): boolean[] {
  const used = new Map<string, number>()
  const blocked = urls.map(() => false)
  const take = (i: number) => {
    const limit = limitFor(urls[i] ?? null)
    if (!limit) return
    const n = used.get(limit.loginId) ?? 0
    if (n >= limit.max) blocked[i] = true
    else used.set(limit.loginId, n + 1)
  }
  if (audioIndex >= 0 && audioIndex < urls.length) take(audioIndex)
  urls.forEach((_, i) => { if (i !== audioIndex) take(i) })
  return blocked
}

/**
 * Gränsen per inloggning, ur kontokortets cache (5 min) — inget extra anrop
 * när inställningarna redan frågat, och bara för konton som rutorna faktiskt
 * använder. Konton som inte svarar eller inte anger någon gräns begränsas inte.
 */
export function useAccountLimits(urls: (string | null)[]): AccountLimitFor {
  const logins = useMemo(() => getXtreamLogins(), [])
  const usedIds = useMemo(() => {
    const ids = new Set<string>()
    for (const url of urls) { const id = url ? loginIdForUrl(url, logins) : null; if (id) ids.add(id) }
    return [...ids].sort().join(',')
  }, [urls, logins])
  const [max, setMax] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    for (const login of logins) {
      if (!usedIds.split(',').includes(login.id)) continue
      void fetchXtreamAccount(login)
        .then((account) => {
          const n = account.maxConnections
          if (live && typeof n === 'number' && n > 0) setMax((prev) => (prev[login.id] === n ? prev : { ...prev, [login.id]: n }))
        })
        .catch(() => {})
    }
    return () => { live = false }
  }, [logins, usedIds])
  return useMemo<AccountLimitFor>(() => (url) => {
    if (!url) return null
    const id = loginIdForUrl(url, logins)
    return id && max[id] ? { loginId: id, max: max[id] } : null
  }, [logins, max])
}
