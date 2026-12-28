'use client'

import { trackLabel, type LiveTrack } from '../../av-prefs'
import type { LiveAv } from '../../use-live-av'
import { useTvText, type TvStringKey } from '../tv-strings'
import { P2 } from './tokens'
import { AUDIO_DELAY_MAX_MS, AUDIO_DELAY_STEP_MS } from '../../av-prefs'
import { MenuBox, MenuLabel, MenuRow, NO_BUTTON, type MenuSurface } from './menu'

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
export function AvPanelTv({ av, row, locale, onRow, box = false }: { av: LiveAv; row: number; locale: string; onRow?(row: number): void; /** En riktig TV: större rader och text. */ box?: boolean }) {
  const surface = box ? 'tvBox' : 'tv'
  /** Upplysningarna (ett ljudspår, inga undertexter, valen sparas): läsbara från soffan. */
  const small = box ? 24 : 19
  const { tt } = useTvText()
  const rows = avRows(av, locale, tt)
  const loading = av.audio.length === 0 && av.subs.length === 0
  const start = Math.max(0, Math.min(row - 3, rows.length - AV_WINDOW))
  const head = (kind: AvRow['kind']): string | null => (kind === 'audio' ? tt('audioLabel') : kind === 'sub' ? tt('avSubtitles') : kind === 'sync' ? tt('avSync') : null)
  const note = (text: string) => <span style={{ marginLeft: 9, fontSize: small, lineHeight: 1.35, color: P2.textSecondary }}>{text}</span>

  return (
    <MenuBox surface={surface} testId="p2-av" title={tt('playerAudioSubs')}>
      {av.audio.length <= 1 ? note(loading ? tt('avLoading') : tt('avOneAudio')) : null}
      {av.subs.length === 0 && !loading ? note(tt('avNoSubs')) : null}
      {rows.slice(start, start + AV_WINDOW).map((r, i) => {
        const index = start + i
        // Gruppens rubrik står före dess första rad.
        const title = index === 0 || rows[index - 1].kind !== r.kind ? head(r.kind) : null
        return (
          <div key={r.id} style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            {title ? <MenuLabel surface={surface}>{title}</MenuLabel> : null}
            <MenuRow
              surface={surface}
              testId="p2-av-row"
              focused={row === index}
              on={r.on}
              pressed={r.kind === 'audio' || r.kind === 'sub' ? r.on : undefined}
              label={r.kind === 'sync' ? formatDelay(av.delayMs) : r.label}
              onClick={onRow ? () => onRow(index) : undefined}
              right={r.kind === 'sync' ? (
                <span data-p2-arrows="" aria-hidden="true" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 14 }}>
                  <svg width={box ? 32 : 26} height={box ? 32 : 26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M15 5l-7 7 7 7" /></svg>
                  <svg width={box ? 32 : 26} height={box ? 32 : 26} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d="M9 5l7 7-7 7" /></svg>
                </span>
              ) : undefined}
            />
          </div>
        )
      })}
      <span style={{ margin: '6px 0 0 9px', fontSize: small, lineHeight: 1.35, color: P2.textSecondary }}>{tt('avSavedHere')}</span>
    </MenuBox>
  )
}

/**
 * Ljud och undertexter för pekare (desktop, telefon): samma rader som på TV,
 * men synken stegas med två knappar i stället för vänster/höger.
 */
export function AvPointerRows({ surface, av, locale }: { surface: Exclude<MenuSurface, 'tv'>; av: LiveAv; locale: string }) {
  const { tt } = useTvText()
  const rows = avRows(av, locale, tt)
  const loading = av.audio.length === 0 && av.subs.length === 0
  const small = surface === 'desktop' ? 14 : 13
  const nudge = (delta: number) => av.setDelay(Math.max(-AUDIO_DELAY_MAX_MS, Math.min(AUDIO_DELAY_MAX_MS, av.delayMs + delta)))
  const hit = surface === 'phone' ? 44 : 34
  const arrow = (label: string, d: string, delta: number) => (
    <button type="button" aria-label={label} onClick={() => nudge(delta)} style={{ ...NO_BUTTON, width: hit, height: hit, borderRadius: 8, background: P2.surfaceChip, color: P2.text, display: 'grid', placeItems: 'center' }}><svg width={18} height={18} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round"><path d={d} /></svg></button>
  )
  return (
    <>
      {av.audio.length <= 1 ? <span style={{ marginLeft: 6, fontSize: small, color: P2.textMuted }}>{loading ? tt('avLoading') : tt('avOneAudio')}</span> : null}
      {av.subs.length === 0 && !loading ? <span style={{ marginLeft: 6, fontSize: small, color: P2.textMuted }}>{tt('avNoSubs')}</span> : null}
      {rows.map((r, i) => {
        const head = i === 0 || rows[i - 1].kind !== r.kind ? (r.kind === 'audio' ? tt('audioLabel') : r.kind === 'sub' ? tt('avSubtitles') : r.kind === 'sync' ? tt('avSync') : null) : null
        return (
          <div key={r.id} style={{ flex: 'none', display: 'flex', flexDirection: 'column', gap: 6 }}>
            {head ? <MenuLabel surface={surface}>{head}</MenuLabel> : null}
            <MenuRow surface={surface} testId="p2-av-option" hover={surface === 'desktop'} focused={false} on={r.on} pressed={r.kind === 'audio' || r.kind === 'sub' ? r.on : undefined} label={r.kind === 'sync' ? formatDelay(av.delayMs) : r.label} onClick={r.kind === 'sync' ? undefined : r.run} right={r.kind === 'sync' ? <span style={{ flex: 'none', display: 'flex', gap: 6 }}>{arrow(tt('avSyncEarlier'), 'M15 5l-7 7 7 7', -AUDIO_DELAY_STEP_MS)}{arrow(tt('avSyncLater'), 'M9 5l7 7-7 7', AUDIO_DELAY_STEP_MS)}</span> : undefined} />
          </div>
        )
      })}
      <span style={{ flex: 'none', margin: '4px 0 0 6px', fontSize: 13, color: P2.textMuted }}>{tt('avSavedHere')}</span>
    </>
  )
}
