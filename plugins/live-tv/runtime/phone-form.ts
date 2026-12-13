'use client'

import { normalizeMac } from './stalker-logins'
import type { PhoneValues } from '../../_shared/phone-form'

// Den generella delen (värdens /api/phone-form) delas med musiken.
export * from '../../_shared/phone-form'

/**
 * Telefonens svar på Lägg till-formuläret: M3U-adresser (en per rad), en
 * Xtream-inloggning och/eller en Stalker-portal (adress + giltig MAC).
 */
export function playlistFromPhone(values: PhoneValues): {
  urls: string[]
  xtream: { server: string; username: string; password: string } | null
  stalker: { portal: string; mac: string } | null
} {
  const urls = (values.m3u ?? '').split(/\r?\n/).map((s) => s.trim()).filter((s) => /^https?:\/\//i.test(s))
  const server = (values.server ?? '').trim()
  const username = (values.username ?? '').trim()
  const password = (values.password ?? '').trim()
  const rawPortal = (values.portal ?? '').trim()
  // Fältet är text (telefonen vägrar en url utan schema): `host:8080/c/` får http://.
  const portal = rawPortal && !/^[a-z][a-z0-9+.-]*:\/\//i.test(rawPortal) ? `http://${rawPortal}` : rawPortal
  const mac = normalizeMac(values.mac ?? '')
  return {
    urls: [...new Set(urls)],
    xtream: server && username && password ? { server, username, password } : null,
    stalker: portal && mac ? { portal, mac } : null,
  }
}
