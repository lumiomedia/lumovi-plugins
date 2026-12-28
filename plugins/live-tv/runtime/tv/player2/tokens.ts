import type { CSSProperties } from 'react'

/**
 * Live-spelarens tokens (handoffen 2026-12-27, `tokens.css`). Pluginet ritar
 * med inline-stilar, så värdena bor här och inte i en CSS-fil. Färgerna är
 * desamma på alla ytor; måtten skiljer per yta.
 */
export const P2 = {
  text: '#F4F6FA',
  textSecondary: '#C3CBD9',
  textDescription: '#C9D0DD',
  textMuted: '#A9B2C3',
  textMutedTv: '#B4BDCC',
  // Valt = det som spelas eller är på.
  selected: '#12284F',
  selectedStrong: '#1B3A70',
  selectedText: '#8DB8FF',
  // Fokus = där fjärrkontrollen står. Ljust glas, inte handoffens vita fyllning (Jerry
  // 2026-12-27: "hellre nån form av glas så man följer appens tema"). Samma yta som
  // appens valda glaschip (.tv-glass-active).
  focus: 'rgba(252, 252, 255, 0.22)',
  onFocus: '#FFFFFF',
  onFocusSecondary: '#E3E8F0',
  progress: '#4B8DF8',
  progressOnFocus: '#4B8DF8',
  progressRail: 'rgba(255, 255, 255, .16)',
  live: '#EF4444',
  liveText: '#FF9A9A',
  behind: '#FACC15',
  onBehind: '#161200',
  behindText: '#FDE047',
  behindAhead: 'rgba(250, 204, 21, .38)',
  track: 'rgba(255, 255, 255, .2)',
  trackUncached: 'repeating-linear-gradient(135deg, rgba(255, 255, 255, .2) 0 3px, rgba(10, 13, 20, .7) 3px 7px)',
  rec: '#C81E1E',
  recIcon: '#FF8A8A',
  recButton: 'rgba(239, 68, 68, .22)',
  logoBg: '#F1F4F9',
  logoText: '#10151F',
  lineEdge: 'rgba(255, 255, 255, .16)',
  lineRow: 'rgba(255, 255, 255, .08)',
  lineButton: 'rgba(255, 255, 255, .22)',
  surfaceChip: 'rgba(255, 255, 255, .08)',
  surfaceTvButton: 'rgba(255, 255, 255, .1)',
  surfaceHover: 'rgba(255, 255, 255, .14)',
  surfaceOverVideo: 'rgba(8, 11, 18, .66)',
} as const

export type P2Surface = 'tv' | 'desktop' | 'phone' | 'phoneLandscape'

export interface P2Sizes {
  edgeX: number; edgeBottom: number
  title: number; channel: number; meta: number; time: number
  button: number; buttonRadius: number; icon: number
  trackH: number; trackHScrub: number; knob: number; knobFocus: number
  panelW: number; panelRadius: number; rowH: number; rowTitle: number; rowSub: number
  guideH: number | string; guideRadius: number; guideRowH: number; guideTitle: number; guideDesc: number
}

/** Mått per yta. TV är ritad i 1920 × 1080 och scenen är just det, så talen gäller som de står. */
export const P2_SIZE: Record<P2Surface, P2Sizes> = {
  desktop: {
    edgeX: 28, edgeBottom: 16, title: 32, channel: 14, meta: 14, time: 15,
    button: 44, buttonRadius: 10, icon: 24, trackH: 6, trackHScrub: 10, knob: 16, knobFocus: 16,
    panelW: 480, panelRadius: 16, rowH: 64, rowTitle: 15, rowSub: 13,
    guideH: '66%', guideRadius: 22, guideRowH: 96, guideTitle: 19, guideDesc: 15,
  },
  tv: {
    // Titeln 48, inte handoffens 60: den tog för mycket plats på Mi Boxen (Jerry 2026-12-27).
    edgeX: 96, edgeBottom: 56, title: 48, channel: 28, meta: 27, time: 27,
    // Knapparna 64 med ikon 30, inte handoffens 80/40: de var för stora på Mi Boxen (Jerry 2026-12-27).
    button: 64, buttonRadius: 14, icon: 30, trackH: 10, trackHScrub: 16, knob: 26, knobFocus: 40,
    panelW: 1044, panelRadius: 36, rowH: 100, rowTitle: 30, rowSub: 25,
    guideH: 750, guideRadius: 36, guideRowH: 120, guideTitle: 33, guideDesc: 26,
  },
  phone: {
    edgeX: 16, edgeBottom: 0, title: 25, channel: 14, meta: 14, time: 13,
    button: 44, buttonRadius: 10, icon: 24, trackH: 6, trackHScrub: 10, knob: 16, knobFocus: 16,
    panelW: 0, panelRadius: 0, rowH: 64, rowTitle: 15, rowSub: 13,
    guideH: 0, guideRadius: 0, guideRowH: 0, guideTitle: 16, guideDesc: 14,
  },
  phoneLandscape: {
    edgeX: 56, edgeBottom: 18, title: 22, channel: 13, meta: 13, time: 13,
    button: 44, buttonRadius: 10, icon: 23, trackH: 6, trackHScrub: 10, knob: 16, knobFocus: 16,
    panelW: 430, panelRadius: 20, rowH: 56, rowTitle: 15, rowSub: 13,
    guideH: 346, guideRadius: 22, guideRowH: 80, guideTitle: 16, guideDesc: 14,
  },
}

/** Toningen bakom kontrollerna: det enda stället där bilden tonas (texten ska gå att läsa på helvit bild). */
export const P2_SCRIM: Record<P2Surface, string> = {
  desktop: 'linear-gradient(to top, rgba(4,6,10,.97) 0, rgba(4,6,10,.92) 20%, rgba(4,6,10,.74) 31%, rgba(4,6,10,.3) 48%, rgba(4,6,10,.14) 66%, rgba(4,6,10,.14) 88%, rgba(4,6,10,.5) 100%)',
  tv: 'linear-gradient(to top, rgba(4,6,10,.97) 0, rgba(4,6,10,.92) 24%, rgba(4,6,10,.76) 37%, rgba(4,6,10,.28) 54%, rgba(4,6,10,.1) 70%)',
  phoneLandscape: 'linear-gradient(to top, rgba(4,6,10,.96) 0, rgba(4,6,10,.88) 26%, rgba(4,6,10,.7) 42%, rgba(4,6,10,.24) 62%, rgba(4,6,10,.2) 80%, rgba(4,6,10,.55) 100%)',
  phone: 'linear-gradient(to top, rgba(4,6,10,.88) 0, rgba(4,6,10,.4) 34%, rgba(4,6,10,.24) 70%, rgba(4,6,10,.55) 100%)',
}

/**
 * Ingen ring runt det som har fokus: glasbakgrunden räcker när man klickar sig runt
 * (Jerry på Mi Boxen 2026-12-27: "bättre utan border"). Värdet finns kvar som ETT
 * ställe att ändra om ringen ska tillbaka.
 */
export const P2_FOCUS_RING = 'none'

const GLASS_SHADOW = 'inset 0 1px 0 rgba(255,255,255,.08), 0 24px 64px rgba(0,0,0,.55)'

/**
 * Glasytan för paneler, tablå, zappkort och bubblor: samma glas som telefonens
 * ark och kategorimeny (`mobile-sheet.tsx`, `group-filter-phone.tsx`) —
 * halvgenomskinlig fyllning med en skiftning uppifrån och oskärpa av det bakom
 * (Jerry 2026-12-28: "sidomenyn på mobil, den har snygga blur/glas-effekten").
 * Fyllningen är nästan svart i stället för arkens grå: Jerry jämförde båda samma
 * dag och valde den mörka ("denna mörkare glas är bättre").
 * Före det: mörkt glas `rgba(4,6,10,.76)` med blur 28, valt på Mi Boxen 2026-12-27.
 */
export function glassSurface(surface: P2Surface): CSSProperties {
  // Samma glas på alla ytor.
  void surface
  return { backgroundColor: 'rgba(12,14,20,0.62)', backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.10), rgba(255,255,255,0.03))', backdropFilter: 'blur(26px) saturate(150%)', WebkitBackdropFilter: 'blur(26px) saturate(150%)', border: '1px solid rgba(255,255,255,0.20)', boxShadow: GLASS_SHADOW }
}
