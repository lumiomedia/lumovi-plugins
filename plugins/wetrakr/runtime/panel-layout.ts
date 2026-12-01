import type { CSSProperties } from 'react'

/// Panelens tre ytor. Ren modul (inget DOM) så att valet går att testa.
///
/// - `tv`: fjärren. Fokusfälla (`data-panel-root`), stationer på varje knapp,
///   storlekar i rem så att TV-scenens skala och textstorleksvalet gäller.
/// - `sheet`: telefon. Ett ark från nederkanten i full bredd — tummen når det,
///   och det klipps inte av tangentbordet som en centrerad ruta gör.
/// - `dialog`: dator, som förut.

export type PanelLayout = 'tv' | 'sheet' | 'dialog'

/** Under den här bredden (css-px) blir panelen ett ark. Samma gräns som appens `sm`. */
export const SHEET_MAX_WIDTH = 640

export function panelLayout({ tv, viewportWidth }: { tv: boolean; viewportWidth: number }): PanelLayout {
  if (tv) return 'tv'
  return viewportWidth < SHEET_MAX_WIDTH ? 'sheet' : 'dialog'
}

/** Stationsattribut för appens fokusmotor — bara på TV. */
export function stationProps(layout: PanelLayout, options: { init?: boolean } = {}): Record<string, string> {
  if (layout !== 'tv') return {}
  return options.init ? { 'data-f': '', 'data-init': '' } : { 'data-f': '' }
}

/** Startfokus i betygsraden: ditt betyg, annars 1. */
export function initialRatingFocus(rating: number | null): number {
  return rating ?? 1
}

export function panelSheetStyle(layout: PanelLayout): { overlay: CSSProperties; box: CSSProperties } {
  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 2000,
    background: 'rgba(2,6,23,.6)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: layout === 'sheet' ? 'flex-end' : 'center',
    padding: layout === 'sheet' ? 0 : 16,
  }
  const base: CSSProperties = {
    overflowY: 'auto',
    background: '#0f1422',
    border: '1px solid rgba(255,255,255,.08)',
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  }
  if (layout === 'sheet') {
    return {
      overlay,
      box: {
        ...base,
        width: '100%',
        maxHeight: '88dvh',
        borderRadius: '18px 18px 0 0',
        borderBottom: 'none',
        padding: '18px 18px 0',
        paddingBottom: 'calc(18px + env(safe-area-inset-bottom, 0px))',
      },
    }
  }
  if (layout === 'tv') {
    return {
      overlay,
      box: { ...base, width: 'min(44rem, 100%)', maxHeight: '88vh', borderRadius: 22, padding: '1.75rem', gap: '1.25rem' },
    }
  }
  return { overlay, box: { ...base, width: 'min(520px, 100%)', maxHeight: '85vh', borderRadius: 18, padding: 20 } }
}

/**
 * Är tangenten Bakåt för panelen?
 *
 * Escape överallt. Backspace bara på TV (fjärrens Bakåt kan komma så) och
 * aldrig i ett textfält. Medan TV-tangentbordet är öppet står panelen åt
 * sidan: tangentbordet raderar med Backspace och stänger sig självt först.
 */
export function isPanelBackKey({ key, layout, keyboardOpen, inTextField }: {
  key: string
  layout: PanelLayout
  keyboardOpen: boolean
  inTextField: boolean
}): boolean {
  if (keyboardOpen) return false
  if (key === 'Escape') return true
  return key === 'Backspace' && layout === 'tv' && !inTextField
}

const ENGINE_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'])

/**
 * Får tangenten bubbla ut ur panelen?
 *
 * Panelen stoppar tangenttryck så att detaljsidan under inte reagerar. Men på
 * TV är det appens fokusmotor (en lyssnare på window) som flyttar fokus med
 * pilarna — stoppas de står fokus still på första knappen. Fällan
 * (`data-panel-root`) håller ändå pilarna inne i panelen.
 */
export function panelKeyReachesFocusEngine(layout: PanelLayout, key: string): boolean {
  return layout === 'tv' && ENGINE_KEYS.has(key)
}

/**
 * Kolumnens knappar fyller bredden på TV och telefon.
 *
 * Fokusmotorn minns vänsterkanten där en lodrät färd började och mäter varje
 * steg mot den (lib/tv-vertical-anchor.ts i appen). Startar färden på betyg 9,
 * långt till höger, vinner sedan den knapp som når längst åt höger — nedåt
 * hoppade över "Höstlistan" och "Visa anteckning". Lika breda knappar har
 * samma tvärled, och nedåt landar alltid på nästa. På telefon är en hel rad
 * dessutom lättare att träffa. Datorn behåller kompakta knappar.
 */
const columnAlign = (layout: PanelLayout) => (layout === 'dialog' ? 'flex-start' : 'stretch')

/** Växlingsknappen (favorit, listor, spoiler). */
export function toggleStyle(layout: PanelLayout, pressed: boolean, activeColor = 'rgba(255,255,255,.16)'): CSSProperties {
  return {
    alignSelf: columnAlign(layout),
    display: 'inline-flex',
    alignItems: 'center',
    gap: 8,
    borderRadius: 999,
    padding: layout === 'tv' ? '0.5rem 1rem' : layout === 'sheet' ? '10px 14px' : '6px 14px',
    fontSize: 'var(--st-body)',
    cursor: 'pointer',
    color: '#fff',
    border: '1px solid rgba(255,255,255,.14)',
    background: pressed ? activeColor : 'rgba(255,255,255,.05)',
    textAlign: 'left',
  }
}

/** Vanlig knapp. `compact`: i panelens rubrikrad (Stäng), aldrig utsträckt. */
export function pillStyle(layout: PanelLayout, accent = false, compact = false): CSSProperties {
  return {
    alignSelf: compact ? 'center' : columnAlign(layout),
    borderRadius: 999,
    padding: layout === 'tv' ? '0.55rem 1.1rem' : layout === 'sheet' ? '10px 16px' : '8px 14px',
    fontSize: 'var(--st-body)',
    fontWeight: 600,
    cursor: 'pointer',
    color: '#fff',
    border: accent ? 'none' : '1px solid rgba(255,255,255,.18)',
    background: accent ? 'var(--color-accent)' : 'transparent',
  }
}

/**
 * Vilken station fjärren ska stå på när den fokuserade försvann eller
 * inaktiverades (en skrivning pågår).
 *
 * `last` är var den stod och `stations` kandidaterna, i samma koordinater.
 * Lodrätt avstånd först; i en rad (samma överkant — betygen) avgör det
 * vågräta, så betyg 7 förblir 7. Vid lika lodrätt avstånd vinner den som står
 * på eller under platsen — innehållet som ersatte knappen. Inaktiverade
 * stationer går inte att fokusera och hoppas över. -1 när inget finns.
 */
export function refocusIndex(
  last: { top: number; left: number },
  stations: readonly { top: number; left: number; disabled?: boolean }[],
): number {
  let best = -1
  let bestScore: [number, number, number] = [Infinity, Infinity, Infinity]
  stations.forEach((station, index) => {
    if (station.disabled) return
    const score: [number, number, number] = [
      Math.abs(station.top - last.top),
      station.top >= last.top ? 0 : 1,
      Math.abs(station.left - last.left),
    ]
    const better = score[0] !== bestScore[0] ? score[0] < bestScore[0]
      : score[1] !== bestScore[1] ? score[1] < bestScore[1]
      : score[2] < bestScore[2]
    if (better) { best = index; bestScore = score }
  })
  return best
}

/**
 * Överläggets attribut. På TV: fokusfällan (`data-panel-root`) håller pilarna
 * i panelen, och `data-tv-cover` säger åt huvudmenyns reservlyssnare att en
 * täckande panel är uppe — annars öppnas menyn bakom panelen av vänster vid
 * kanten (samma flagga som värdens egna modaler sätter).
 */
export function overlayAttrs(layout: PanelLayout): Record<string, string> {
  return layout === 'tv' ? { 'data-panel-root': '', 'data-tv-cover': '' } : {}
}

/**
 * Knappens klasser. På TV appens egna (redan genererade) klasser: värdens
 * regler för raden bredvid Spela — knappstorleksvalet och den hemjusterade
 * heron — läser `button[class*="rounded-full"][class*="px-"]` och höjden, och
 * en inline-storlek hade vunnit över dem.
 */
export function openerClass(surface: 'desktop' | 'phone' | 'tv'): string {
  return surface === 'tv' ? 'h-10 rounded-full px-4 text-sm font-semibold' : ''
}

/** WeTrakr-knappen på detaljsidan, per yta. */
export function openerStyle(surface: 'desktop' | 'phone' | 'tv'): CSSProperties {
  const base: CSSProperties = { borderRadius: 999, fontWeight: 600, color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap' }
  // Storleken kommer ur openerClass och värdens radregler.
  if (surface === 'tv') return { color: '#fff', cursor: 'pointer', whiteSpace: 'nowrap', background: 'rgba(252,252,255,.08)', border: 'none' }
  // Samma bubbla som ikonknapparna bredvid Spela (h-10, genomskinligt vitt, ingen ram).
  if (surface === 'phone') return { ...base, height: 40, flexShrink: 0, padding: '0 16px', fontSize: 'var(--st-small)', background: 'rgba(252,252,255,.08)', border: '1px solid transparent', backdropFilter: 'blur(12px)' }
  return { ...base, padding: '6px 14px', fontSize: 'var(--st-small)', background: 'rgba(15,23,42,.55)', border: '1px solid rgba(255,255,255,.14)' }
}
