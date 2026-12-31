import type { CSSProperties } from 'react'

/**
 * Live-spelarens tokens (handoffen 2026-12-27, `tokens.css`). Pluginet ritar
 * med inline-stilar, så värdena bor här och inte i en CSS-fil. Färgerna är
 * desamma på alla ytor; måtten skiljer per yta.
 */
export const P2 = {
  // Omgång 2 (handoffen 2026-12-28, `tokens.ts`): korall i stället för blått, rosa live.
  text: '#F3F4F8',
  textSecondary: 'rgba(243, 244, 248, .78)',
  textDescription: 'rgba(243, 244, 248, .78)',
  textMuted: 'rgba(243, 244, 248, .7)',
  textMutedTv: 'rgba(243, 244, 248, .7)',
  /** Versala rubriker och tider i rutnätet. */
  textLabel: 'rgba(243, 244, 248, .62)',
  /** Kanalnummer. */
  textFaint: 'rgba(243, 244, 248, .5)',
  // Appens accentfärg: nu eller valt. Läses ur appens variabel (`--accent-500`, samma som
  // `TV.acc`) så att spelaren följer den accent man valt (Jerry på Mi Boxen 2026-12-28: "de
  // orangea markeringarna ska följa accent med"). Korall är reserven för en värd utan variabeln.
  accent: 'rgb(var(--accent-500, 244 132 95))',
  onAccent: '#15161C',
  /** Text på guidens fyllda knapp (Titta nu, Påminn mig): vit, läsbar på alla appens accentfärger (Jerry 2026-12-31). */
  onAccentButton: '#FFFFFF',
  accentText: 'color-mix(in srgb, rgb(var(--accent-500, 244 132 95)) 40%, #fff)',
  accentTextStrong: 'color-mix(in srgb, rgb(var(--accent-500, 244 132 95)) 62%, #fff)',
  // Rader och kort i paneler.
  card: 'rgba(252, 252, 255, .07)',
  cardLine: 'rgba(255, 255, 255, .07)',
  // Valt = det som spelas eller sänds nu.
  selected: 'rgb(var(--accent-500, 244 132 95) / 14%)',
  selectedLine: 'rgb(var(--accent-500, 244 132 95) / 45%)',
  selectedStrong: 'rgb(var(--accent-500, 244 132 95) / 24%)',
  selectedText: 'color-mix(in srgb, rgb(var(--accent-500, 244 132 95)) 62%, #fff)',
  // Fokus i listor och menyer: ljusare kort med korallram.
  focusCard: 'rgba(252, 252, 255, .16)',
  focusRingColor: 'rgb(var(--accent-500, 244 132 95))',
  focusGlow: '0 0 28px rgb(var(--accent-500, 244 132 95) / 40%)',
  // Fokus i knappraden: grå ruta.
  focus: 'rgba(252, 252, 255, .24)',
  /**
   * Knappen i fokus som glas utan oskärpa: skiftning uppifrån och en mjuk skugga under, ingen
   * kant (Jerry på Mi Boxen 2026-12-28, provat med och utan ram: "det var bättre, kör på detta").
   * Oskärpa går inte: videon ligger i ett lager som webbsidan inte når.
   */
  focusGlass: 'linear-gradient(180deg, rgba(255, 255, 255, .34), rgba(255, 255, 255, .14))',
  focusGlassShadow: '0 8px 22px rgba(0, 0, 0, .35)',
  onFocus: '#F3F4F8',
  onFocusSecondary: 'rgba(243, 244, 248, .78)',
  tooltipBg: '#1B1E26',
  tooltipLine: 'rgba(255, 255, 255, .16)',
  // Guidens rutnät.
  gridCell: 'rgba(252, 252, 255, .08)',
  gridCellLine: 'rgba(255, 255, 255, .08)',
  gridNow: 'rgb(var(--accent-500, 244 132 95) / 15%)',
  gridNowLine: 'rgb(var(--accent-500, 244 132 95) / 45%)',
  // Fokus i rutnätet: ljust glas med korallram, inte handoffens vita fyllning med mörk text
  // (Jerry på Mi Boxen 2026-12-28: "kan man ha nån form av glas på den"; samma val som för
  // knappraden 2026-12-27).
  gridFocus: 'rgba(252, 252, 255, .26)',
  onGridFocus: '#F3F4F8',
  onGridFocusSecondary: 'rgba(243, 244, 248, .82)',
  nowLine: 'rgb(var(--accent-500, 244 132 95) / 42%)',
  progress: 'rgb(var(--accent-500, 244 132 95))',
  progressOnFocus: 'rgb(var(--accent-500, 244 132 95))',
  progressRail: 'rgba(255, 255, 255, .16)',
  live: '#FB7185',
  liveText: '#FF9AA6',
  liveSoft: 'rgba(251, 113, 133, .2)',
  liveSoftText: '#FFD3DA',
  behind: '#FACC15',
  onBehind: '#15161C',
  behindText: '#FDE047',
  behindAhead: 'rgba(250, 204, 21, .36)',
  track: 'rgba(255, 255, 255, .2)',
  trackUncached: 'repeating-linear-gradient(135deg, rgba(255, 255, 255, .2) 0 3px, rgba(10, 13, 20, .7) 3px 7px)',
  rec: '#B4232F',
  recIcon: '#FF8A98',
  recButton: 'rgba(251, 113, 133, .22)',
  logoBg: '#F1F4F9',
  logoText: '#10151F',
  lineEdge: 'rgba(255, 255, 255, .16)',
  lineRow: 'rgba(255, 255, 255, .08)',
  lineButton: 'rgba(255, 255, 255, .22)',
  surfaceChip: 'rgba(255, 255, 255, .08)',
  surfaceTvButton: 'rgba(255, 255, 255, .1)',
  surfaceHover: 'rgba(255, 255, 255, .14)',
  surfaceOverVideo: 'rgba(8, 11, 18, .66)',
  /** Ytan under bilden på stående telefon: appens bakgrund, inte svart. */
  phoneBg: '#161A23',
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
    edgeX: 30, edgeBottom: 20, title: 34, channel: 16, meta: 16, time: 16,
    button: 46, buttonRadius: 10, icon: 22, trackH: 6, trackHScrub: 10, knob: 16, knobFocus: 16,
    panelW: 480, panelRadius: 16, rowH: 64, rowTitle: 15, rowSub: 13,
    guideH: '66%', guideRadius: 22, guideRowH: 96, guideTitle: 19, guideDesc: 15,
  },
  tv: {
    // Omgång 2: mindre text och knappar (handoffen 2026-12-28).
    // Kanalraden 26 och raden under titeln 24, inte handoffens 24/21: för smått från soffan (Jerry 2026-12-28).
    edgeX: 96, edgeBottom: 50, title: 46, channel: 26, meta: 24, time: 23,
    button: 62, buttonRadius: 12, icon: 30, trackH: 8, trackHScrub: 14, knob: 22, knobFocus: 32,
    panelW: 1044, panelRadius: 36, rowH: 100, rowTitle: 30, rowSub: 25,
    guideH: 750, guideRadius: 36, guideRowH: 120, guideTitle: 33, guideDesc: 26,
  },
  phone: {
    edgeX: 16, edgeBottom: 0, title: 23, channel: 14, meta: 14, time: 13,
    button: 44, buttonRadius: 10, icon: 24, trackH: 6, trackHScrub: 10, knob: 16, knobFocus: 16,
    panelW: 0, panelRadius: 0, rowH: 64, rowTitle: 15, rowSub: 13,
    guideH: 0, guideRadius: 0, guideRowH: 0, guideTitle: 16, guideDesc: 14,
  },
  phoneLandscape: {
    edgeX: 56, edgeBottom: 14, title: 21, channel: 13, meta: 13, time: 13,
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
 *
 * 2026-12-28, på Mi Boxen: fyllningen täcker 96 % och oskärpan är borta. Videon spelas i ett
 * eget lager under webbvyn, så `backdrop-filter` når aldrig bilden i apparna — den syntes bara
 * i webbläsaren, där glaset valdes. Utan oskärpa var 62 % för genomskinligt över ljus bild
 * (Jerry: "måste mörkas ner", provat 86 → 92 → 96 på boxen; "detta ska in på allt i live tv
 * playern"). Skiftningen och kanten står kvar.
 */
export function glassSurface(surface: P2Surface): CSSProperties {
  // Samma glas på alla ytor.
  void surface
  return { backgroundColor: 'rgba(8,10,16,0.96)', backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.10), rgba(255,255,255,0.03))', border: '1px solid rgba(255,255,255,0.20)', boxShadow: GLASS_SHADOW }
}
