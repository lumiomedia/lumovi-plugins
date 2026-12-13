'use client'

import * as hostSdk from '@/lib/plugin-sdk'

/**
 * Värdens externa spelare (VLC m.fl., app 2026-12-13). Läses dynamiskt så
 * pluginet bygger och kör mot äldre SDK:er — saknas den finns inget val.
 */
export function externalPlayerFn(): ((url: string) => Promise<void>) | null {
  const fn = (hostSdk as unknown as { openStreamInExternalPlayer?: unknown }).openStreamInExternalPlayer
  return typeof fn === 'function' ? (fn as (url: string) => Promise<void>) : null
}

export const externalPlayerAvailable = (): boolean => externalPlayerFn() !== null
