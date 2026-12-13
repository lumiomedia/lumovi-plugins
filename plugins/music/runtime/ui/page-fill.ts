import { createContext, useContext, useEffect, useState } from 'react'

/** Värdens ram (Live TV:s räls) skriver sin bredd här medan den står runt sidan. */
const FRAME_INSET_VAR = '--library-frame-inset'

function framedNow(): boolean {
  if (typeof document === 'undefined') return false
  return document.documentElement.style.getPropertyValue(FRAME_INSET_VAR) !== ''
}

/**
 * Står sidan i värdens ram? Ramen är värdens element och dess bredd en
 * inline-variabel på roten, så hooken läser dokumentet och lyssnar på rotens
 * `style` — samma mönster som tv-kit:ens useSceneBoxScale. Dold räls (TV:ns
 * "dölj sidomenyn") rapporterar 0 px och räknas fortfarande som ramad.
 */
export function useHostFrame(): boolean {
  const [framed, setFramed] = useState(framedNow)
  useEffect(() => {
    if (typeof MutationObserver === 'undefined') return
    const sync = () => setFramed(framedNow())
    sync()
    const observer = new MutationObserver(sync)
    observer.observe(document.documentElement, { attributes: true, attributeFilter: ['style'] })
    return () => observer.disconnect()
  }, [])
  return framed
}

/**
 * SIDAN FYLLER SKÄRMEN (TV, i ramen). Värdens sidlåda börjar 136 px ner, under
 * menyknappen; i ramat läge finns ingen menyknapp — rälsen är menyn — och
 * bandet blev tom yta i en annan ton (Jerry 2026-12-13). Sidan läggs då kant
 * i kant bredvid rälsen, som Live TV:s egen sida, och vyerna räknar sin luft
 * och sin centrering från skärmens överkant.
 */
export const PageFill = createContext(false)
export function usePageFill(): boolean {
  return useContext(PageFill)
}

export const PAGE_FILL_ATTR = 'data-music-fill'
export const PAGE_FILL_RULE = `[${PAGE_FILL_ATTR}="1"] { position: fixed !important; top: 0 !important; right: 0 !important; bottom: 0 !important; left: var(${FRAME_INSET_VAR}, 0px) !important; width: auto !important; height: auto !important; margin: 0 !important; }
/* Helskärmslagren (Spelas nu) står BREDVID rälsen: ramen ligger över sidan och skar annars av omslaget. */
[data-beside-rail="1"] { left: var(${FRAME_INSET_VAR}, 0px) !important; }`
