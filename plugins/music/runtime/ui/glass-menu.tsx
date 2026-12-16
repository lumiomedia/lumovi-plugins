import { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { TV } from '../../../_shared/tv-kit/tv-ui'

export interface GlassMenuAction { key: string; label: ReactNode; run(): void }

/**
 * SKRIVBORDETS VALMENY (Jerry 2026-12-16: "menyer är gråa, vill ha snygg
 * glass som det är på vanliga filter"). Måtten är appens filterdropdown
 * (components/filters/filter-panel.tsx): radie 22, oskärpa 26 px med mättnad,
 * mörk glasfyllning, djup skugga; raden är en pill, den valda har ljusare glas
 * och en bock i accentfärg. TV behåller värdens glasmeny (fjärrfokus), och
 * telefonen sitt bottenark.
 *
 * Ritas i en portal på <body>: sidan runt kan vara skalad eller klippt, och
 * menyn ska stå i fönstrets egna pixlar under knappen (över, när det inte ryms).
 */
const CHECK = '✓ '

export function GlassMenu({ title, element, actions, onClose, pushLayer }: { title: string; element: HTMLElement; actions: GlassMenuAction[]; onClose(): void; pushLayer: (close: () => void) => () => void }) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [pos, setPos] = useState<{ left: number; top: number } | null>(null)
  useLayoutEffect(() => {
    const r = element.getBoundingClientRect()
    const m = ref.current?.getBoundingClientRect()
    const w = m?.width ?? 260
    const h = m?.height ?? 240
    const left = Math.max(12, Math.min(window.innerWidth - w - 12, r.left - 14))
    const below = r.bottom + 8
    const top = below + h > window.innerHeight - 12 ? Math.max(12, r.top - h - 8) : below
    setPos({ left, top })
  }, [element, actions.length])
  // Bakåt/Escape stänger menyn och inget annat.
  const closeRef = useRef(onClose)
  closeRef.current = onClose
  useEffect(() => pushLayer(() => closeRef.current()), []) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Den valda raden syns direkt i en lång lista (artister, genrer).
    ref.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.scrollIntoView?.({ block: 'nearest' })
  }, [pos !== null]) // eslint-disable-line react-hooks/exhaustive-deps
  return createPortal(
    <div data-testid="music-glass-menu-shade" onClick={onClose} onContextMenu={(e) => { e.preventDefault(); onClose() }} style={{ position: 'fixed', inset: 0, zIndex: 9999 }}>
      <div ref={ref} role="listbox" aria-label={title} data-testid="music-glass-menu" onClick={(e) => e.stopPropagation()}
        style={{ position: 'fixed', left: pos?.left ?? 0, top: pos?.top ?? 0, visibility: pos ? 'visible' : 'hidden', minWidth: 240, maxWidth: 360, boxSizing: 'border-box', padding: 18, borderRadius: 22, overflow: 'hidden',
          border: '1px solid rgba(255,255,255,0.14)', background: 'rgba(28,30,33,0.55)', boxShadow: '0 30px 70px rgba(0,0,0,0.6)', backdropFilter: 'blur(26px) saturate(150%)', WebkitBackdropFilter: 'blur(26px) saturate(150%)',
          color: '#fff', fontFamily: TV.font, animation: 'lumio-music-fade 140ms ease-out' }}>
        <div style={{ margin: '0 -4px', padding: '0 4px', maxHeight: 'min(360px, 60vh)', overflowY: 'auto' }}>
          {actions.map((a) => {
            const text = typeof a.label === 'string' ? a.label : null
            const selected = text !== null && text.startsWith(CHECK)
            return (
              <div key={a.key} role="option" aria-selected={selected ? 'true' : 'false'} data-music-menu-item="" data-testid={`music-menu-${a.key}`} tabIndex={0}
                onClick={() => { onClose(); a.run() }}
                onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onClose(); a.run() } }}
                style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16, borderRadius: 999, padding: '10px 12px', fontSize: 15, fontWeight: 500, cursor: 'pointer',
                  background: selected ? '#fcfcff2e' : undefined, color: selected ? '#fff' : '#cfd4d8' }}>
                <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{selected ? text!.slice(CHECK.length) : a.label}</span>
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
