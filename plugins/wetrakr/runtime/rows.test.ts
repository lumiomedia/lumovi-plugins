import { describe, expect, it, vi } from 'vitest'
import type { StatusState } from '../../_shared/tracker-kit/status'
import { buildTvRows, type TvView } from './rows'
import { S } from './strings'

const status = (over: Partial<StatusState> = {}): StatusState => ({ connection: 'ok', username: 'walter', supporter: false, accountKey: '44', lastSyncAt: null, lastChanges: 0, pausedUntil: 0, syncing: false, ...over })
const view = (over: Partial<TvView> = {}): TvView => ({ status: status(), prefs: { scrobble: true, watched: true, watchlist: false }, hasAuth: true, device: { phase: 'idle' }, offerImport: false, now: 1_000, ...over })
const actions = () => ({ setPref: vi.fn(), syncNow: vi.fn(), connect: vi.fn(), cancelConnect: vi.fn(), disconnect: vi.fn(), openImport: vi.fn(), dismissImport: vi.fn(), openWetrakr: vi.fn() })
const labels = (rows: ReturnType<typeof buildTvRows>) => rows.map((r) => ('label' in r ? (r.label as { en: string }).en : (r as { text: { en: string } }).text.en))

describe('buildTvRows', () => {
  it('frånkopplad: Anslut startar enhetsflödet', () => {
    const a = actions()
    const rows = buildTvRows(view({ hasAuth: false, status: status({ connection: 'none' }) }), a)
    const connect = rows.find((r) => r.t === 'action' && (r.label as { en: string }).en === S.connect.en) as { run: () => void }
    connect.run()
    expect(a.connect).toHaveBeenCalled()
  })

  it('väntande kod: QR mot wetrakr.com/activate med koden, nedräkning och Avbryt', () => {
    const rows = buildTvRows(view({ hasAuth: false, device: { phase: 'waiting', userCode: 'K7PX4M', verificationUri: 'https://wetrakr.com/activate', verificationUriComplete: 'https://wetrakr.com/activate?user_code=K7PX4M', expiresAt: 61_000 } }), actions())
    expect(rows.find((r) => r.t === 'qr')).toMatchObject({ value: 'K7PX4M', url: 'https://wetrakr.com/activate?user_code=K7PX4M' })
    expect(labels(rows).some((l) => l.includes('1:00'))).toBe(true)
    expect(labels(rows)).toContain(S.cancel.en)
  })

  it('för många koder visas som egen text', () => {
    const rows = buildTvRows(view({ hasAuth: false, device: { phase: 'error', error: 'too_many_requests' } }), actions())
    expect(labels(rows)).toContain(S.errorTooManyCodes.en)
  })

  it('ansluten: konto, reglage, Synka nu, Koppla från och raden Data från WeTrakr som öppnar wetrakr.com', () => {
    const a = actions()
    const rows = buildTvRows(view(), a)
    const l = labels(rows)
    expect(l).toEqual(expect.arrayContaining([S.pluginName.en, S.scrobble.en, S.syncWatched.en, S.syncWatchlist.en, S.syncNow.en, S.disconnect.en, S.dataFromWetrakr.en]))
    const attribution = rows.find((r) => r.t === 'action' && (r.label as { en: string }).en === S.dataFromWetrakr.en) as { run: () => void }
    attribution.run()
    expect(a.openWetrakr).toHaveBeenCalled()
  })

  it('importkortet bara när det erbjuds', () => {
    expect(labels(buildTvRows(view(), actions()))).not.toContain(S.importTitle.en)
    const a = actions()
    const rows = buildTvRows(view({ offerImport: true }), a)
    expect(labels(rows)).toContain(S.importTitle.en)
    const dismiss = rows.find((r) => r.t === 'action' && (r.label as { en: string }).en === S.importDismiss.en) as { run: () => void }
    dismiss.run()
    expect(a.dismissImport).toHaveBeenCalled()
  })
})

describe('utgången inloggning (I2)', () => {
  it('utan token men med bad-key: Anslut med "anslut igen"-texten, inte som ny anslutning', () => {
    const rows = buildTvRows(view({ hasAuth: false, status: status({ connection: 'bad-key', username: null }) }), actions())
    expect(rows.find((r) => r.t === 'action')).toMatchObject({ label: S.connect, hint: S.badKeyBody, value: S.badKey, danger: true })
  })

  it('Koppla från på TV frågar med en egen text om vad som tas bort', () => {
    const rows = buildTvRows(view(), actions())
    const d = rows.find((r) => r.t === 'action' && (r.label as { en: string }).en === S.disconnect.en) as { confirm: { body: { en: string } } }
    expect(d.confirm.body).toEqual(S.disconnectConfirmBody)
  })
  it('importkortet öppnar WeTrakrs datasida', async () => {
    const { IMPORT_URL } = await import('./import-card')
    expect(IMPORT_URL).toBe('https://wetrakr.com/settings/data')
  })
})
