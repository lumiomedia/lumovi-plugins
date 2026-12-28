'use client'

/**
 * Live-spelarens ikoner (handoffen 2026-12-27 och omgång 2 2026-12-28, `ikoner/`). Banorna är
 * kopierade ur SVG-filerna; färgen ärvs från texten.
 */
interface IconDef { viewBox: string; d: string; filled: boolean; strokeWidth: number; text?: string }

const ICONS = {
  audioSubtitles: { viewBox: '0 0 24 24', d: 'M5 5h14a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2zM7 15h5M15 15h2M7 11.5h2M12 11.5h5', filled: false, strokeWidth: 1.6 },
  back30: { viewBox: '0 0 60 60', d: 'M18.5 24.5a13 13 0 1 0 11.5-6.5h-5M28.5 13.5L24 18l4.5 4.5', filled: false, strokeWidth: 2.4, text: '30' },
  bell: { viewBox: '0 0 24 24', d: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15zM10 21h4', filled: false, strokeWidth: 1.6 },
  add: { viewBox: '0 0 24 24', d: 'M12 5v14M5 12h14', filled: false, strokeWidth: 1.6 },
  // Påminnelse satt: fylld klocka (omgång 2).
  bellFilled: { viewBox: '0 0 24 24', d: 'M6 16.5V11a6 6 0 1 1 12 0v5.5l1.5 1.5h-15zM10 20.2h4v1.6h-4z', filled: true, strokeWidth: 0 },
  channels: { viewBox: '0 0 24 24', d: 'M4 8h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1zM8 3.5L12 8l4-4.5', filled: false, strokeWidth: 1.6 },
  check: { viewBox: '0 0 24 24', d: 'M5 12.5l4.5 4.5L19 7.5', filled: false, strokeWidth: 1.6 },
  close: { viewBox: '0 0 24 24', d: 'M6 6l12 12M18 6L6 18', filled: false, strokeWidth: 1.6 },
  details: { viewBox: '0 0 24 24', d: 'M12 3.5a8.5 8.5 0 1 0 0 17a8.5 8.5 0 1 0 0-17zM12 11v5.5M12 7.8h.01', filled: false, strokeWidth: 1.6 },
  exitFullscreen: { viewBox: '0 0 24 24', d: 'M9 4v5H4M15 4v5h5M20 15h-5v5M4 15h5v5', filled: false, strokeWidth: 1.6 },
  favourite: { viewBox: '0 0 24 24', d: 'M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.400-7.5 10-7.5 10z', filled: false, strokeWidth: 1.6 },
  favouriteOn: { viewBox: '0 0 24 24', d: 'M12 20s-7.5-4.6-7.5-10A4.2 4.2 0 0 1 12 7.4 4.2 4.2 0 0 1 19.5 10c0 5.400-7.5 10-7.5 10z', filled: true, strokeWidth: 0 },
  forward30: { viewBox: '0 0 60 60', d: 'M41.5 24.5a13 13 0 1 1-11.5-6.5h5M31.5 13.5L36 18l-4.5 4.5', filled: false, strokeWidth: 2.4, text: '30' },
  fullscreen: { viewBox: '0 0 24 24', d: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5', filled: false, strokeWidth: 1.6 },
  goLive: { viewBox: '0 0 24 24', d: 'M5 5l9 7-9 7zM16 5h3v14h-3z', filled: true, strokeWidth: 0 },
  guide: { viewBox: '0 0 24 24', d: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM4 10.5h16M8 3.5v4M16 3.5v4M8 14h4M11 17h5', filled: false, strokeWidth: 1.6 },
  lock: { viewBox: '0 0 24 24', d: 'M6 11h12v9H6zM8.5 11V8a3.5 3.5 0 0 1 7 0v3', filled: false, strokeWidth: 1.6 },
  matches: { viewBox: '0 0 24 24', d: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4v1a3 3 0 0 0 3 3M17 6h3v1a3 3 0 0 1-3 3M12 14v5M8 20h8', filled: false, strokeWidth: 1.6 },
  multiview: { viewBox: '0 0 24 24', d: 'M4.5 4.5h6v6h-6zM13.5 4.5h6v6h-6zM4.5 13.5h6v6h-6zM13.5 13.5h6v6h-6z', filled: false, strokeWidth: 1.6 },
  pause: { viewBox: '0 0 24 24', d: 'M7 5h3.5v14H7zM13.5 5H17v14h-3.5z', filled: true, strokeWidth: 0 },
  pictureFormat: { viewBox: '0 0 24 24', d: 'M4 6h16a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1zM7 12V9.5h2.5M17 12v2.5h-2.5', filled: false, strokeWidth: 1.6 },
  play: { viewBox: '0 0 24 24', d: 'M7 4.5l13 7.5-13 7.5z', filled: true, strokeWidth: 0 },
  record: { viewBox: '0 0 24 24', d: 'M12 5.5a6.5 6.5 0 1 0 0 13a6.5 6.5 0 1 0 0-13z', filled: false, strokeWidth: 1.6 },
  screenOff: { viewBox: '0 0 24 24', d: 'M12 4v7M7.5 6.8a7 7 0 1 0 9 0', filled: false, strokeWidth: 1.6 },
  sleep: { viewBox: '0 0 24 24', d: 'M20 14.5A8.5 8.5 0 1 1 9.5 4a7 7 0 0 0 10.5 10.5z', filled: false, strokeWidth: 1.6 },
  source: { viewBox: '0 0 24 24', d: 'M12 4l9 4.5-9 4.5-9-4.5zM3 13l9 4.5 9-4.5', filled: false, strokeWidth: 1.6 },
  statistics: { viewBox: '0 0 24 24', d: 'M5 19V11M12 19V5M19 19v-6', filled: false, strokeWidth: 1.6 },
  unlock: { viewBox: '0 0 24 24', d: 'M6 11h12v9H6zM8.5 11V7a3.5 3.5 0 0 1 6.8-1.2', filled: false, strokeWidth: 1.6 },
  volume: { viewBox: '0 0 24 24', d: 'M11 5L6.5 9H3v6h3.5l4.5 4zM15 9a4.2 4.2 0 0 1 0 6M17.8 6.2a8 8 0 0 1 0 11.6', filled: false, strokeWidth: 1.6 },
  volumeOff: { viewBox: '0 0 24 24', d: 'M11 5L6.5 9H3v6h3.5l4.5 4zM16 9.5l5 5M21 9.5l-5 5', filled: false, strokeWidth: 1.6 },
  // Inte i handoffen: Mer (tre punkter), för det som saknar egen knapp.
  more: { viewBox: '0 0 24 24', d: 'M6 12h.01M12 12h.01M18 12h.01', filled: false, strokeWidth: 3 },
} satisfies Record<string, IconDef>

export type P2IconName = keyof typeof ICONS
export const P2_ICON_NAMES = Object.keys(ICONS) as readonly P2IconName[]

export function P2Icon({ name, size }: { name: P2IconName; size: number }) {
  const icon: IconDef = ICONS[name]
  const stroked = { fill: 'none', stroke: 'currentColor', strokeWidth: icon.strokeWidth, strokeLinecap: 'round', strokeLinejoin: 'round' } as const
  return (
    <svg width={size} height={size} viewBox={icon.viewBox} aria-hidden="true" style={{ flexShrink: 0, display: 'block' }} {...(icon.filled ? { fill: 'currentColor' } : stroked)}>
      <path d={icon.d} />
      {icon.text ? <text x="30" y="35.4" textAnchor="middle" fontSize="11.5" fontWeight="700" fill="currentColor" stroke="none">{icon.text}</text> : null}
    </svg>
  )
}
