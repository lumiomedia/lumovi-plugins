import { useRef, type ReactNode } from 'react'
import { TV, station } from '../../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../../music-strings'
import type { Platform } from '../cover'
import { GRID_COLUMN_CHOICES, setGridColumns, useGridColumns, type GridKey } from '../grid-prefs'
import { checked, type useChoiceMenu } from '../v2-parts'

/**
 * FILTERRADEN (Album, Spellistor, Artister), efter appens Bläddra: spärrade
 * versaler med en liten pil till vänster; Återställ och fritextfältet till
 * höger på samma rad.
 */
export function tabStyle(platform: Platform) {
  const tv = platform === 'tv'
  return {
    minHeight: tv ? 56 : platform === 'phone' ? 44 : 36, padding: tv ? '0 10px' : '0 4px', borderRadius: 8, display: 'inline-flex', alignItems: 'center', gap: tv ? 10 : 8, cursor: 'pointer',
    fontSize: tv ? 19 : platform === 'phone' ? 13 : 11, fontWeight: tv ? 600 : 500, letterSpacing: tv ? '0.14em' : platform === 'phone' ? '0.12em' : '0.2em', textTransform: 'uppercase' as const, whiteSpace: 'nowrap' as const, color: TV.text,
  }
}

export function FilterTab({ platform, testId, label, value, onPress }: { platform: Platform; testId: string; label: string; value: string | null; onPress(el: HTMLElement | null): void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const tv = platform === 'tv'
  return (
    <div ref={ref} {...station(() => onPress(ref.current), undefined, { 'data-testid': testId, ...(value ? { 'data-active': '' } : {}) })} style={tabStyle(platform)}>
      <span>{label}{value ? <span style={{ color: TV.acc }}>{` · ${value}`}</span> : null}</span>
      <svg width={tv ? 16 : 11} height={tv ? 16 : 11} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M6 9l6 6 6-6" /></svg>
    </div>
  )
}

/** "Per rad" för ett rutnät (bara skrivbordet); varje rutnät minns sitt eget val. */
export function ColumnsTab({ platform, grid, testId, menu }: { platform: Platform; grid: GridKey; testId: string; menu: ReturnType<typeof useChoiceMenu> }) {
  const { mt } = useMusicText()
  const columns = useGridColumns(grid)
  if (platform !== 'desktop') return null
  return (
    <FilterTab platform={platform} testId={testId} label={mt('filterPerRow')} value={columns ? String(columns) : null}
      onPress={(el) => menu.open(mt('filterPerRow'), el, GRID_COLUMN_CHOICES.map((n) => ({ key: `c:${n}`, label: checked(n === 0 ? mt('filterAuto') : String(n), n === columns), run: () => setGridColumns(grid, n) })))} />
  )
}

/** Fritextfältet. Telefonen har det i rubrikraden, TV har inget (fjärrkontroll). */
export function FilterSearch({ platform, testId, value, onChange, placeholder }: { platform: Platform; testId: string; value: string; onChange(v: string): void; placeholder: string }) {
  if (platform === 'tv') return null
  const phone = platform === 'phone'
  return (
    <input
      data-testid={testId}
      data-f=""
      type="search"
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      style={{ flex: phone ? '1 1 100%' : '0 1 260px', minWidth: phone ? 0 : 180, height: phone ? 44 : 32, boxSizing: 'border-box', borderRadius: 999, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: phone ? '0 20px' : '0 14px', fontSize: phone ? 15 : 13, fontFamily: 'inherit' }}
    />
  )
}

/** Raden: flikarna (children) till vänster; Återställ (när något är valt) och `search` till höger. */
export function FilterRow({ platform, testId, children, onReset, resetTestId, search }: { platform: Platform; testId: string; children: ReactNode; onReset?: () => void; resetTestId?: string; search?: ReactNode }) {
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  return (
    <div data-testid={testId} style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', columnGap: phone ? 18 : tv ? 40 : 32, rowGap: 4, marginTop: phone ? -6 : tv ? -8 : -12, marginBottom: tv || phone ? 0 : -6 }}>
      {children}
      <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 16, minWidth: 0 }}>
        {onReset ? (
          <div {...station(onReset, undefined, { 'data-testid': resetTestId ?? `${testId}-reset` })} style={{ ...tabStyle(platform), color: 'rgba(203,213,225,0.7)' }}>
            {mt('filterReset')}
            <svg width={tv ? 16 : 12} height={tv ? 16 : 12} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18" /></svg>
          </div>
        ) : null}
        {phone ? null : search}
      </div>
    </div>
  )
}
