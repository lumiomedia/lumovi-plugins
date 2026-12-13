import { channelKey, type M3uChannel } from './live-tv-data'
import { streamAddress } from './recently-added'

/**
 * KANALSORTERING (Live TV-listan 2026-12-13). Bara visningsordningen: kanalens
 * nummer räknas på spellistans ordning och ändras inte av sorteringen.
 *
 * - playlist: källans ordning (standard)
 * - name: A–Ö på visningsnamnet
 * - number: kanalnumret ur indexet
 * - newest: högst ström-id först (samma källa som raden Nyligen tillagda);
 *   kanaler utan id i adressen sist, i spellistans ordning
 * - watched: flest tittningar först; osedda sist, i spellistans ordning
 */
export const CHANNEL_SORTS = ['playlist', 'name', 'number', 'newest', 'watched'] as const
export type ChannelSort = (typeof CHANNEL_SORTS)[number]

export function sanitizeChannelSort(raw: unknown): ChannelSort {
  return (CHANNEL_SORTS as readonly unknown[]).includes(raw) ? (raw as ChannelSort) : 'playlist'
}

export function nextChannelSort(current: ChannelSort): ChannelSort {
  return CHANNEL_SORTS[(CHANNEL_SORTS.indexOf(current) + 1) % CHANNEL_SORTS.length]
}

const collator = typeof Intl !== 'undefined' ? new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' }) : null

export function sortChannels<T extends M3uChannel>(
  channels: readonly T[],
  mode: ChannelSort,
  ctx: { numberOf: (channel: T) => number | null; watchCounts: Readonly<Record<string, number>> },
): T[] {
  if (mode === 'playlist') return channels as T[]
  // Stabil sortering: indexet är sista utslaget, så lika poster behåller spellistans ordning.
  const decorated = channels.map((channel, index) => ({ channel, index, sortKey: keyFor(channel, mode, ctx) }))
  decorated.sort((a, b) => compare(a.sortKey, b.sortKey) || a.index - b.index)
  return decorated.map((d) => d.channel)
}

type SortKey = string | number | null

function keyFor<T extends M3uChannel>(channel: T, mode: ChannelSort, ctx: { numberOf: (channel: T) => number | null; watchCounts: Readonly<Record<string, number>> }): SortKey {
  switch (mode) {
    case 'name':
      return channel.name
    case 'number':
      return ctx.numberOf(channel)
    case 'newest': {
      const id = streamAddress(channel.url)?.id
      return id === undefined ? null : -id
    }
    case 'watched': {
      const count = ctx.watchCounts[channelKey(channel)] ?? 0
      return count > 0 ? -count : null
    }
    default:
      return null
  }
}

/** null sist; strängar med collator, tal stigande. */
function compare(a: SortKey, b: SortKey): number {
  if (a === null || b === null) return a === b ? 0 : a === null ? 1 : -1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return collator ? collator.compare(String(a), String(b)) : String(a).localeCompare(String(b))
}

export function channelSortLabelKey(mode: ChannelSort): 'groupOrderPlaylist' | 'groupOrderName' | 'channelSortNumber' | 'channelSortNewest' | 'channelSortWatched' {
  switch (mode) {
    case 'name': return 'groupOrderName'
    case 'number': return 'channelSortNumber'
    case 'newest': return 'channelSortNewest'
    case 'watched': return 'channelSortWatched'
    default: return 'groupOrderPlaylist'
  }
}
