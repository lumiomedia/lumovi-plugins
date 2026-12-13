import { useSyncExternalStore } from 'react'

/**
 * Är musiksidan monterad just nu? Den globala mini-spelaren (global-mini.tsx)
 * kliver undan då — sidan har sin egen. En räknare, inte en flagga: en sida
 * som byts ut monterar den nya innan den gamla släpps.
 */
let mounted = 0
const listeners = new Set<() => void>()
const emit = () => { for (const l of [...listeners]) l() }

export function markMusicPageMounted(): () => void {
  mounted += 1
  emit()
  let done = false
  return () => { if (done) return; done = true; mounted -= 1; emit() }
}

function subscribe(cb: () => void): () => void {
  listeners.add(cb)
  return () => { listeners.delete(cb) }
}

export function useMusicPageOpen(): boolean {
  return useSyncExternalStore(subscribe, () => mounted > 0, () => false)
}
