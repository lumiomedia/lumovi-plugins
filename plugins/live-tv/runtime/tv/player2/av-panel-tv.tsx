'use client'

import { trackLabel, type LiveTrack } from '../../av-prefs'
import type { LiveAv } from '../../use-live-av'
import { useTvText, type TvStringKey } from '../tv-strings'
import { P2 } from './tokens'
import { MenuBox, MenuLabel, MenuRow } from './menu'

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

export interface AvRow {
  kind: 'audio' | 'sub' | 'sync' | 'applyAll'
  id: string
  label: string
  /** Valt spår (korallton med bock). */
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
 * Ljud och undertexter på TV (omgång 2, handoffen 2026-12-28): en meny nere
 * till höger ovanför knappraden, inte en panel — spelaren syns bakom.
 * Korallram = fokus, korallton med bock = valt spår. Fler spår än som får
 * plats rullas i menyn. Valen sparas per kanal, och menyn säger det.
 */
export function AvPanelTv({ av, row, locale, onRow }: { av: LiveAv; row: number; locale: string; onRow?(row: number): void }) {
  const { tt } = useTvText()
  const rows = avRows(av, locale, tt)
  const loading = av.audio.length === 0 && av.subs.length === 0
  const start = Math.max(0, Math.min(row - 3, rows.length - AV_WINDOW))
  const head = (kind: AvRow['kind']): string | null => (kind === 'audio' ? tt('audioLabel') : kind === 'sub' ? tt('avSubtitles') : kind === 'sync' ? tt('avSync') : null)
  const note = (text: string) => <span style={{ marginLeft: 9, fontSize: 19, color: P2.textMuted }}>{text}</span>

  return (
    <MenuBox surface="tv" testId="p2-av" title={tt('playerAudioSubs')}>
      {av.audio.length <= 1 ? note(loading ? tt('avLoading') : tt('avOneAudio')) : null}
      {av.subs.length === 0 && !loading ? note(tt('avNoSubs')) : null}
      {rows.slice(start, start + AV_WINDOW).map((r, i) => {
        const index = start + i
        // Gruppens rubrik står före dess första rad.
        const title = index === 0 || rows[index - 1].kind !== r.kind ? head(r.kind) : null
        return (
          <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {title ? <MenuLabel surface="tv">{title}</MenuLabel> : null}
            <MenuRow
              surface="tv"
              testId="p2-av-row"
              focused={row === index}
              on={r.on}
              pressed={r.kind === 'audio' || r.kind === 'sub' ? r.on : undefined}
              label={r.kind === 'sync' ? formatDelay(av.delayMs) : r.label}
              onClick={onRow ? () => onRow(index) : undefined}
              right={r.kind === 'sync' ? (
                <span data-p2-arrows="" aria-hidden="true" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
                  <svg width={26} height={26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
                </span>
              ) : undefined}
            />
          </div>
        )
      })}
      <span style={{ margin: '6px 0 0 9px', fontSize: 19, color: P2.textMuted }}>{tt('avSavedHere')}</span>
    </MenuBox>
  )
}
