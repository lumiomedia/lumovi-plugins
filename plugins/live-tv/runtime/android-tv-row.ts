import * as hostSdk from '@/lib/plugin-sdk'
import { getPinnedLiveTvKeys, onPinnedLiveTvKeysChanged } from './live-tv-data'
import { getChannelOverrides, onChannelOverridesChanged } from './channel-overrides'
import { getLockedChannelKeys, getLockedGroups, inLockedGroup, onChannelLocksChanged, onLockedGroupsChanged } from './channel-locks'
import { resolveChannelKeys } from './channel-resolver'
import { homeRowChannelKeys } from './home-rows/channel-home-rows'
import { LIVE_TV_BROWSE_PAGE_ID, encodeChannelParams } from './live-tv-shell'

/*
  LIVE TV PÅ ANDROID TV:S STARTSKÄRM (2026-12-13): favoritkanalerna som en
  egen kanal på systemets startskärm. Värden sköter transporten
  (lib/tv-channel-row.ts → LiveRowBridge.kt) och gör ingenting utanför en
  Android TV; en äldre värd saknar bryggan helt.

  Startskärmens databas läses av systemet, så kanalnyckeln (med strömadressen
  och inloggningen) lämnar aldrig pluginet: kortet bär en hash av nyckeln, och
  ett tryck slås upp mot favoriterna igen. Låsta kanaler (egen spärr eller
  låst grupp) visas inte där — namnet syns för alla som tittar på TV:n.
*/

export interface TvRowItem { id: string; title: string; logoUrl: string | null }

type Host = {
  syncTvChannelRow?: (items: TvRowItem[]) => Promise<boolean>
  onTvChannelRowOpen?: (listener: (id: string) => void) => () => void
  requestOpenBrowsePage?: (request: { pageId: string; params?: Record<string, string> }) => void
}
const host = (): Host => hostSdk as unknown as Host

const MAX = 20
const DEBOUNCE_MS = 2000
/** Samma lista igen så här ofta: värden skickar den vidare och TV:n återskapar en raderad kanal. */
const RESEND_MS = 30 * 60_000

/** FNV-1a 32 bit från ett eget frö (Math.imul: inga BigInt i bunten). */
function fnv32(bytes: Uint8Array, seed: number): string {
  let hash = seed >>> 0
  for (const byte of bytes) {
    hash ^= byte
    hash = Math.imul(hash, 0x01000193) >>> 0
  }
  return hash.toString(16).padStart(8, '0')
}

/** Opakt, stabilt id per kanalnyckel: två 32-bitars FNV-1a med olika frön. */
export function channelRowId(key: string): string {
  const bytes = new TextEncoder().encode(key)
  return `ch-${fnv32(bytes, 0x811c9dc5)}${fnv32(bytes, 0x050c5d1f)}`
}

function favouriteKeys(): string[] {
  return homeRowChannelKeys('favorites', { pinned: getPinnedLiveTvKeys(), history: [], hidden: getChannelOverrides().hidden, count: MAX * 2 })
}

async function buildItems(): Promise<TvRowItem[]> {
  const keys = favouriteKeys()
  if (keys.length === 0) return []
  const locked = new Set(getLockedChannelKeys())
  const channels = await resolveChannelKeys(keys)
  return channels
    .filter((channel) => !locked.has(channel.key) && !inLockedGroup(channel.group, getLockedGroups()))
    .slice(0, MAX)
    .map((channel) => ({ id: channelRowId(channel.key), title: channel.name, logoUrl: channel.logo ?? null }))
}

async function openById(id: string): Promise<void> {
  const open = host().requestOpenBrowsePage
  if (typeof open !== 'function') return
  const key = favouriteKeys().find((k) => channelRowId(k) === id)
  if (!key) return
  const [channel] = await resolveChannelKeys([key])
  if (!channel) return
  // Spelas via skalets play(): en kanal som låsts sedan synken frågar efter PIN.
  open({ pageId: LIVE_TV_BROWSE_PAGE_ID, params: { view: 'hub', autoplay: '1', ...encodeChannelParams(channel) } })
}

/** Startas en gång när pluginet laddas (index.ts). Returnerar avregistreringen. */
export function startAndroidTvChannelRow(): () => void {
  const { syncTvChannelRow, onTvChannelRowOpen } = host()
  if (typeof window === 'undefined' || typeof syncTvChannelRow !== 'function') return () => {}
  let timer: ReturnType<typeof setTimeout> | undefined
  let stopped = false
  const push = () => {
    if (stopped) return
    void buildItems()
      .then((items) => { if (!stopped) return syncTvChannelRow(items) })
      .catch(() => {})
  }
  const schedule = () => {
    clearTimeout(timer)
    timer = setTimeout(push, DEBOUNCE_MS)
  }
  schedule()
  const resend = setInterval(push, RESEND_MS)
  const offs = [
    onPinnedLiveTvKeysChanged(schedule),
    onChannelOverridesChanged(schedule),
    onChannelLocksChanged(schedule),
    onLockedGroupsChanged(schedule),
  ]
  if (typeof onTvChannelRowOpen === 'function') offs.push(onTvChannelRowOpen((id) => { void openById(id) }))
  return () => {
    stopped = true
    clearTimeout(timer)
    clearInterval(resend)
    for (const off of offs) off()
  }
}
