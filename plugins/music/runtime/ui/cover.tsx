import { useState, type CSSProperties } from 'react'
import { TV } from '../../../_shared/tv-kit/tv-ui'
import { clientFor, listSources } from '../sources/source-store'

export type Platform = 'tv' | 'desktop' | 'phone'

/** m:ss, eller "–:–" när längden saknas. */
export function formatDuration(sec?: number): string {
  if (sec === undefined || !Number.isFinite(sec) || sec < 0) return '–:–'
  const s = Math.floor(sec)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function coverUrl(sourceId: string, coverId: string | undefined, size: number): string | null {
  if (!coverId) return null
  const src = listSources().find((s) => s.id === sourceId)
  return src ? clientFor(src).coverUrl(coverId, size) : null
}

function initials(title: string): string {
  return title.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase() ?? '').join('')
}

/** Omslag; randig platshållare med initialer när bild saknas eller inte laddar. */
export function Cover({ sourceId, coverId, title, size, radius = 14, style }: {
  sourceId: string
  coverId?: string
  title: string
  size: number
  radius?: number
  style?: CSSProperties
}) {
  const [failed, setFailed] = useState(false)
  // Begär dubbel upplösning (skärpa på TV och retina), max 1024.
  const src = failed ? null : coverUrl(sourceId, coverId, Math.min(1024, Math.round(size * 2)))
  const box: CSSProperties = { width: size, height: size, borderRadius: radius, overflow: 'hidden', flexShrink: 0, position: 'relative', ...style }
  if (src) {
    return (
      <div style={{ ...box, background: TV.s06 }}>
        <img src={src} alt="" loading="lazy" onError={() => setFailed(true)} style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }} />
      </div>
    )
  }
  return (
    <div
      data-testid="music-cover-placeholder"
      aria-hidden="true"
      style={{
        ...box,
        background: `repeating-linear-gradient(135deg, ${TV.s10} 0 10px, ${TV.s06} 10px 20px)`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        color: TV.dim,
        fontWeight: 600,
        fontSize: Math.max(12, Math.round(size / 5)),
        letterSpacing: '0.04em',
      }}
    >
      {initials(title)}
    </div>
  )
}
