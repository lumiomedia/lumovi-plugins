'use client'

import { trackLabel, type LiveTrack } from '../../av-prefs'
import type { LiveAv } from '../../use-live-av'
import { useTvText, type TvStringKey } from '../tv-strings'
import { P2, P2_FOCUS_RING, glassSurface } from './tokens'
import { P2Icon } from './icons'

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

export interface AvRow {
  kind: 'audio' | 'sub' | 'sync' | 'applyAll'
  id: string
  label: string
  /** Valt spår (mörkblått med bock). */
  on: boolean
  run(): void
}

const formatDelay = (ms: number) => (ms > 0 ? `+${ms} ms` : `${ms} ms`)

/**
 * Ljudpanelens rader i ordning. Ett enda ljudspår eller inga undertexter ger
 * inga rader — då skriver panelen det i stället för att visa en tom grupp.
 * Synkraden väljs inte med OK: vänster/höger stegar och OK nollställer
 * (player-nav.ts), därför har den ett tomt `run`.
 */
export function avRows(av: LiveAv, locale: string, tt: TT): AvRow[] {
  const label = (t: LiveTrack, i: number) => trackLabel(t, locale, tt('avTrackN', { n: i + 1 }))
  const rows: AvRow[] = []
  if (av.audio.length > 1) av.audio.forEach((t, i) => rows.push({ kind: 'audio', id: `a${t.id}`, label: label(t, i), on: t.id === av.selectedAudio, run: () => av.chooseAudio(t.id) }))
  if (av.subs.length > 0) {
    rows.push({ kind: 'sub', id: 's-off', label: tt('avSubsOff'), on: av.selectedSub === null, run: () => av.chooseSub(null) })
    av.subs.forEach((t, i) => rows.push({ kind: 'sub', id: `s${t.id}`, label: label(t, i), on: t.id === av.selectedSub, run: () => av.chooseSub(t.id) }))
  }
  rows.push({ kind: 'sync', id: 'sync', label: tt('avSync'), on: false, run: () => {} })
  if (av.hasChannelChoice) rows.push({ kind: 'applyAll', id: 'apply-all', label: tt('avApplyAll'), on: false, run: av.applyToAll })
  return rows
}

/** Så många rader ritas åt gången. */
const AV_WINDOW = 7

/**
 * Ljud och undertexter på TV (handoffen, tv-08): samma panel till vänster som
 * listorna, inte en sidopanel i full höjd. Vitt = fokus, mörkblått = valt
 * spår. Valen sparas per kanal, och panelen säger det. Mått ur TV.dc.html.
 */
export function AvPanelTv({ av, row, locale, onRow }: { av: LiveAv; row: number; locale: string; onRow?(row: number): void }) {
  const { tt } = useTvText()
  const rows = avRows(av, locale, tt)
  const loading = av.audio.length === 0 && av.subs.length === 0
  const start = Math.max(0, Math.min(row - 3, rows.length - AV_WINDOW))
  const head = (kind: AvRow['kind']): string | null => (kind === 'audio' ? tt('audioLabel') : kind === 'sub' ? tt('avSubtitles') : kind === 'sync' ? tt('avSync') : null)
  const note = (text: string) => <span style={{ margin: '14px 0 0 24px', fontSize: 26, color: P2.textMuted }}>{text}</span>

  return (
    <div data-testid="p2-av" style={{ pointerEvents: 'auto', position: 'absolute', left: 0, top: 0, bottom: 0, width: 1044, boxSizing: 'border-box', borderRadius: '0 36px 36px 0', color: P2.text, ...glassSurface('tv'), borderLeft: 0 }}>
      <section aria-label={tt('playerAudioSubs')} style={{ position: 'absolute', left: 72, top: 56, width: 900, display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div role="heading" aria-level={2} style={{ margin: '0 0 0 24px', fontSize: 46, lineHeight: 1.2, fontWeight: 800 }}>{tt('playerAudioSubs')}</div>
        {av.audio.length <= 1 ? note(loading ? tt('avLoading') : tt('avOneAudio')) : null}
        {av.subs.length === 0 && !loading ? note(tt('avNoSubs')) : null}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
          {rows.slice(start, start + AV_WINDOW).map((r, i) => {
            const index = start + i
            const focused = row === index
            // Gruppens rubrik står före dess första rad.
            const title = index === 0 || rows[index - 1].kind !== r.kind ? head(r.kind) : null
            return (
              <div key={r.id} style={{ display: 'flex', flexDirection: 'column' }}>
                {title ? <span style={{ margin: '20px 0 4px 24px', fontSize: 26, fontWeight: 700, color: P2.textMuted }}>{title}</span> : null}
                <div data-testid="p2-av-row" role="button" aria-pressed={r.kind === 'audio' || r.kind === 'sub' ? r.on : undefined} onClick={onRow ? () => onRow(index) : undefined} style={{ cursor: onRow ? 'pointer' : undefined, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 20, height: 88, padding: '0 28px', boxSizing: 'border-box', borderRadius: 18, fontSize: 30, fontWeight: 800, boxShadow: focused ? P2_FOCUS_RING : undefined, background: focused ? P2.focus : r.on ? P2.selected : 'transparent', color: focused ? P2.onFocus : P2.text }}>
                  <span style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.kind === 'sync' ? formatDelay(av.delayMs) : r.label}</span>
                  {r.on ? <span data-p2-check="" style={{ flex: 'none', display: 'grid' }}><P2Icon name="check" size={38} /></span> : null}
                  {r.kind === 'sync' ? (
                    <span data-p2-arrows="" aria-hidden="true" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 20, fontSize: 34 }}>
                      <svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
                      <svg width={34} height={34} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2.4} strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
                    </span>
                  ) : null}
                </div>
              </div>
            )
          })}
        </div>
        <span style={{ marginLeft: 24, marginTop: 8, fontSize: 25, color: P2.textMuted }}>{tt('avSavedHere')}</span>
      </section>
    </div>
  )
}
