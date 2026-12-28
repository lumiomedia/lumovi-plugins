'use client'

import { useState, type CSSProperties, type ReactNode } from 'react'
import { P2, glassSurface } from './tokens'
import { P2Icon, type P2IconName } from './icons'
import { cardColours } from './side-panel'

/** Nollställer webbläsarens knapputseende. */
export const NO_BUTTON: CSSProperties = { border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }

/** Menyns mått per yta (omgång 2). Desktop är tv × 0,75. */
export const MENU_DIMS = {
  // Radtext 23 i 66 px höga rader, inte handoffens 21/62: appens TV-standard (Jerry 2026-12-28).
  tv: { w: 600, radius: 24, rowH: 66, text: 23, title: 25, label: 19, pad: 22, gap: 8, rowRadius: 12, icon: 26, right: 96, bottom: 136 },
  // En riktig TV: större rader och text. Måtten ovan var för små från soffan, särskilt de små
  // upplysningarna (Jerry på Mi Boxen 2026-12-28: "följer inte TV-standard alls").
  tvBox: { w: 720, radius: 26, rowH: 78, text: 27, title: 30, label: 22, pad: 26, gap: 10, rowRadius: 14, icon: 30, right: 96, bottom: 136 },
  // Telefonens ark och liggande meny (telefonens handoff): rader 52 px.
  phone: { w: 380, radius: 24, rowH: 52, text: 16, title: 20, label: 12, pad: 16, gap: 8, rowRadius: 14, icon: 22, right: 0, bottom: 0 },
  desktop: { w: 450, radius: 18, rowH: 46, text: 16, title: 17, label: 12, pad: 16, gap: 6, rowRadius: 9, icon: 20, right: 30, bottom: 84 },
} as const
export type MenuSurface = keyof typeof MENU_DIMS

/**
 * Menyn nere till höger ovanför knappraden (omgång 2, handoffen 2026-12-28):
 * Audio & subtitles och More. Spelaren syns bakom; knappen man kom från
 * behåller sin grå ruta.
 */
export function MenuBox({ surface, testId, title, children }: { surface: MenuSurface; testId: string; title: string; children: ReactNode }) {
  // Desktop: fler rader än som får plats rullas i menyn (på TV ritas ett fönster av rader).
  const d = MENU_DIMS[surface]
  return (
    <div data-testid={testId} data-p2-menu="" data-p2-keep="" style={{ pointerEvents: 'auto', position: 'absolute', right: d.right, bottom: d.bottom, width: d.w, boxSizing: 'border-box', padding: d.pad, borderRadius: d.radius, color: P2.text, ...(surface !== 'tv' && surface !== 'tvBox' ? { maxHeight: 'calc(100% - 180px)', overflowY: 'auto', scrollbarWidth: 'none' } : {}), ...glassSurface(surface === 'tvBox' ? 'tv' : surface) }}>
      <section aria-label={title} style={{ display: 'flex', flexDirection: 'column', gap: d.gap }}>
        <div role="heading" aria-level={2} style={{ margin: `${Math.round(d.pad * 0.3)}px 0 ${Math.round(d.pad * 0.4)}px ${Math.round(d.pad * 0.4)}px`, fontSize: d.title, lineHeight: 1.2, fontWeight: 600 }}>{title}</div>
        {children}
      </section>
    </div>
  )
}

/** Versal grupprubrik i en meny. */
export function MenuLabel({ surface, children }: { surface: MenuSurface; children: ReactNode }) {
  const d = MENU_DIMS[surface]
  return <span style={{ margin: `${d.gap}px 0 0 ${Math.round(d.pad * 0.4)}px`, fontSize: d.label, letterSpacing: surface === 'tv' || surface === 'tvBox' ? 1.5 : 1.1, textTransform: 'uppercase', color: P2.textLabel }}>{children}</span>
}

/** En rad i menyn: korallram = fokus, korallton och bock = valt. */
export function MenuRow({ surface, testId, focused, on, pressed, icon, label, right, onClick, hover = false }: {
  surface: MenuSurface
  testId: string
  focused: boolean
  /** Valt (spår) — korallton och bock. */
  on?: boolean
  pressed?: boolean
  icon?: P2IconName
  label: string
  right?: ReactNode
  onClick?(): void
  /** Pekarläge: raden under pekaren ljusnar. */
  hover?: boolean
}) {
  const d = MENU_DIMS[surface]
  const [over, setOver] = useState(false)
  return (
    <div data-testid={testId} onPointerEnter={hover ? () => setOver(true) : undefined} onPointerLeave={hover ? () => setOver(false) : undefined} data-p2-focused={focused ? '1' : undefined} role="button" aria-pressed={pressed} onClick={onClick} style={{ cursor: onClick ? 'pointer' : undefined, flex: 'none', display: 'flex', alignItems: 'center', gap: Math.round(d.pad * 0.8), height: d.rowH, padding: `0 ${d.pad}px`, boxSizing: 'border-box', borderRadius: d.rowRadius, fontSize: d.text, fontWeight: 400, ...cardColours({ focused, playing: !!on, hovered: over, glow: surface === 'tv' || surface === 'tvBox' }) }}>
      {icon ? <P2Icon name={icon} size={d.icon} /> : null}
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
      {right}
      {on ? <span data-p2-check="" style={{ flex: 'none', display: 'grid', color: P2.accent }}><P2Icon name="check" size={d.icon} /></span> : null}
    </div>
  )
}
