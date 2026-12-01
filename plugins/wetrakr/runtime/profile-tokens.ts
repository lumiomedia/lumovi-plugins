import type { CSSProperties } from 'react'

/// Profilsidans tokens (värdens components/profile/profile-tokens.ts), speglade:
/// pluginet ritar inne i profilsidans ram och ska se ut som de inbyggda modulerna.
/// Accenten följer appens tema via samma CSS-variabler.
export const PT = {
  bg: '#161a23',
  card: 'linear-gradient(180deg,#2b3142,#242938)',
  cardBorder: 'rgba(255,255,255,.08)',
  chipBg: 'rgba(252,252,255,.06)',
  chipBorder: 'rgba(255,255,255,.08)',
  accent400: 'rgb(var(--accent-400))',
  accent500: 'rgb(var(--accent-500))',
  accent600: 'rgb(var(--accent-600))',
  text: '#f8fafc',
  text2: '#cbd5e1',
  muted: '#94a3b8',
  faint: '#64748b',
  placeholder: 'repeating-linear-gradient(135deg,rgba(255,255,255,.08) 0 6px,rgba(255,255,255,.03) 6px 12px)',
  chipOn: 'rgb(var(--accent-500))',
  chipOnText: 'var(--profile-chip-on-text, #fff)',
  well: 'rgba(0,0,0,.22)',
} as const

export const kicker: CSSProperties = { fontSize: '0.6875rem', textTransform: 'uppercase', letterSpacing: '.24em' }
export const chip: CSSProperties = { whiteSpace: 'nowrap', borderRadius: 999, padding: '.5rem 1rem', fontSize: '0.8125rem', fontWeight: 600, cursor: 'pointer' }
export const chipOff: CSSProperties = { ...chip, background: PT.chipBg, color: PT.text2, border: `1px solid ${PT.chipBorder}` }
export const chipOn: CSSProperties = { ...chip, background: PT.chipOn, color: PT.chipOnText, border: '1px solid transparent' }
export const tabular: CSSProperties = { fontVariantNumeric: 'tabular-nums' }
