'use client'

import { createElement, useEffect, useMemo, useState, type ComponentType } from 'react'
import type { HomeRowProps, PluginContext } from '@/lib/plugin-sdk'
import type { LocalizedText } from '../lang'
import { tvText, useTvText, type TvStringKey } from '../tv/tv-strings'
import { getPinnedLiveTvKeys, onPinnedLiveTvKeysChanged, type M3uChannel } from '../live-tv-data'
import { getChannelHistory, onChannelHistoryChanged, type ChannelHistoryEntry } from '../channel-history'
import { renameChannel, useChannelOverrides } from '../channel-overrides'
import type { IndexChannel } from '../index-client'
import { resolveChannelKeys } from '../channel-resolver'
import { inLockedGroup, useLockedChannelKeys, useLockedGroups } from '../channel-locks'
import { LIVE_TV_BROWSE_PAGE_ID, encodeChannelParams } from '../live-tv-shell'

/*
  LIVE TV PÅ HEM (2026-12-13): favoritkanaler och senaste kanaler som rader i
  appens radväljare, som sportens rader (sport/home-rows/register.ts). Ingen
  visas av sig själv. Ett kort öppnar Live TV-sidan med `autoplay=1`; skalet
  spelar kanalen via `play`, alltså genom PIN-grinden för låsta kanaler.

  Kanalerna slås upp mot indexet (channel-resolver), som bara svarar för
  påslagna spellistor: en avstängd lista tar med sig sina kort.
*/

export type ChannelRowKind = 'favorites' | 'recent'

export function homeRowChannelKeys(
  kind: ChannelRowKind,
  { pinned, history, hidden, count }: { pinned: readonly string[]; history: readonly ChannelHistoryEntry[]; hidden: readonly string[]; count: number },
): string[] {
  const skip = new Set(hidden)
  const source = kind === 'favorites' ? pinned : history.map((entry) => entry.key)
  const out: string[] = []
  for (const key of source) {
    if (out.length >= count) break
    if (skip.has(key) || out.includes(key)) continue
    out.push(key)
  }
  return out
}

function useStoredKeys(kind: ChannelRowKind): { pinned: string[]; history: ChannelHistoryEntry[] } {
  const [pinned, setPinned] = useState(getPinnedLiveTvKeys)
  const [history, setHistory] = useState(getChannelHistory)
  useEffect(() => {
    if (kind === 'favorites') return onPinnedLiveTvKeysChanged(() => setPinned(getPinnedLiveTvKeys()))
    return onChannelHistoryChanged(() => setHistory(getChannelHistory()))
  }, [kind])
  return { pinned, history }
}

const TITLES: Record<ChannelRowKind, TvStringKey> = { favorites: 'homeRowFavoriteChannels', recent: 'homeRowRecentChannels' }
/** Samma täta svarta kortyta som sportens hemrader (inga gamla blå ytor). */
const CARD_BG = 'rgba(20, 21, 25, 0.94)'

export interface ChannelHomeRowProps extends HomeRowProps {
  kind: ChannelRowKind
}

export function ChannelHomeRow({ kind, onNavigate, layout = 'slider', count = 20, sliderCardWidth = 'calc((100% - 5 * 0.75rem) / 6)' }: ChannelHomeRowProps) {
  const { tt } = useTvText()
  const { pinned, history } = useStoredKeys(kind)
  const overrides = useChannelOverrides()
  const keys = useMemo(
    () => homeRowChannelKeys(kind, { pinned, history, hidden: overrides.hidden, count }),
    [kind, pinned, history, overrides.hidden, count],
  )
  const keySig = keys.join('\n')
  const [resolved, setResolved] = useState<IndexChannel[]>([])
  // Låsta kanaler (egen spärr eller låst grupp) visas inte: namn och logga
  // syns för alla vid TV:n. Uppspelningen hade ändå krävt PIN.
  const lockedKeys = useLockedChannelKeys()
  const lockedGroups = useLockedGroups()
  const channels: M3uChannel[] = resolved.filter((item) => !lockedKeys.has(item.key) && !inLockedGroup(item.group, lockedGroups))
  useEffect(() => {
    if (keys.length === 0) { setResolved([]); return }
    let live = true
    resolveChannelKeys(keys)
      .then((items) => { if (live) setResolved(items) })
      .catch(() => {})
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [keySig])

  if (keys.length === 0 || channels.length === 0) return null
  const slider = layout === 'slider'
  const width = slider ? `clamp(8.5rem, ${sliderCardWidth}, 12rem)` : '100%'
  return (
    <section data-live-tv-home-row={kind}>
      <div className="mb-4 flex items-end justify-between gap-3">
        <h2 data-home-row-title="" className="truncate font-semibold text-white" style={{ fontSize: 'var(--home-row-heading, 1.25rem)', letterSpacing: '-0.2px' }}>
          {tt(TITLES[kind])}
        </h2>
      </div>
      <div
        data-row=""
        className={slider ? 'thin-slider-scrollbar flex gap-3 overflow-x-auto pb-3' : undefined}
        style={slider ? undefined : { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(8.5rem, 1fr))', gap: '0.75rem' }}
      >
        {channels.map((raw) => {
          const channel = renameChannel(raw, overrides)
          return (
            <button
              key={channel.url}
              type="button"
              data-f=""
              data-tv-card=""
              data-testid="lt-home-channel-card"
              className="focus-card-ring"
              aria-label={channel.name}
              onClick={() => onNavigate({ pageId: LIVE_TV_BROWSE_PAGE_ID, params: { view: 'hub', autoplay: '1', ...encodeChannelParams(channel) } })}
              style={{
                width, flex: 'none', boxSizing: 'border-box', cursor: 'pointer', color: '#f8fafc', borderRadius: 14,
                padding: '0.75rem', background: CARD_BG, border: '1px solid rgba(255,255,255,0.12)',
                display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.55rem', minWidth: 0,
              }}
            >
              <span aria-hidden="true" style={{ width: '100%', aspectRatio: '16 / 9', display: 'flex', alignItems: 'center', justifyContent: 'center', borderRadius: 10, background: 'rgba(255,255,255,0.05)', overflow: 'hidden' }}>
                {channel.logo
                  ? <img src={channel.logo} alt="" loading="lazy" style={{ maxWidth: '80%', maxHeight: '70%', objectFit: 'contain' }} />
                  : <span style={{ fontSize: 'var(--st-h3, 1rem)', fontWeight: 700, color: 'rgba(248,250,252,0.7)' }}>{channel.name.slice(0, 3).toUpperCase()}</span>}
              </span>
              <span style={{ display: 'block', width: '100%', minWidth: 0, textAlign: 'center', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', fontSize: 'var(--st-body, 0.875rem)', fontWeight: 600 }}>
                {channel.name}
              </span>
            </button>
          )
        })}
      </div>
    </section>
  )
}

const LANGS = ['en', 'sv', 'de', 'fr', 'es'] as const
const both = (key: TvStringKey): LocalizedText =>
  Object.fromEntries(LANGS.map((l) => [l, tvText(l, key)])) as unknown as LocalizedText

const ROW_DEFS: ReadonlyArray<{ kind: ChannelRowKind; id: string }> = [
  { kind: 'favorites', id: 'live-tv-favorite-channels' },
  { kind: 'recent', id: 'live-tv-recent-channels' },
]

/** En stabil komponent per variant (en ny pil per rendering hade monterat om raden). */
const ROWS = Object.fromEntries(ROW_DEFS.map((def) => {
  const Row = (props: HomeRowProps) => createElement(ChannelHomeRow, { ...props, kind: def.kind })
  Row.displayName = `ChannelHomeRow(${def.kind})`
  return [def.kind, Row]
})) as Record<ChannelRowKind, ComponentType<HomeRowProps>>

export function registerChannelHomeRows(ctx: PluginContext): void {
  const host = ctx as unknown as Partial<Pick<PluginContext, 'registerHomeRow' | 'registerHomeSource'>>
  if (typeof host.registerHomeRow !== 'function' || typeof host.registerHomeSource !== 'function') return
  for (const def of ROW_DEFS) {
    const rowId = `${def.id}-row`
    host.registerHomeRow.call(ctx, { id: rowId, title: both(TITLES[def.kind]), showOnHome: false, Row: ROWS[def.kind] })
    host.registerHomeSource.call(ctx, {
      id: def.id,
      label: Object.fromEntries(LANGS.map((l) => [l, tvText(l, 'homeRowSource', { name: tvText(l, TITLES[def.kind]) })])) as unknown as LocalizedText,
      rowId,
    })
  }
}
