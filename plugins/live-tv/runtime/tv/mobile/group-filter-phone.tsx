import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { MobileChips } from './mobile-chips'
import { MT } from './mobile-tokens'
import { lt, useLargeText } from './use-large-text'
import { station, TV } from '../tv-ui'
import { useTvSettings } from '../tv-settings-store'

/**
 * TELEFONENS KATEGORIVAL (guiden Nu och Tablå, kanallistan, multiview-väljaren).
 * Inställningen `phoneGroupFilter` väljer mellan den rullande chipraden och en
 * dropdown (önskemål 2026-12-20: "a drop down menu for categories instead of a
 * swiping line"). Båda får samma poster och ropar samma `onChange`, så
 * "Alla grupper (N)" öppnar anroparens grupplista i båda lägena.
 *
 * Dropdownen är Musikens glasmeny i mått (radie 22, oskärpa 26 px med mättnad,
 * pillrader, bock i accentfärg) men med LJUSARE fyllning och en skiftning
 * uppifrån: guidens sida är nästan svart, och där fanns inget för glaset att
 * visa (Jerry 2026-12-20: "library har glass men inte guide"): ritad i en portal
 * på <body>, under knappen, och aldrig under statusraden eller flikraden.
 */
export interface GroupFilterItem<K> { key: K; label: string; id: string; /** Antal i kategorin, dämpat efter namnet (Biblioteket). */ count?: number }

/** Systemets kanter i px: statusraden upptill, flikraden och systemknapparna nertill. */
function safeEdges(): { top: number; bottom: number } {
  if (typeof document === 'undefined') return { top: 0, bottom: 0 }
  const cs = getComputedStyle(document.documentElement)
  const px = (name: string) => { const n = parseFloat(cs.getPropertyValue(name)); return Number.isFinite(n) ? n : 0 }
  return { top: px('--android-inset-top'), bottom: Math.max(px('--library-frame-inset-bottom'), px('--lumio-phone-tab-bar'), px('--android-inset-bottom')) }
}

function GroupMenu<K>({ anchor, items, value, onPick, onClose, pushLayer }: {
  anchor: HTMLElement
  items: GroupFilterItem<K>[]
  value: K
  onPick: (key: K) => void
  onClose: () => void
  pushLayer: (close: () => void) => () => void
}) {
  const large = useLargeText()
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number; maxHeight: number } | null>(null)
  useLayoutEffect(() => {
    const r = anchor.getBoundingClientRect()
    const edge = safeEdges()
    const floor = window.innerHeight - edge.bottom - 12
    const ceil = edge.top + 12
    const below = r.bottom + 8
    const w = ref.current?.getBoundingClientRect().width ?? 260
    // Under knappen; listan rullar i sig själv när den inte ryms ned till flikraden.
    const top = Math.max(ceil, Math.min(below, floor - 160))
    // En knapp i skärmens högra halva (sidhuvudet) får menyn högerställd mot sig.
    const wanted = r.left + r.width / 2 > window.innerWidth / 2 ? r.right - w : r.left
    setPos({ left: Math.max(12, Math.min(window.innerWidth - w - 12, wanted)), top, maxHeight: Math.max(160, floor - top) })
  }, [anchor, items.length])
  // Bakåt stänger menyn och inget annat.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => pushLayer(() => closeRef.current()), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [pos !== null]) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div data-testid="group-menu-shade" onClick={onClose} style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
      <div ref={ref} role="listbox" data-testid="group-menu" onClick={(e) => e.stopPropagation()}
        style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', minWidth: 'min(240px, calc(100vw - 24px))', maxWidth: 'min(360px, calc(100vw - 24px))', boxSizing: 'border-box',
          borderRadius: 22, padding: 8, border: '1px solid rgba(255,255,255,0.20)', backgroundColor: 'rgba(52,56,66,0.60)', backgroundImage: 'linear-gradient(180deg, rgba(255,255,255,0.13), rgba(255,255,255,0.05))', boxShadow: '0 30px 70px rgba(0,0,0,0.6)', backdropFilter: 'blur(26px) saturate(150%)', WebkitBackdropFilter: 'blur(26px) saturate(150%)',
          color: '#fff', fontFamily: TV.font }}>
        <div data-scroll="" style={{ maxHeight: pos ? pos.maxHeight - 18 : undefined, overflowY: 'auto' }}>
          {items.map((item) => {
            const selected = item.key === value
            return (
              <div key={item.id} role="option" aria-selected={selected ? 'true' : 'false'} data-testid={`group-menu-${item.id}`}
                onClick={() => { onClose(); onPick(item.key) }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, minHeight: 44, boxSizing: 'border-box', borderRadius: 999, padding: '10px 14px', fontSize: lt(15, large), fontWeight: 500, cursor: 'pointer',
                  background: selected ? '#fcfcff2e' : undefined, color: selected ? '#fff' : '#cfd4d8' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{item.label}</span>
                {item.count !== undefined && !selected ? <span data-count="" style={{ flexShrink: 0, fontSize: lt(13, large), color: 'rgba(243,244,248,0.45)' }}>{item.count}</span> : null}
                {selected ? <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke={TV.acc} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0 }}><path d="M5 12.5l4.5 4.5L19 7.5" /></svg> : null}
              </div>
            )
          })}
        </div>
      </div>
    </div>,
    document.body,
  )
}

/** Dropdownen för sig: knappen med det valda och glasmenyn under den. */
export function PhoneDropdown<K>({ items, value, onChange, testId, pushLayer, inHeader = false }: {
  items: GroupFilterItem<K>[]
  value: K
  onChange: (key: K) => void
  testId: string
  pushLayer: (close: () => void) => () => void
  /** I sidhuvudet, till höger om titeln: ingen egen radluft, och knappen får högst drygt halva bredden så titeln behåller sin plats. */
  inHeader?: boolean
}) {
  const large = useLargeText()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const buttonRef = useRef<HTMLDivElement | null>(null)
  const current = items.find((item) => item.key === value) ?? items[0]
  return (
    <div style={{ display: 'flex', minWidth: 0, padding: inHeader ? 0 : '5px 0', maxWidth: inHeader ? 'min(58vw, 260px)' : undefined }}>
      <div
        ref={buttonRef}
        data-testid={testId}
        {...station(() => setAnchor(buttonRef.current), undefined, { 'aria-haspopup': 'listbox', 'aria-expanded': String(anchor !== null) })}
        style={{ minHeight: 44, maxWidth: '100%', boxSizing: 'border-box', padding: '0 14px 0 18px', borderRadius: 999, display: 'flex', alignItems: 'center', gap: 10,
          background: MT.s16, border: `1px solid ${MT.line20}`, color: MT.text, fontSize: lt(14, large), fontWeight: 600, cursor: 'pointer' }}
      >
        <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{current?.label ?? ''}</span>
        <svg width={16} height={16} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={{ flexShrink: 0, opacity: 0.75 }}><path d="M6 9l6 6 6-6" /></svg>
      </div>
      {anchor ? <GroupMenu anchor={anchor} items={items} value={value} onPick={onChange} onClose={() => setAnchor(null)} pushLayer={pushLayer} /> : null}
    </div>
  )
}

export function PhoneGroupFilter<K>({ items, value, onChange, testId, pushLayer }: {
  items: GroupFilterItem<K>[]
  value: K
  onChange: (key: K) => void
  testId: string
  pushLayer: (close: () => void) => () => void
}) {
  const mode = useTvSettings().phoneGroupFilter
  if (mode !== 'dropdown') return <MobileChips items={items} value={value} onChange={onChange} testId={testId} />
  return <PhoneDropdown items={items} value={value} onChange={onChange} testId={`${testId}-dropdown`} pushLayer={pushLayer} />
}
