'use client'

// runtime/kids-gate.tsx
//
// Barnprofilens grindar för Live TV: meddelandet "avstängt i barnprofilen" /
// "tiden är slut" och två omslag: sidan/hubben (bara `off`) och spelaren
// (`off` och `timeUp`). Vanlig profil renderar barnen orörda.

import { useEffect, useRef, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { useKidsLiveTvState, useAnnounceLivePlayer, type KidsLiveTvState } from './kids'
import { useTvText } from './tv/tv-strings'

/** Meddelandet. `overlay`: över hela skärmen (spelaren); annars en yta på sidan. */
export function KidsLiveTvNotice({ state, onClose, overlay }: { state: Exclude<KidsLiveTvState, 'ok'>; onClose?: () => void; overlay?: boolean }) {
  const { tt } = useTvText()
  const buttonRef = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    if (!overlay) return
    buttonRef.current?.focus()
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onClose?.() } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [overlay, onClose])
  const off = state === 'off'
  const node = (
    <div
      role={overlay ? 'alertdialog' : 'status'}
      aria-modal={overlay ? true : undefined}
      data-kids-livetv-notice={state}
      {...(overlay ? { 'data-panel-root': '' } : {})}
      style={overlay
        ? { position: 'fixed', inset: 0, zIndex: 2147482000, background: '#000' }
        : { minHeight: '60vh' }}
      className="flex flex-col items-center justify-center gap-4 px-6 text-center text-white"
    >
      <h2 className="max-w-xl text-2xl font-semibold">{off ? tt('kidsLiveTvOff') : tt('kidsTimeUp')}</h2>
      <p className="max-w-xl text-base text-white/70">{off ? tt('kidsLiveTvOffHint') : tt('kidsTimeUpHint')}</p>
      {onClose ? (
        <button
          ref={buttonRef}
          type="button"
          data-f=""
          data-init=""
          onClick={onClose}
          className="mt-2 min-h-11 rounded-full bg-white px-6 py-2 text-base font-semibold text-black"
        >
          {tt('kidsClose')}
        </button>
      ) : null}
    </div>
  )
  return overlay && typeof document !== 'undefined' ? createPortal(node, document.body) : node
}

/** Sida/hubb: när Live TV är avstängt i barnprofilen ritas meddelandet i stället för barnen. */
export function KidsLiveTvPageGate({ children }: { children?: ReactNode }) {
  const state = useKidsLiveTvState()
  if (state === 'off') return <KidsLiveTvNotice state="off" />
  return <>{children}</>
}

/**
 * Spelaren: avstängt eller slut på tid -> ingen uppspelning (barnen avmonteras,
 * vilket stänger mpv/native) och meddelandet med Stäng. Medan den spelar räknas
 * den som öppen för värdens tidsräknare.
 */
export function KidsLiveTvPlayerGate({ onClose, children }: { onClose: () => void; children?: ReactNode }) {
  const state = useKidsLiveTvState()
  useAnnounceLivePlayer(state === 'ok')
  if (state !== 'ok') return <KidsLiveTvNotice state={state} onClose={onClose} overlay />
  return <>{children}</>
}
