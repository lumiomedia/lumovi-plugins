import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { __resetForTests } from '@/lib/plugin-sdk'
import { dueReminders, getReminders, reminderId, replaceSportReminders, toggleReminder } from '../reminders'
import { KICKOFF_LEAD_MS, SPORT_ALERT_START_DELAY_MS, __resetSportAlertsForTests, isLaterReplay, kickoffReminders, kickoffWants, recordLiveAirings, startSportAlertSync, syncKickoffReminders } from './sport-alerts'
import { getFollows, getSportSettings, setFollowRecord, setSportSettings, toggleFollow } from './sport-store'
import { buildSportCtx } from './sport-ctx'
import type { LiveTvModel } from '../live-tv-model'
import type { TvNav } from '../tv/tv-shell'
import { sourceChannel } from './sport-model'
import { HOUR, MIN, fxDay, fxMatch, stubSportDays } from './__sport-fixture'
import { localDayKey, shiftDay } from './sport-epg'
import { fxSource } from './__sport-fixture'

beforeEach(() => { __resetForTests(); __resetSportAlertsForTests() })

const now = Date.now()
const hammarby = { sport: 'football' as const, kind: 'team' as const, key: 'hammarby', name: 'Hammarby' }

describe('kickoffReminders', () => {
  it('följd kommande match → påminnelse på bästa källan med vald förvarning', () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    const [r, ...rest] = kickoffReminders([fxDay('d', [m])], [hammarby], '15', {}, now)
    expect(rest).toEqual([])
    expect(r).toMatchObject({ origin: 'sport', leadMs: 15 * MIN, title: 'AIK - Hammarby', start: m.start, channelName: 'TV4 Fotboll FHD SE' })
    expect(r!.id).toBe(reminderId(sourceChannel(m.sources[0]!), { start: m.start }))
    expect(kickoffReminders([fxDay('d', [m])], [hammarby], 'kickoff', {}, now)[0]!.leadMs).toBe(KICKOFF_LEAD_MS.kickoff)
  })
  it('inget för ofölj, avslutade, pågående, repriser eller avstängd notis', () => {
    const m = fxMatch({ start: now + HOUR })
    expect(kickoffReminders([fxDay('d', [m])], [], '15', {}, now)).toEqual([])
    expect(kickoffReminders([fxDay('d', [m])], [hammarby], 'off', {}, now)).toEqual([])
    expect(kickoffReminders([fxDay('d', [fxMatch({ start: now - 10 * MIN })])], [hammarby], '15', {}, now)).toEqual([])
    expect(kickoffReminders([fxDay('d', [fxMatch({ start: now + HOUR, rerun: true })])], [hammarby], '15', {}, now)).toEqual([])
    expect(kickoffReminders([null], [hammarby], '15', {}, now)).toEqual([])
  })
})

describe('klockan per lag (Mina lag på telefon)', () => {
  it('lagets egen klocka vinner över den allmänna; Av på laget tystar bara det laget', () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    expect(kickoffReminders([fxDay('d', [m])], [{ ...hammarby, alert: 'kickoff' }], '15', {}, now)[0]!.leadMs).toBe(0)
    expect(kickoffReminders([fxDay('d', [m])], [{ ...hammarby, alert: '15' }], 'off', {}, now)[0]!.leadMs).toBe(15 * MIN)
    expect(kickoffReminders([fxDay('d', [m])], [{ ...hammarby, alert: 'off' }], '15', {}, now)).toEqual([])
  })
  it('två följda på samma match: den tidigaste förvarningen gäller', () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    const aik = { sport: 'football' as const, kind: 'team' as const, key: 'aik', name: 'AIK', alert: 'kickoff' as const }
    expect(kickoffReminders([fxDay('d', [m])], [aik, { ...hammarby, alert: '15' }], 'off', {}, now)[0]!.leadMs).toBe(15 * MIN)
  })
  it('synken körs när ett lag har egen klocka trots att den allmänna är av', async () => {
    toggleFollow({ ...hammarby, alert: '15' })
    setSportSettings({ alert: 'off' })
    stubSportDays({ [localDayKey(now)]: [fxMatch({ start: now + HOUR })] })
    await syncKickoffReminders(now)
    expect(getReminders(now).filter((r) => r.origin === 'sport')).toHaveLength(1)
  })
})

describe('replaceSportReminders', () => {
  it('manuell påminnelse på samma program ger ingen dubblett, och avföljning tar bara bort den automatiska', () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    const channel = sourceChannel(m.sources[0]!)
    toggleReminder(channel, { title: 'AIK - Hammarby', start: m.start, stop: m.stop }, now)
    const other = fxMatch({ id: 'other', home: 'Bajen', away: 'Hammarby', start: now + 5 * HOUR, sources: [{ ...m.sources[0]!, channelKey: 'B::http://x/B', name: 'B', url: 'http://x/B', programmeStart: now + 5 * HOUR }] })
    replaceSportReminders(kickoffReminders([fxDay('d', [m, other])], [hammarby], '15', {}, now), now)
    const list = getReminders(now)
    expect(list).toHaveLength(2)
    expect(list.filter((r) => r.origin === 'sport').map((r) => r.channelName)).toEqual(['B'])
    replaceSportReminders([], now)
    expect(getReminders(now).map((r) => r.origin ?? 'manual')).toEqual(['manual'])
  })
  it('förvarningen per påminnelse styr när den förfaller', () => {
    const at = fxMatch({ start: now + 20 * MIN })
    replaceSportReminders(kickoffReminders([fxDay('d', [at])], [hammarby], 'kickoff', {}, now), now)
    expect(dueReminders(now + 19 * MIN)).toHaveLength(0)
    replaceSportReminders(kickoffReminders([fxDay('d', [at])], [hammarby], '15', {}, now), now)
    expect(dueReminders(now + 6 * MIN)).toHaveLength(1)
  })
})

describe('syncKickoffReminders', () => {
  it('utan följda görs inget anrop alls', async () => {
    const spy = stubSportDays({})
    await syncKickoffReminders(now)
    expect(spy).not.toHaveBeenCalled()
  })
  it('med följda läses idag och imorgon (och gårdagen en gång per dag) och påminnelserna skrivs', async () => {
    toggleFollow(hammarby)
    setSportSettings({ alert: '15' })
    const spy = stubSportDays({ [localDayKey(now)]: [fxMatch({ start: now + HOUR })] })
    await syncKickoffReminders(now)
    expect(spy).toHaveBeenCalledTimes(3)
    expect(getReminders(now).filter((r) => r.origin === 'sport')).toHaveLength(1)
  })
})

describe('startSportAlertSync', () => {
  const setVisibility = (state: 'visible' | 'hidden') => {
    Object.defineProperty(document, 'visibilityState', { value: state, configurable: true })
    document.dispatchEvent(new Event('visibilitychange'))
  }
  afterEach(() => {
    vi.useRealTimers()
    Reflect.deleteProperty(document, 'visibilityState')
  })

  it('väntar en stund efter start innan dagen läses', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    toggleFollow(hammarby)
    const spy = stubSportDays({})
    const stop = startSportAlertSync()
    await vi.advanceTimersByTimeAsync(SPORT_ALERT_START_DELAY_MS - 1000)
    expect(spy).not.toHaveBeenCalled()
    await vi.advanceTimersByTimeAsync(1000)
    expect(spy).toHaveBeenCalledTimes(3)
    stop()
  })
  it('läser aldrig i bakgrunden — körs igen när appen blir synlig', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    toggleFollow(hammarby)
    const spy = stubSportDays({})
    setVisibility('hidden')
    const stop = startSportAlertSync()
    await vi.advanceTimersByTimeAsync(SPORT_ALERT_START_DELAY_MS + 3 * 30 * MIN)
    setSportSettings({ alert: 'kickoff' })
    await vi.advanceTimersByTimeAsync(0)
    expect(spy).not.toHaveBeenCalled()
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(spy).toHaveBeenCalledTimes(3)
    stop()
  })
  it('synlig före fördröjningen startar inget i förtid', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
    toggleFollow(hammarby)
    const spy = stubSportDays({})
    const stop = startSportAlertSync()
    setVisibility('hidden')
    setVisibility('visible')
    await vi.advanceTimersByTimeAsync(0)
    expect(spy).not.toHaveBeenCalled()
    stop()
  })
})

describe('avbockad automatisk påminnelse', () => {
  it('Påminn av på en följd match överlever nästa synk, och på igen ger en påminnelse', async () => {
    toggleFollow(hammarby)
    setSportSettings({ alert: '15' })
    const m = fxMatch({ start: now + 2 * HOUR })
    stubSportDays({ [localDayKey(now)]: [m] })
    await syncKickoffReminders(now)
    const ctxFor = () => buildSportCtx({
      model: { nowMs: now, lists: [] } as unknown as LiveTvModel,
      nav: {} as TvNav,
      tt: (k) => k,
      locale: 'sv',
      follows: getFollows(),
      overrides: {},
      settings: getSportSettings(),
      reminders: getReminders(now),
      openMatch: () => {},
      openFollowPicker: () => {},
    })
    expect(ctxFor().isReminded(m)).toBe(true)
    ctxFor().toggleRemind(m)
    expect(ctxFor().isReminded(m)).toBe(false)
    await syncKickoffReminders(now)
    expect(ctxFor().isReminded(m)).toBe(false)
    ctxFor().toggleRemind(m)
    await syncKickoffReminders(now)
    expect(ctxFor().isReminded(m)).toBe(true)
  })
})

describe('spela in matcher (följningens record)', () => {
  it('kickoffWants: bara följningar med record, en per match, med följningens id', () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    expect(kickoffWants([fxDay('d', [m])], [hammarby], {}, now)).toEqual([])
    const wants = kickoffWants([fxDay('d', [m])], [{ ...hammarby, record: true }], {}, now)
    expect(wants).toHaveLength(1)
    expect(wants[0]).toMatchObject({ originId: 'football:team:hammarby', reminder: { title: 'AIK - Hammarby', start: m.start, origin: 'sport' } })
    const aik = { sport: 'football' as const, kind: 'team' as const, key: 'aik', name: 'AIK', record: true }
    expect(kickoffWants([fxDay('d', [m])], [aik, { ...hammarby, record: true }], {}, now)).toHaveLength(1)
  })
  it('kickoffWants: spelade, repriser, utan källa eller utan dag ger inget', () => {
    const rec = { ...hammarby, record: true }
    expect(kickoffWants([fxDay('d', [fxMatch({ start: now - 10 * MIN })])], [rec], {}, now)).toEqual([])
    expect(kickoffWants([fxDay('d', [fxMatch({ start: now + HOUR, rerun: true })])], [rec], {}, now)).toEqual([])
    expect(kickoffWants([fxDay('d', [{ ...fxMatch({ start: now + HOUR }), sources: [] }])], [rec], {}, now)).toEqual([])
    expect(kickoffWants([null], [rec], {}, now)).toEqual([])
  })
  it('record oberoende av klockan: Av på klockan + record ger inspelning men ingen påminnelse', () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    const f = { ...hammarby, alert: 'off' as const, record: true }
    expect(kickoffReminders([fxDay('d', [m])], [f], 'off', {}, now)).toEqual([])
    expect(kickoffWants([fxDay('d', [m])], [f], {}, now)).toHaveLength(1)
  })
  it('setFollowRecord sparar och gammal lagring saknar fältet', () => {
    toggleFollow(hammarby)
    expect(getFollows()[0].record).toBeUndefined()
    setFollowRecord(hammarby, true)
    expect(getFollows()[0].record).toBe(true)
    setFollowRecord(hammarby, false)
    expect(getFollows()[0].record).toBeUndefined()
  })
  it('när sista inspelande följningen slutar spela in städas planerade bort — en gång', async () => {
    const m = fxMatch({ start: now + 2 * HOUR })
    stubSportDays({ [localDayKey(now)]: [m] })
    const reconcile = vi.fn(async () => 'ok' as const)
    toggleFollow({ ...hammarby, alert: 'off' })
    setFollowRecord(hammarby, true)
    setSportSettings({ ...getSportSettings(), alert: 'off' })
    await syncKickoffReminders(now, { reconcile })
    expect(reconcile).toHaveBeenLastCalledWith('sport', [expect.objectContaining({ originId: 'football:team:hammarby' })], expect.anything())
    setFollowRecord(hammarby, false)
    await syncKickoffReminders(now, { reconcile })
    expect(reconcile).toHaveBeenLastCalledWith('sport', [], expect.anything())
    reconcile.mockClear()
    await syncKickoffReminders(now, { reconcile })
    expect(reconcile).not.toHaveBeenCalled()
  })
})


describe('repris en annan dag (Arsenal - Man City, 2026-11-30)', () => {
  // Jerrys tablå: livesändningen i går hade live-markering, sändningarna i dag
  // saknade den men var ändå `rerun: false`.
  const live = (start: number) => fxMatch({ start, sources: [fxSource('V Sport Premium FHD SE', { programmeStart: start, programmeStop: start + 2 * HOUR, liveFlag: true })] })
  const replay = (start: number) => fxMatch({ start, sources: [fxSource('Sky Sports Premier League', { programmeStart: start, programmeStop: start + 2 * HOUR, liveFlag: false })] })

  it('ingen notis för en sändning utan markering dagen efter livesändningen', async () => {
    toggleFollow(hammarby)
    setSportSettings({ alert: '15' })
    const today = localDayKey(now)
    stubSportDays({
      [shiftDay(today, -1)]: [live(now - 23 * HOUR)],
      [today]: [replay(now + HOUR)],
    })
    await syncKickoffReminders(now)
    expect(getReminders(now).filter((r) => r.origin === 'sport')).toEqual([])
  })

  it('minnet bär över till nästa dag även när gårdagen inte går att läsa', () => {
    const seen = recordLiveAirings({}, [fxDay('d', [live(now - 30 * HOUR)])], [hammarby], now)
    expect(isLaterReplay(replay(now + 10 * HOUR), seen)).toBe(true)
    expect(kickoffReminders([fxDay('d', [replay(now + HOUR)])], [hammarby], '15', {}, now, {}, seen)).toEqual([])
  })

  it('förprogram och sen start inom tre timmar är samma sändning, och en markerad sändning är aldrig repris', () => {
    const seen = recordLiveAirings({}, [fxDay('d', [live(now)])], [hammarby], now)
    expect(isLaterReplay(replay(now + 2 * HOUR), seen)).toBe(false)
    expect(isLaterReplay(live(now + 24 * HOUR), seen)).toBe(false)
    // Utan någon livesändning i minnet: som förut (appens egen rerun-flagga gäller).
    expect(isLaterReplay(replay(now + 24 * HOUR), {})).toBe(false)
  })

  it('minnet är bara följda matcher och glömmer efter fem dagar', () => {
    const other = fxMatch({ start: now, home: 'Arsenal', away: 'Chelsea' })
    expect(recordLiveAirings({}, [fxDay('d', [other])], [hammarby], now)).toEqual({})
    const seen = recordLiveAirings({}, [fxDay('d', [live(now)])], [hammarby], now)
    expect(recordLiveAirings(seen, [], [hammarby], now + 6 * 24 * HOUR)).toEqual({})
  })
})
