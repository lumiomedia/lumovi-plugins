'use client'

import * as hostSdk from '@/lib/plugin-sdk'

/**
 * GLÖMD PIN (2026-12-13). Profilens återställningsord bor i appen (app
 * acea9684); pluginet frågar bara "finns ett ord?" och "tar det här ordet
 * bort PIN:en?". Läses dynamiskt — äldre appar saknar funktionerna och då
 * visas inget "Glömt PIN?".
 */
type Host = {
  activeProfileHasRecoveryWord?: () => boolean
  resetActiveProfilePinWithRecoveryWord?: (word: string) => Promise<boolean>
}

/** Värdens funktion, eller undefined — även när en strikt modul-mock kastar på en okänd export. */
function hostFn<K extends keyof Host>(name: K): Host[K] | undefined {
  try {
    const fn = (hostSdk as unknown as Host)[name]
    return typeof fn === 'function' ? fn : undefined
  } catch {
    return undefined
  }
}

export function pinRecoveryAvailable(): boolean {
  const has = hostFn('activeProfileHasRecoveryWord')
  if (!has || !hostFn('resetActiveProfilePinWithRecoveryWord')) return false
  try { return has() } catch { return false }
}

export async function resetPinWithRecoveryWord(word: string): Promise<boolean> {
  const fn = hostFn('resetActiveProfilePinWithRecoveryWord')
  if (typeof fn !== 'function' || !word.trim()) return false
  try { return await fn(word) } catch { return false }
}
