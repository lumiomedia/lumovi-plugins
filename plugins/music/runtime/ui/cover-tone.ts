import { useEffect, useState } from 'react'

/**
 * Omslagets dominanta färg för Spelas nu-bakgrunden. Kräver att servern
 * tillåter CORS på omslaget; annars är canvasen "smutsig" och vi faller
 * tillbaka på accentfärgen (null).
 */
export function useCoverTone(url: string | null): string | null {
  const [tone, setTone] = useState<string | null>(null)
  useEffect(() => {
    // Den förra tonen står kvar tills den nya är framräknad: nollad visades accentfärgen
    // (blå) ett ögonblick vid varje albumbyte i coverflow (Jerry 2026-12-17: "blixtrar till med blått").
    if (!url) { setTone(null); return }
    if (typeof Image === 'undefined' || typeof document === 'undefined') return
    let live = true
    const img = new Image()
    img.crossOrigin = 'anonymous'
    img.onload = () => {
      try {
        const c = document.createElement('canvas')
        c.width = 8; c.height = 8
        const ctx = c.getContext('2d')
        if (!ctx) return
        ctx.drawImage(img, 0, 0, 8, 8)
        const d = ctx.getImageData(0, 0, 8, 8).data
        let r = 0, g = 0, b = 0
        for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2] }
        const n = d.length / 4
        if (live) setTone(`rgb(${Math.round(r / n)}, ${Math.round(g / n)}, ${Math.round(b / n)})`)
      } catch { /* CORS: ingen pixelåtkomst */ }
    }
    img.src = url
    return () => { live = false }
  }, [url])
  return tone
}
