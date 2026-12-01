import type { PluginSettingsRow } from '@/lib/plugin-sdk'
import type { DeviceState } from '../../_shared/tracker-kit/device-auth'
import type { PrefKind } from '../../_shared/tracker-kit/prefs'
import type { StatusState } from '../../_shared/tracker-kit/status'
import { fill, fillBoth, S, type Text } from './strings'

export interface TvView {
  status: StatusState
  prefs: Record<PrefKind, boolean>
  hasAuth: boolean
  device: DeviceState
  /** Importkortet (import-card.ts) ska visas. */
  offerImport: boolean
  now: number
}

export interface TvActions {
  setPref(kind: PrefKind, on: boolean): void
  syncNow(): void
  connect(): void
  cancelConnect(): void
  disconnect(): void
  openImport(): void
  dismissImport(): void
  openWetrakr(): void
}

const clock = (ms: number) => new Date(ms).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
const same = (s: string): Text => ({ en: s, sv: s, de: s, fr: s, es: s })

export function countdown(msLeft: number): string {
  const s = Math.max(0, Math.ceil(msLeft / 1000))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function isConnected(view: Pick<TvView, 'hasAuth' | 'status'>): boolean {
  return view.hasAuth && view.status.connection !== 'bad-key'
}

export function connectionTitle(status: StatusState, hasAuth: boolean): Text {
  if (status.connection === 'bad-key') return S.badKey
  if (!hasAuth) return S.notConnected
  if (status.connection === 'offline') return S.offline
  if (status.connection === 'checking') return S.checking
  return status.username ? fillBoth(S.connectedAs, { name: status.username }) : S.connected
}

export function changesText(n: number): Text {
  if (n === 0) return S.changesNone
  if (n === 1) return S.changesOne
  return fillBoth(S.changesMany, { n })
}

export function syncText(status: StatusState, now: number): Text {
  if (status.pausedUntil > now) return fillBoth(S.pausedUntil, { time: clock(status.pausedUntil) })
  if (status.syncing) return S.syncingLong
  if (!status.lastSyncAt) return S.neverSynced
  const changes = changesText(status.lastChanges)
  const time = clock(status.lastSyncAt)
  const out = {} as Text
  for (const l of ['en', 'sv', 'de', 'fr', 'es'] as const) out[l] = fill(S.lastSync[l], { time, changes: changes[l] })
  return out
}

/** Felet från enhetsflödet som text: kända koder översätts, annat visas som det är. */
export function deviceErrorText(error: string | undefined): Text {
  if (error === 'too_many_requests') return S.errorTooManyCodes
  return error ? same(error) : S.deviceError
}

function deviceRows(view: TvView, actions: TvActions): PluginSettingsRow[] {
  const { device } = view
  switch (device.phase) {
    case 'waiting':
      if (!device.userCode) return [{ t: 'note', text: S.checking }]
      return [
        { t: 'qr', label: S.deviceCode, hint: S.deviceScanHint, value: device.userCode, url: device.verificationUriComplete ?? device.verificationUri ?? 'https://wetrakr.com/activate' },
        { t: 'note', text: fillBoth(S.deviceWaiting, { time: countdown((device.expiresAt ?? view.now) - view.now) }) },
        { t: 'action', label: S.cancel, run: actions.cancelConnect },
      ]
    case 'checking':
      return [{ t: 'note', text: S.deviceChecking }]
    case 'expired':
    case 'denied':
    case 'error':
      return [
        { t: 'note', text: device.phase === 'expired' ? S.deviceExpired : device.phase === 'denied' ? S.deviceDenied : deviceErrorText(device.error) },
        { t: 'action', label: S.deviceNewCode, run: actions.connect },
      ]
    default:
      return []
  }
}

/** Samma inställningar som skrivbordssektionen, som typade rader för TV-skalet. */
export function buildTvRows(view: TvView, actions: TvActions): PluginSettingsRow[] {
  const rows: PluginSettingsRow[] = [{ t: 'eyebrow', label: S.tvAccount }]
  const flow = deviceRows(view, actions)
  if (flow.length > 0) return [...rows, ...flow]

  if (!isConnected(view)) {
    const bad = view.status.connection === 'bad-key'
    rows.push({ t: 'action', label: S.connect, hint: bad ? S.badKeyBody : S.tvConnectHint, value: bad ? S.badKey : undefined, danger: bad, run: actions.connect })
    return rows
  }

  rows.push(
    { t: 'action', label: S.pluginName, hint: S.tvConnectedHint, value: connectionTitle(view.status, view.hasAuth) },
    { t: 'action', label: S.disconnect, danger: true, run: actions.disconnect, confirm: { title: S.disconnect, body: S.disconnectConfirmBody, confirmLabel: S.disconnect } },
  )
  if (view.offerImport) {
    rows.push(
      { t: 'eyebrow', label: S.importTitle },
      { t: 'action', label: S.importOpen, hint: S.importBody, run: actions.openImport },
      { t: 'action', label: S.importDismiss, run: actions.dismissImport },
    )
  }
  const paused = view.status.pausedUntil > view.now
  rows.push(
    { t: 'eyebrow', label: S.whatSyncs },
    { t: 'toggle', label: S.scrobble, hint: S.scrobbleHintTv, value: view.prefs.scrobble, set: (v) => actions.setPref('scrobble', v) },
    { t: 'toggle', label: S.syncWatched, hint: S.syncWatchedHintTv, value: view.prefs.watched, set: (v) => actions.setPref('watched', v) },
    { t: 'toggle', label: S.syncWatchlist, hint: S.syncWatchlistHintTv, value: view.prefs.watchlist, set: (v) => actions.setPref('watchlist', v) },
    { t: 'note', text: syncText(view.status, view.now) },
  )
  if (!paused) rows.push({ t: 'action', label: S.syncNow, value: view.status.syncing ? S.syncing : undefined, run: actions.syncNow })
  rows.push({ t: 'action', label: S.dataFromWetrakr, value: same('wetrakr.com'), run: actions.openWetrakr })
  return rows
}
