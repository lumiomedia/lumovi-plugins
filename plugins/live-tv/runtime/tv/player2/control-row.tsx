'use client'

import { useTvText } from '../tv-strings'
import { formatLag } from './timeline-model'
import { P2, P2_FOCUS_RING, P2_SIZE, glassSurface, type P2Surface } from './tokens'
import { P2Icon, type P2IconName } from './icons'
import type { ControlId } from './player-nav'

/** Vänstergruppen: uppspelning och ljud. Resten är verktyg och står till höger. */
const LEFT: ReadonlySet<ControlId> = new Set<ControlId>(['pause', 'live', 'mute'])

/**
 * Knapparna i raden, i den ordning fjärrkontrollen går igenom dem: först vänstergruppen
 * (Paus, Go live, Ljud), sedan verktygen. Samma uppdelning som desktop-spelaren
 * (Jerry 2026-12-28: "kontrollerna är bättre på desktop än på TV, kan vi göra samma").
 * Det som saknas för kanalen utelämnas.
 */
export function controlIds(a: { behind: boolean; hasMatches: boolean; hasSources: boolean; hasAv: boolean; canRecord: boolean; hasMute: boolean; hasNext: boolean }): ControlId[] {
  const ids: ControlId[] = ['pause']
  // Go live läggs in direkt efter Paus när man ligger efter.
  if (a.behind) ids.push('live')
  if (a.hasMute) ids.push('mute')
  ids.push('channels')
  if (a.hasMatches) ids.push('matches')
  ids.push('guide')
  if (a.hasAv) ids.push('av')
  if (a.hasSources) ids.push('source')
  if (a.canRecord) ids.push('record')
  ids.push('picture', 'sleep')
  if (a.hasNext) ids.push('remind')
  // Alternativmenyn (kanalinfo, favorit, multiview, statistik, skärm av …) som synlig knapp:
  // håll OK på Paus öppnar den också, men det måste man veta om.
  ids.push('more')
  return ids
}

const ICON: Record<ControlId, P2IconName> = {
  pause: 'pause', live: 'goLive', channels: 'channels', matches: 'matches', guide: 'guide',
  av: 'audioSubtitles', source: 'source', record: 'record', picture: 'pictureFormat', sleep: 'sleep',
  mute: 'volume', remind: 'bell', more: 'more',
}

export interface ControlRowState {
  recording: boolean
  recordLocked: boolean
  /** Tiden kvar när sömntimern är på, annars null. */
  sleepLabel: string | null
  pictureLabel: string
  /** "FHD 1/4". */
  sourceLabel: string | null
  /** Antal livematcher; null = okänt eller inga. */
  matchCount: number | null
  muted: boolean
  /** Påminnelse är satt för nästa program. */
  reminded: boolean
  /** Nästa programs titel, för påminnelseknappens text. */
  nextTitle: string | null
}

/**
 * Knappraden i desktop-spelarens form: bara ikoner utan egen platta, uppspelning och
 * ljud till vänster, verktygen till höger. Knappen i fokus får ljust glas och sitt namn
 * i en bubbla ovanför, så att raden inte flyttar sig när man går igenom den. Text som
 * står kvar i raden: Go live (hur långt efter man ligger), antal matcher och sömntimerns
 * tid. Fokus styrs utifrån: på TV av spelarens navigering, inte av DOM-fokus.
 */
export function ControlRow({ ids, focus, paused, live, behindLag, state, surface, onPress }: {
  ids: readonly ControlId[]
  /** Knappen i fokus; null = ingen (kontrollerna visas men fokus står på tidslinjen). */
  focus: ControlId | null
  paused: boolean
  /** Tittaren är vid live-kanten. */
  live: boolean
  behindLag: number
  state: ControlRowState
  surface: P2Surface
  /** Pekartryck (desktop, mobil). */
  onPress?(id: ControlId): void
}) {
  const { tt } = useTvText()
  const size = P2_SIZE[surface]
  const tv = surface === 'tv'
  const name = (id: ControlId): string => {
    switch (id) {
      case 'pause': return paused ? tt('playerPlay') : tt('playerPause')
      case 'live': return tt('playerGoLive', { lag: formatLag(behindLag) })
      case 'channels': return tt('playerChannels')
      case 'matches': return tt('playerMatches')
      case 'guide': return tt('playerGuide')
      case 'av': return tt('playerAudioSubs')
      case 'source': return state.sourceLabel ? `${tt('playerSource')} · ${state.sourceLabel}` : tt('playerSource')
      case 'record': return state.recording ? tt('stopRecording') : state.recordLocked ? `${tt('playerRecord')} · ${tt('plusBadge')}` : tt('playerRecord')
      case 'picture': return `${tt('playerPicture')} · ${state.pictureLabel}`
      case 'sleep': return state.sleepLabel ? `${tt('playerSleep')} · ${state.sleepLabel}` : tt('playerSleep')
      case 'mute': return state.muted ? tt('playerUnmute') : tt('playerMute')
      case 'more': return tt('moreActions')
      case 'remind': return [state.reminded ? tt('reminderSet') : tt('remindMe'), state.nextTitle].filter(Boolean).join(' · ')
    }
  }
  /** Text som står kvar i raden även utan fokus. */
  const resting = (id: ControlId): string | null => {
    if (id === 'live') return name('live')
    if (id === 'sleep') return state.sleepLabel
    if (id === 'matches' && state.matchCount) return String(state.matchCount)
    return null
  }
  const pressed = (id: ControlId): boolean | undefined => (id === 'record' ? state.recording : id === 'sleep' ? state.sleepLabel !== null : id === 'pause' ? paused : id === 'mute' ? state.muted : id === 'remind' ? state.reminded : undefined)

  const left = ids.filter((id) => LEFT.has(id))
  const right = ids.filter((id) => !LEFT.has(id))
  const button = (id: ControlId, side: 'left' | 'right') => {
    const focused = focus === id
    const text = resting(id)
    const colours = id === 'live'
      ? { background: P2.behind, color: P2.onBehind, boxShadow: focused ? '0 0 0 4px rgba(252, 252, 255, 0.55)' : 'none' }
      : focused
        ? { background: P2.focus, color: P2.onFocus, boxShadow: P2_FOCUS_RING }
        : id === 'record' && state.recording
          ? { background: P2.recButton, color: P2.recIcon }
          : id === 'mute' && state.muted
            ? { background: P2.recButton, color: P2.liveText }
            : id === 'remind' && state.reminded
              ? { background: P2.selectedStrong, color: P2.text }
              : { background: 'transparent', color: P2.text }
    const on = pressed(id)
    // De två sista verktygen står vid skärmkanten: deras bubbla högerställs så den inte sticker ut.
    const edge = right.indexOf(id) >= right.length - 2
    return (
      // En <div> och inte en <button>: appens TV-regel för knappar skriver över höjd och luft.
      <div
        key={id}
        role="button"
        data-p2-control={id}
        data-p2-focused={focused ? '1' : undefined}
        aria-label={name(id)}
        aria-pressed={on === undefined ? undefined : on}
        onClick={onPress ? () => onPress(id) : undefined}
        style={{ position: 'relative', flex: 'none', height: size.button, minWidth: size.button, padding: `0 ${text ? (tv ? 22 : 14) : tv ? 17 : 10}px`, boxSizing: 'border-box', borderRadius: size.buttonRadius, fontSize: tv ? 21 : 14, fontWeight: tv ? 600 : 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: tv ? 12 : 8, whiteSpace: 'nowrap', cursor: 'pointer', transition: 'background .15s, color .15s', fontVariantNumeric: 'tabular-nums', ...colours }}
      >
        <P2Icon name={id === 'pause' && paused ? 'play' : id === 'remind' && state.reminded ? 'check' : ICON[id]} size={size.icon} />
        {text ? <span data-p2-resting="">{text}</span> : null}
        {/* Namnet i en bubbla ovanför knappen i fokus. Go live bär redan sin text i raden. */}
        {focused && id !== 'live' ? (
          <span data-p2-label="" style={{ position: 'absolute', bottom: size.button + (tv ? 14 : 8), ...(side === 'left' ? { left: 0 } : edge ? { right: 0 } : { left: '50%', transform: 'translateX(-50%)' }), maxWidth: tv ? 760 : 420, overflow: 'hidden', textOverflow: 'ellipsis', padding: tv ? '10px 18px' : '5px 10px', borderRadius: tv ? 12 : 8, ...glassSurface(surface), color: P2.text, fontSize: tv ? 21 : 13, fontWeight: 500, pointerEvents: 'none' }}>{name(id)}</span>
        ) : null}
      </div>
    )
  }

  return (
    <div data-testid="p2-controls" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tv ? 40 : 16, height: size.button }}>
      <div data-testid="p2-left" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: tv ? 10 : 6 }}>
        {left.filter((id) => id !== 'mute').map((id) => button(id, 'left'))}
        {live ? (
          <div data-testid="p2-live" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: tv ? 12 : 8, height: size.button, padding: tv ? '0 18px' : '0 12px', fontSize: tv ? 23 : 14, fontWeight: 600, color: P2.liveText }}>
            <span style={{ width: tv ? 13 : 9, height: tv ? 13 : 9, borderRadius: '50%', background: P2.live }} />{tt('live')}
          </div>
        ) : null}
        {left.includes('mute') ? <span aria-hidden="true" style={{ flex: 'none', width: 1, height: tv ? 30 : 22, margin: tv ? '0 8px' : '0 6px', background: P2.lineEdge }} /> : null}
        {left.includes('mute') ? button('mute', 'left') : null}
      </div>
      <div data-testid="p2-tools" style={{ display: 'flex', alignItems: 'center', gap: tv ? 6 : 4, minWidth: 0 }}>
        {right.map((id) => button(id, 'right'))}
      </div>
    </div>
  )
}
