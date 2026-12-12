'use client'

import { useEffect, useRef, type ReactNode } from 'react'
import { AUDIO_DELAY_STEP_MS, trackLabel, type LiveTrack } from '../av-prefs'
import type { LiveAv } from '../use-live-av'
import { TV, station } from './tv-ui'
import { useTvText } from './tv-strings'

/**
 * LJUD & TEXT I SPELAREN (punkt 1–3): ljudspår, text och ljudsynk för kanalen
 * som spelar. Samma innehåll i två skal: `drawer` är TV/skrivbordets låda
 * från höger (som matchlådan), `sheet` ritas inne i telefonens bottenark.
 * Raderna stänger INTE panelen — man ska kunna stega ljudsynken flera gånger.
 */
export interface PlayerAvPanelProps {
  av: LiveAv
  onClose: () => void
  ps: (n: number) => number
  locale: string
  variant?: 'drawer' | 'sheet'
}

const formatDelay = (ms: number) => (ms > 0 ? `+${ms} ms` : `${ms} ms`)

export function PlayerAvPanel({ av, onClose, ps, locale, variant = 'drawer' }: PlayerAvPanelProps) {
  const { tt } = useTvText()
  const rootRef = useRef<HTMLDivElement | null>(null)
  useEffect(() => {
    if (variant !== 'drawer') return
    window.setTimeout(() => rootRef.current?.querySelector<HTMLElement>('[data-init]')?.focus({ preventScroll: true }), 0)
  }, [variant])

  let first = true
  const init = (): Record<string, string> => {
    if (!first) return {}
    first = false
    return { 'data-init': '' }
  }

  const row = (key: string, label: string, on: boolean, run: () => void) => (
    <div
      key={key}
      data-testid="av-row"
      {...station(run, undefined, { ...init(), 'aria-label': label })}
      aria-pressed={on ? 'true' : 'false'}
      style={{ display: 'flex', alignItems: 'center', gap: ps(12), minHeight: ps(52), padding: `0 ${ps(14)}px`, borderRadius: ps(12), cursor: 'pointer', fontSize: ps(18), fontWeight: on ? 600 : 400, color: on ? TV.text : TV.muted, background: on ? TV.accMix(14) : 'transparent' }}
    >
      <span aria-hidden="true" style={{ width: ps(20), color: TV.acc, flexShrink: 0 }}>{on ? '✓' : ''}</span>
      <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{label}</span>
    </div>
  )

  const section = (title: string, children: ReactNode) => (
    <div style={{ padding: `${ps(12)}px 0` }}>
      <div style={{ fontSize: ps(14), fontWeight: 600, letterSpacing: '0.04em', textTransform: 'uppercase', color: TV.dim, padding: `0 ${ps(14)}px ${ps(6)}px` }}>{title}</div>
      {children}
    </div>
  )

  const note = (text: string) => <div style={{ fontSize: ps(15), color: TV.dim, padding: `${ps(6)}px ${ps(14)}px` }}>{text}</div>

  const label = (t: LiveTrack, i: number) => trackLabel(t, locale, tt('avTrackN', { n: i + 1 }))
  const loading = av.audio.length === 0 && av.subs.length === 0

  const audio = av.audio.length > 1
    ? av.audio.map((t, i) => row(`a${t.id}`, label(t, i), t.id === av.selectedAudio, () => av.chooseAudio(t.id)))
    : note(loading ? tt('avLoading') : tt('avOneAudio'))

  const subs = av.subs.length > 0
    ? [row('s-off', tt('avSubsOff'), av.selectedSub === null, () => av.chooseSub(null)),
       ...av.subs.map((t, i) => row(`s${t.id}`, label(t, i), t.id === av.selectedSub, () => av.chooseSub(t.id)))]
    : note(loading ? tt('avLoading') : tt('avNoSubs'))

  const stepBtn = (text: string, aria: string, run: () => void) => (
    <div {...station(run, undefined, { 'aria-label': aria })} style={{ width: ps(52), height: ps(52), minHeight: ps(52), borderRadius: ps(14), display: 'inline-flex', alignItems: 'center', justifyContent: 'center', fontSize: ps(24), cursor: 'pointer', background: 'rgba(252,252,255,0.08)', flexShrink: 0 }}>{text}</div>
  )

  const sync = (
    <>
      <div style={{ display: 'flex', alignItems: 'center', gap: ps(12), padding: `0 ${ps(14)}px` }}>
        {stepBtn('−', tt('avSyncEarlier'), () => av.setDelay(av.delayMs - AUDIO_DELAY_STEP_MS))}
        <div data-testid="av-delay" style={{ flex: 1, textAlign: 'center', fontSize: ps(22), fontWeight: 600, fontVariantNumeric: 'tabular-nums' }}>{formatDelay(av.delayMs)}</div>
        {stepBtn('+', tt('avSyncLater'), () => av.setDelay(av.delayMs + AUDIO_DELAY_STEP_MS))}
      </div>
      {av.delayMs !== 0 ? row('sync-reset', tt('avSyncReset'), false, () => av.setDelay(0)) : null}
      {note(tt('avSyncHint'))}
    </>
  )

  const body = (
    <>
      {section(tt('audioLabel'), audio)}
      {section(tt('avSubtitles'), subs)}
      {section(tt('avSync'), sync)}
      <div style={{ padding: `${ps(8)}px 0 ${ps(16)}px` }}>
        {av.hasChannelChoice ? row('apply-all', tt('avApplyAll'), false, av.applyToAll) : null}
        {note(tt('avSavedHere'))}
      </div>
    </>
  )

  if (variant === 'sheet') return <div ref={rootRef} data-testid="player-av-sheet">{body}</div>

  return (
    <div ref={rootRef} data-testid="player-av-drawer" data-panel-root="" style={{ position: 'absolute', top: 0, right: 0, bottom: 0, width: `min(${ps(560)}px, 100%)`, zIndex: 40, display: 'flex', flexDirection: 'column', borderLeft: `1px solid ${TV.lineCard}`, borderRadius: `${ps(24)}px 0 0 ${ps(24)}px`, background: 'rgba(0,0,0,0.88)', backdropFilter: 'blur(20px)', WebkitBackdropFilter: 'blur(20px)', boxShadow: '-20px 0 60px rgba(0,0,0,0.5)', boxSizing: 'border-box', fontFamily: TV.font, color: TV.text }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: ps(12), padding: `${ps(20)}px ${ps(20)}px ${ps(12)}px`, borderBottom: `1px solid ${TV.line}`, flexShrink: 0 }}>
        <div style={{ flex: 1, minWidth: 0, fontSize: ps(26), fontWeight: 600 }}>{tt('audioSubs')}</div>
        <div {...station(onClose)} aria-label={tt('sportClose')} style={{ width: ps(44), height: ps(44), minHeight: ps(44), borderRadius: 999, background: 'rgba(252,252,255,0.06)', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', flexShrink: 0 }}>✕</div>
      </div>
      <div data-scroll="" style={{ flex: 1, overflowY: 'auto', padding: `0 ${ps(8)}px` }}>{body}</div>
    </div>
  )
}
