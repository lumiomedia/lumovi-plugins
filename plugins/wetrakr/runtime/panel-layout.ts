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

/**
 * Sidomenyns glas (Jerry 2026-12-01: "glass, som sidomenyn"): appens egna
 * klasser (tv-menu-chip.css) — samma tokens och samma reserv vid minskad
 * genomskinlighet, så panelen följer menyn om glaset ändras. Lagret ligger
 * bakom rutan i en ram som klipper hörnen: rutan rullar, och ett lager inne i
 * den hade rullat bort med innehållet.
 */
export const GLASS_LAYER_CLASS = 'mc-glass-scope mc-drawer-glass'

export function panelSheetStyle(layout: PanelLayout): { overlay: CSSProperties; frame: CSSProperties; box: CSSProperties } {
  const overlay: CSSProperties = {
    position: 'fixed',
    inset: 0,
    zIndex: 2000,
    background: 'rgba(2,6,23,.45)',
    display: 'flex',
    justifyContent: 'center',
    alignItems: layout === 'sheet' ? 'flex-end' : 'center',
    padding: layout === 'sheet' ? 0 : 16,
  }
  const frameBase: CSSProperties = {
    position: 'relative',
    overflow: 'hidden',
    isolation: 'isolate',
    display: 'flex',
    border: '1px solid rgba(255,255,255,.1)',
    boxShadow: '0 26px 54px rgba(4,5,9,.42)',
  }
  const boxBase: CSSProperties = {
    flex: 1,
    minHeight: 0,
    overflowY: 'auto',
    background: 'transparent',
    display: 'flex',
    flexDirection: 'column',
    gap: 16,
  }
  if (layout === 'sheet') {
    return {
      overlay,
      frame: { ...frameBase, width: '100%', maxHeight: '88dvh', borderRadius: '18px 18px 0 0', borderBottom: 'none' },
      box: { ...boxBase, padding: '18px 18px 0', paddingBottom: 'calc(18px + env(safe-area-inset-bottom, 0px))' },
    }
  }
  if (layout === 'tv') {
    return {
      overlay,
      frame: { ...frameBase, width: 'min(44rem, 100%)', maxHeight: '88vh', borderRadius: 22 },
      box: { ...boxBase, padding: '1.75rem', gap: '1.25rem' },
    }
  }
  return {
    overlay,
    frame: { ...frameBase, width: 'min(520px, 100%)', maxHeight: '85vh', borderRadius: 18 },
    box: { ...boxBase, padding: 20 },
  }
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
/**
 * WeTrakr-knappen på detaljsidan, per yta — samma ikonbubbla som knapparna
 * bredvid Spela (appens HeroIconAction): rund i vila, namnet fälls ut vid
 * hovring och fokus. Klasserna är exakt appens, så de finns i dess CSS, och
 * `data-hero-icon-action` ger TV-reglerna (rund, utfälld vid fokus, inställningen
 * "alltid utfällda"). Telefonen har ingen hovring: bara ikonen, 40 px.
 */
export function opener(surface: 'desktop' | 'phone' | 'tv'): {
  className: string
  attrs: Record<string, string>
  style: CSSProperties
  glyphClass: string
  labelClass: string | null
} {
  const label = 'max-w-0 overflow-hidden whitespace-nowrap font-medium opacity-0 transition-all duration-200 ease-out'
  const bubble = 'shrink-0 gap-0 overflow-hidden border-0 px-0 backdrop-blur-md bg-[#fcfcff14] text-slate-200 hover:bg-[#fcfcff22] hover:text-white'
  const base: CSSProperties = { display: 'inline-flex', alignItems: 'center', borderRadius: 999, cursor: 'pointer' }
  if (surface === 'phone') {
    return {
      className: 'shrink-0 border-0 backdrop-blur-md bg-[#fcfcff14] text-white',
      attrs: {},
      style: { ...base, width: 40, height: 40, justifyContent: 'center', padding: 0, flexShrink: 0 },
      glyphClass: 'flex size-10 shrink-0 items-center justify-center',
      labelClass: null,
    }
  }
  if (surface === 'tv') {
    return {
      className: `group h-10 text-[0.85rem] ${bubble}`,
      attrs: { 'data-hero-icon-action': '' },
      style: base,
      glyphClass: 'flex size-10 shrink-0 items-center justify-center',
      labelClass: label,
    }
  }
  return {
    className: `group h-8 text-[0.75rem] ${bubble}`,
    attrs: { 'data-hero-icon-action': '' },
    style: base,
    glyphClass: 'flex size-8 shrink-0 items-center justify-center',
    labelClass: `${label} group-hover:max-w-[9rem] group-hover:pr-4 group-hover:opacity-100 group-focus-visible:max-w-[9rem] group-focus-visible:pr-4 group-focus-visible:opacity-100`,
  }
}
