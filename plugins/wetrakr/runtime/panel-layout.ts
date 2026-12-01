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
