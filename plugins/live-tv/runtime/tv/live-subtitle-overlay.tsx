'use client'

/**
 * Text på Android i Live TV. Media3-spelaren ligger på en rå SurfaceView utan
 * egen SubtitleView, så repliken (`cueText`) och bildtexterna (`cueImages`,
 * DVB/PGS) bärs till React och ritas här — samma uppdelning som appens
 * VOD-spelare. mpv ritar sin text själv och behöver inte det här.
 */
export interface LiveSubtitleOverlayProps {
  cueText?: string
  cueImages?: { src: string; x: number; y: number; w: number; h: number }[]
  /** Lyft texten när kontrollraden är framme, så den inte hamnar bakom den. */
  lifted?: boolean
}

export function LiveSubtitleOverlay({ cueText, cueImages, lifted = false }: LiveSubtitleOverlayProps) {
  const images = cueImages ?? []
  const text = cueText?.trim() ?? ''
  if (images.length === 0 && !text) return null
  return (
    <div data-testid="live-subtitles" aria-hidden="true" style={{ position: 'absolute', inset: 0, zIndex: 25, pointerEvents: 'none' }}>
      {images.map((img, i) => (
        <img key={i} src={img.src} alt="" style={{ position: 'absolute', left: `${img.x * 100}%`, top: `${img.y * 100}%`, width: `${img.w * 100}%`, height: `${img.h * 100}%` }} />
      ))}
      {text ? (
        <div style={{ position: 'absolute', left: '6%', right: '6%', bottom: lifted ? '30%' : '7%', display: 'flex', justifyContent: 'center', transition: 'bottom 200ms ease-out' }}>
          <span style={{ whiteSpace: 'pre-line', textAlign: 'center', fontSize: 'clamp(16px, 3.4vh, 40px)', lineHeight: 1.3, fontWeight: 600, color: '#fff', padding: '0.1em 0.45em', borderRadius: 6, background: 'rgba(0,0,0,0.55)', textShadow: '0 1px 3px rgba(0,0,0,0.9)' }}>{text}</span>
        </div>
      ) : null}
    </div>
  )
}
