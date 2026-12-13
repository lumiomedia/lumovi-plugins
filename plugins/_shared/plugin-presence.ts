import { useEffect, useState } from 'react'

/**
 * Plugin → plugin: "jag finns". SDK:n har ingen fråga om ett annat plugin är
 * installerat, och varje plugin bär sin egen SDK-kopia (inget delat
 * registertillstånd). Flaggan ligger därför på globalThis, som alla buntar
 * delar, och en händelse på window säger till när den sätts.
 *
 * Används av Live TV-railen för att visa Musik bara när Musik-pluginet är
 * laddat. Ett avinstallerat plugin registreras aldrig, så flaggan sätts inte.
 */
const EVENT = 'lumio-plugin-presence'

type PresenceGlobal = { __lumioPluginPresence?: Record<string, true> }

function table(): Record<string, true> {
  const g = globalThis as PresenceGlobal
  g.__lumioPluginPresence ??= {}
  return g.__lumioPluginPresence
}

export function announcePlugin(id: string): void {
  table()[id] = true
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(EVENT, { detail: { id } }))
}

export function isPluginPresent(id: string): boolean {
  return (globalThis as PresenceGlobal).__lumioPluginPresence?.[id] === true
}

export function usePluginPresent(id: string): boolean {
  const [present, setPresent] = useState(() => isPluginPresent(id))
  useEffect(() => {
    if (typeof window === 'undefined') return
    const sync = () => setPresent(isPluginPresent(id))
    sync()
    window.addEventListener(EVENT, sync)
    return () => window.removeEventListener(EVENT, sync)
  }, [id])
  return present
}
