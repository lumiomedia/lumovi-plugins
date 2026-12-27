'use client'

import { useTvText } from '../tv-strings'
import { formatLag } from './timeline-model'
import { P2, P2_FOCUS_RING, P2_SIZE, type P2Surface } from './tokens'
import { P2Icon, type P2IconName } from './icons'
import type { ControlId } from './player-nav'

/** Knapparna i raden, i handoffens ordning. Det som saknas för kanalen utelämnas. */
export function controlIds(a: { behind: boolean; hasMatches: boolean; hasSources: boolean; hasAv: boolean; canRecord: boolean; hasMute: boolean; hasNext: boolean }): ControlId[] {
  const ids: ControlId[] = ['pause']
  // Go live läggs in direkt efter Paus när man ligger efter.
  if (a.behind) ids.push('live')
  ids.push('channels')
  if (a.hasMatches) ids.push('matches')
  ids.push('guide')
  if (a.hasAv) ids.push('av')
  if (a.hasSources) ids.push('source')
  if (a.canRecord) ids.push('record')
  ids.push('picture', 'sleep')
  // Inte i handoffens TV-rad, men saknades direkt på Mi Boxen (Jerry 2026-12-27): ljud av/på
  // och påminnelse för nästa program. Sist, så att handoffens ordning står kvar framför dem.
  if (a.hasMute) ids.push('mute')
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
 * Knappraden (handoffen): knappen i fokus är vit och fäller ut sitt namn.
 * Bara en knapp visar text — utom Go live (bär hur långt efter man ligger)
 * och sömntimern (visar tiden när den är på). Fokus styrs utifrån: på TV av
 * spelarens navigering, inte av DOM-fokus.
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
  /** Text som står kvar även utan fokus. */
  const resting = (id: ControlId): string | null => {
    if (id === 'live') return name('live')
    if (id === 'sleep') return state.sleepLabel
    if (id === 'matches' && state.matchCount) return String(state.matchCount)
    // Avstängt ljud och en satt påminnelse ska synas utan att man står på knappen.
    if (id === 'mute' && state.muted) return name('mute')
    if (id === 'remind' && state.reminded) return tt('reminderSet')
    return null
  }
  const pressed = (id: ControlId): boolean | undefined => (id === 'record' ? state.recording : id === 'sleep' ? state.sleepLabel !== null : id === 'pause' ? paused : id === 'mute' ? state.muted : id === 'remind' ? state.reminded : undefined)

  return (
    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: tv ? 40 : 16, height: size.button }}>
      <div data-testid="p2-controls" style={{ display: 'flex', alignItems: 'center', gap: tv ? 14 : 8, minWidth: 0 }}>
        {ids.map((id) => {
          const focused = focus === id
          const text = focused ? name(id) : resting(id)
          const colours = focused
            ? { background: P2.focus, color: P2.onFocus, boxShadow: P2_FOCUS_RING }
            : id === 'live'
              ? { background: P2.behind, color: P2.onBehind }
              : id === 'record' && state.recording
                ? { background: P2.recButton, color: P2.recIcon }
                : id === 'mute' && state.muted
                  ? { background: P2.recButton, color: P2.liveText }
                  : id === 'remind' && state.reminded
                    ? { background: P2.selectedStrong, color: P2.text }
                : { background: P2.surfaceTvButton, color: P2.text }
          const on = pressed(id)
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
              style={{ flex: 'none', height: size.button, minWidth: size.button, padding: `0 ${text ? (tv ? 24 : 14) : tv ? 17 : 10}px`, boxSizing: 'border-box', borderRadius: size.buttonRadius, fontSize: tv ? 21 : 14, fontWeight: tv ? 600 : 500, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: tv ? 12 : 8, whiteSpace: 'nowrap', cursor: 'pointer', transition: 'background .15s, color .15s', fontVariantNumeric: 'tabular-nums', ...colours }}
            >
              <P2Icon name={id === 'pause' && paused ? 'play' : id === 'remind' && state.reminded ? 'check' : ICON[id]} size={size.icon} />
              {text ? <span data-p2-label="">{text}</span> : null}
            </div>
          )
        })}
      </div>
      {live ? (
        <div data-testid="p2-live" style={{ flex: 'none', display: 'flex', alignItems: 'center', gap: tv ? 14 : 8, fontSize: tv ? 28 : 14, fontWeight: 600, color: P2.liveText }}>
          <span style={{ width: tv ? 16 : 9, height: tv ? 16 : 9, borderRadius: '50%', background: P2.live }} />{tt('live')}
        </div>
      ) : null}
    </div>
  )
}
