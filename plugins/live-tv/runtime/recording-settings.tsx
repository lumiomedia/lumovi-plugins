'use client'

import * as sdk from '@/lib/plugin-sdk'
import { requestOpenBrowsePage } from '@/lib/plugin-sdk'
import { LtChoiceRow, LtConfirm, LtNote, LtRows, LtTextRow, LtToggleRow } from './settings-ui'
import { TvConfirmPanel, TvRow } from './tv-settings-ui'
import { Heading, Row } from './tv/settings-tabs'
import { Icons, Toggle, dp } from './tv/tv-ui'
import { useTvText, type TvStringKey } from './tv/tv-strings'
import { openSupporterSettings, useFeatureLocked } from './supporter'
import { showPlusLocked } from './tv/plus-lock'
import { nextRecordEndLate, nextRecordStartEarly, setTvSettings, type TimeshiftMinutesSetting, type TvSettings } from './tv/tv-settings-store'
import { RECORD_END_LATE_OPTIONS, RECORD_KEEP_DAYS_OPTIONS, RECORD_KEEP_FREE_OPTIONS, RECORD_START_EARLY_OPTIONS, nextRecordKeepDays, type RecordEndLateMin, type RecordStartEarlyMin } from './recording-plan'
import { formatBytes, saveRecordSettings, useRecordings, type Recording, type RecordingList } from './recordings'
import { LIVE_TV_BROWSE_PAGE_ID } from './live-tv-shell'
import { setTimeshiftOnDevice, useTimeshiftOnDevice } from './timeshift-device'
import { nextTimeshiftChoice, timeshiftMinuteChoices, useTimeshiftMinuteChoices } from './timeshift'
import { getAutoRecordHere, setAutoRecordHere } from './auto-record'
import { useState } from 'react'

/** "Spela in automatiskt på den här enheten" (auto-record.ts) — enhetens eget val. */
function useAutoRecordHere(): [boolean, (on: boolean) => void] {
  const [on, setOn] = useState(() => getAutoRecordHere())
  return [on, (next: boolean) => { setAutoRecordHere(next); setOn(next) }]
}

/*
  INSPELNINGENS INSTÄLLNINGAR — samma fyra värden på tre ytor.

  Marginalerna och växlarna bor i `TvSettings` (pluginets lager, synkas med
  resten). Mappen och "håll ledigt" ägs av APPEN (`POST /api/live-tv/record/settings`):
  de gäller enheten, inte profilen, och appen behöver dem utan att pluginet är
  monterat (schemaläggaren kör i Rust).
*/

type TT = (key: TvStringKey, vars?: Record<string, string | number>) => string

type DesktopSdk = { isPluginDesktopHost?: () => boolean; pickPluginFolder?: () => Promise<string | null> }
const desktopSdk = sdk as unknown as DesktopSdk

const minutesLabel = (tt: TT, min: number) => (min === 0 ? tt('never') : tt('minutesShort', { min }))

export function recordingSummary(s: TvSettings, tt: TT): string {
  if (!s.recordingEnabled) return tt('never')
  return `${tt('settingRecordStartEarly')}: ${minutesLabel(tt, s.recordStartEarlyMin)} · ${tt('settingRecordEndLate')}: ${minutesLabel(tt, s.recordEndLateMin)}`
}

function openRecordings(): void {
  requestOpenBrowsePage({ pageId: LIVE_TV_BROWSE_PAGE_ID, params: { view: 'recordings' } })
}

/** Appens Inställningar på skrivbordet: ett kort i dragspelet. */
/** Bara Android (media3): bufferten är boxens egen, så valet är per enhet (timeshift-device.ts). */
const showDeviceTimeshift = (): boolean => sdk.isAndroidTauriEnv === true

/**
 * På Android visas EN rad "Pausa Live TV" (Jerry 2026-11-10: två rader med
 * nästan samma namn förvirrade). Raden styr enhetsflaggan; slås den på tänds
 * även den synkade inställningen, så att bufferten faktiskt gäller här.
 */
function deviceTimeshiftOn(tvSettings: TvSettings, onDevice: boolean): boolean {
  return tvSettings.timeshiftEnabled && onDevice
}
function setDeviceTimeshift(tvSettings: TvSettings, on: boolean): void {
  setTimeshiftOnDevice(on)
  if (on && !tvSettings.timeshiftEnabled) setTvSettings({ timeshiftEnabled: true })
}
function nextKeepFree(gb: number): number {
  const i = RECORD_KEEP_FREE_OPTIONS.indexOf(gb as (typeof RECORD_KEEP_FREE_OPTIONS)[number])
  return RECORD_KEEP_FREE_OPTIONS[(i + 1) % RECORD_KEEP_FREE_OPTIONS.length]
}
function keepFreeGbOf(list: { keepFreeBytes: number } | null | undefined): number {
  return list ? Math.round(list.keepFreeBytes / 1_000_000_000) : 2
}
function keepDaysLabel(tt: TT, days: number): string {
  return days === 0 ? tt('never') : tt('guideHistoryDays', { n: days })
}
/**
 * Färdiga inspelningar som ett nytt val skulle radera direkt (samma regel som
 * appens `expired_ids`: allt utom planerade och pågående, sluttid eller
 * programslut äldre än gränsen). 0 dagar = aldrig.
 */
export function recordingsDeletedBy(list: { recordings: Recording[] } | null | undefined, days: number, now = Date.now()): number {
  if (!list || days <= 0) return 0
  const cutoff = now - days * 86_400_000
  return list.recordings.filter((r) => r.status !== 'scheduled' && r.status !== 'recording' && (r.endedAt ?? r.stopAt) < cutoff).length
}

/**
 * Byte av autoradering: raderar valet befintliga inspelningar frågar raden
 * först (Jerry 2026-12-13: "utan att appen frågar först"). Annars sparas det
 * direkt.
 */
function useKeepDaysChange(list: RecordingList | null | undefined, keepFreeGb: number) {
  const [pending, setPending] = useState<{ days: number; count: number } | null>(null)
  const save = (days: number) => { void saveRecordSettings({ folder: list?.folder ?? null, keepFreeGb, keepDays: days }) }
  return {
    pending,
    request(days: number) {
      const count = recordingsDeletedBy(list, days)
      if (count > 0) setPending({ days, count })
      else save(days)
    },
    confirm() { if (pending) save(pending.days); setPending(null) },
    cancel() { setPending(null) },
  }
}

function keepDaysConfirmText(tt: TT, pending: { days: number; count: number }): string {
  return pending.count === 1
    ? tt('recordKeepDaysConfirmOne', { days: pending.days })
    : tt('recordKeepDaysConfirmMany', { n: pending.count, days: pending.days })
}

/** Radera äldsta (app 2026-12-13); null = äldre app utan valet, raden döljs. */
function deleteOldestOf(list: { deleteOldest?: boolean } | null | undefined): boolean | null {
  return typeof list?.deleteOldest === 'boolean' ? list.deleteOldest : null
}

function saveDeleteOldest(list: RecordingList | null | undefined, keepFreeGb: number, deleteOldest: boolean): void {
  void saveRecordSettings({ folder: list?.folder ?? null, keepFreeGb, deleteOldest })
}

/** Äldre appar saknar autoradering (ingen keepDays i listan): raden döljs. */
function keepDaysOf(list: { keepDays?: number } | null | undefined): number | null {
  return typeof list?.keepDays === 'number' ? list.keepDays : null
}

export function RecordingSettingsDesktop({ tvSettings, tt }: { tvSettings: TvSettings; tt: TT }) {
  const [autoHere, setAutoHere] = useAutoRecordHere()
  const onDevice = useTimeshiftOnDevice()
  // Val en äldre app inte klarar (timeshift.ts) försvinner ur raderna.
  useTimeshiftMinuteChoices()
  const { list } = useRecordings(false)
  const keepFreeGb = list ? Math.round(list.keepFreeBytes / 1_000_000_000) : 2
  const keepDays = useKeepDaysChange(list, keepFreeGb)
  const canPick = typeof desktopSdk.isPluginDesktopHost === 'function' && desktopSdk.isPluginDesktopHost() && typeof desktopSdk.pickPluginFolder === 'function'
  const pickFolder = async () => {
    const folder = await desktopSdk.pickPluginFolder?.()
    if (folder) await saveRecordSettings({ folder, keepFreeGb })
  }
  // Plus (supporter.ts): låst → EN rad med förklaringen och vägen till Supporter
  // i stället för inspelningens val. Valen ligger kvar och gäller igen med Plus.
  // Tidigare inspelningar går fortfarande att öppna; timeshift är inte Plus.
  const locked = useFeatureLocked('liveTvRecording')
  if (locked) {
    return (
      <LtRows>
        <LtChoiceRow first testId="lt-record-locked" label={`${tt('settingRecording')} · ${tt('plusBadge')}`} desc={tt('plusRecordingLocked')} options={[{ key: 'supporter', label: tt('plusOpenSupporter') }]} value="" onChange={openSupporterSettings} />
        <LtChoiceRow testId="lt-record-open" label={tt('settingRecordOpen')} options={[{ key: 'open', label: tt('railRecordings') }]} value="" onChange={openRecordings} />
        {timeshiftDesktopRows(tvSettings, tt, onDevice)}
      </LtRows>
    )
  }
  return (
    <LtRows>
      <LtToggleRow first testId="lt-record-enabled" label={tt('settingRecording')} desc={tt('settingRecordingHint')} checked={tvSettings.recordingEnabled} onChange={(recordingEnabled) => setTvSettings({ recordingEnabled })} />
      <LtToggleRow first={false} testId="lt-record-auto-here" label={tt('settingAutoRecordHere')} desc={tt('settingAutoRecordHereHint')} checked={autoHere} onChange={setAutoHere} />
      <LtTextRow
        testId="lt-record-folder"
        label={tt('settingRecordFolder')}
        value={list?.folder ?? ''}
        onChange={() => {}}
        button={canPick ? tt('settingRecordFolderPick') : undefined}
        onButton={canPick ? () => { void pickFolder() } : undefined}
      />
      {typeof list?.freeBytes === 'number' ? <LtNote>{tt('recFreeSpace', { free: formatBytes(list.freeBytes, 'en') })}</LtNote> : null}
      <LtChoiceRow
        testId="lt-record-keep-free"
        label={tt('settingRecordKeepFree')}
        options={RECORD_KEEP_FREE_OPTIONS.map((gb) => ({ key: String(gb), label: tt('gigabytes', { gb }) }))}
        value={String(keepFreeGb)}
        onChange={(key) => { void saveRecordSettings({ folder: list?.folder ?? null, keepFreeGb: Number(key) }) }}
      />
      {keepDaysOf(list) === null ? null : (
        <LtChoiceRow
          testId="lt-record-keep-days"
          label={tt('settingRecordKeepDays')}
          desc={tt('settingRecordKeepDaysHint')}
          options={RECORD_KEEP_DAYS_OPTIONS.map((d) => ({ key: String(d), label: keepDaysLabel(tt, d) }))}
          value={String(keepDaysOf(list))}
          onChange={(key) => keepDays.request(Number(key))}
        />
      )}
      {deleteOldestOf(list) === null ? null : (
        <LtToggleRow first={false} testId="lt-record-delete-oldest" label={tt('settingRecordDeleteOldest')} desc={tt('settingRecordDeleteOldestHint')} checked={deleteOldestOf(list) === true} onChange={(on) => saveDeleteOldest(list, keepFreeGb, on)} />
      )}
      {keepDays.pending ? (
        <LtConfirm
          testId="lt-record-keep-days-confirm"
          title={tt('recordKeepDaysConfirmTitle')}
          body={keepDaysConfirmText(tt, keepDays.pending)}
          confirmLabel={tt('recDelete')}
          cancelLabel={tt('cancel')}
          onCancel={keepDays.cancel}
          onConfirm={keepDays.confirm}
        />
      ) : null}
      <LtChoiceRow
        testId="lt-record-start-early"
        label={tt('settingRecordStartEarly')}
        options={RECORD_START_EARLY_OPTIONS.map((min) => ({ key: String(min), label: minutesLabel(tt, min) }))}
        value={String(tvSettings.recordStartEarlyMin)}
        onChange={(key) => setTvSettings({ recordStartEarlyMin: Number(key) as RecordStartEarlyMin })}
      />
      <LtChoiceRow
        testId="lt-record-end-late"
        label={tt('settingRecordEndLate')}
        options={RECORD_END_LATE_OPTIONS.map((min) => ({ key: String(min), label: minutesLabel(tt, min) }))}
        value={String(tvSettings.recordEndLateMin)}
        onChange={(key) => setTvSettings({ recordEndLateMin: Number(key) as RecordEndLateMin })}
      />
      <LtToggleRow first={false} testId="lt-record-notify" label={tt('settingRecordNotify')} checked={tvSettings.recordNotify} onChange={(recordNotify) => setTvSettings({ recordNotify })} />
      <LtChoiceRow testId="lt-record-open" label={tt('settingRecordOpen')} options={[{ key: 'open', label: tt('railRecordings') }]} value="" onChange={openRecordings} />
      {timeshiftDesktopRows(tvSettings, tt, onDevice)}
    </LtRows>
  )
}

/** Pausa Live TV (timeshift) — inte Plus, så raderna står kvar även när inspelning är låst. */
function timeshiftDesktopRows(tvSettings: TvSettings, tt: TT, onDevice: boolean) {
  return (
    <>
      {showDeviceTimeshift() ? null : (
        <LtToggleRow first={false} testId="lt-timeshift-enabled" label={tt('settingTimeshift')} desc={tt('settingTimeshiftHint')} checked={tvSettings.timeshiftEnabled} onChange={(timeshiftEnabled) => setTvSettings({ timeshiftEnabled })} />
      )}
      <LtChoiceRow
        testId="lt-timeshift-minutes"
        label={tt('settingTimeshiftMinutes')}
        options={timeshiftMinuteChoices().map((min) => ({ key: String(min), label: tt('minutesShort', { min }) }))}
        value={String(tvSettings.timeshiftMinutes)}
        onChange={(key) => setTvSettings({ timeshiftMinutes: Number(key) as TimeshiftMinutesSetting })}
      />
      {showDeviceTimeshift() ? (
        <LtToggleRow first={false} testId="lt-timeshift-device" label={tt('settingTimeshift')} desc={tt('settingTimeshiftDeviceHint')} checked={deviceTimeshiftOn(tvSettings, onDevice)} onChange={(on) => setDeviceTimeshift(tvSettings, on)} />
      ) : null}
    </>
  )
}

/** Live TV:s egna inställningar (skrivbord/TV i skalet och telefonen): rader i Beteende-stil. */
export function RecordingSettingsRows({ settings, tt, phone = false, onOpen }: { settings: TvSettings; tt: TT; phone?: boolean; onOpen: () => void }) {
  const [autoHere, setAutoHere] = useAutoRecordHere()
  const onDevice = useTimeshiftOnDevice()
  // Val en äldre app inte klarar (timeshift.ts) försvinner ur raderna.
  useTimeshiftMinuteChoices()
  const { lang } = useTvText()
  const locked = useFeatureLocked('liveTvRecording')
  const { list } = useRecordings(false)
  const keepFreeGb = keepFreeGbOf(list)
  const keepDays = useKeepDaysChange(list, keepFreeGb)
  const rows = (
    <>
      {locked ? (
        // Plus: EN rad med lås; OK förklarar och leder till Inställningar → Supporter.
        <Row phone={phone} testId="setting-recordingLocked" label={tt('settingRecording')} right={<span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><Icons.Lock size={phone ? 14 : dp(16)} />{tt('plusBadge')}</span>} onOk={() => showPlusLocked(lang, 'liveTvRecording')} />
      ) : (
        <>
          <Row phone={phone} testId="setting-recordingEnabled" label={tt('settingRecording')} right={<Toggle on={settings.recordingEnabled} />} onOk={() => setTvSettings({ recordingEnabled: !settings.recordingEnabled })} />
          <Row phone={phone} testId="setting-recordAutoHere" label={tt('settingAutoRecordHere')} right={<Toggle on={autoHere} />} onOk={() => setAutoHere(!autoHere)} />
          <Row phone={phone} testId="setting-recordStartEarlyMin" label={tt('settingRecordStartEarly')} right={minutesLabel(tt, settings.recordStartEarlyMin)} onOk={() => setTvSettings({ recordStartEarlyMin: nextRecordStartEarly(settings.recordStartEarlyMin) })} />
          <Row phone={phone} testId="setting-recordEndLateMin" label={tt('settingRecordEndLate')} right={minutesLabel(tt, settings.recordEndLateMin)} onOk={() => setTvSettings({ recordEndLateMin: nextRecordEndLate(settings.recordEndLateMin) })} />
          <Row phone={phone} testId="setting-recordNotify" label={tt('settingRecordNotify')} right={<Toggle on={settings.recordNotify} />} onOk={() => setTvSettings({ recordNotify: !settings.recordNotify })} />
          <Row phone={phone} testId="setting-recordKeepFree" label={tt('settingRecordKeepFree')} right={tt('gigabytes', { gb: keepFreeGb })} onOk={() => { void saveRecordSettings({ folder: list?.folder ?? null, keepFreeGb: nextKeepFree(keepFreeGb) }) }} />
          {keepDaysOf(list) === null ? null : (
            <Row phone={phone} testId="setting-recordKeepDays" label={tt('settingRecordKeepDays')} right={keepDaysLabel(tt, keepDaysOf(list) ?? 0)} onOk={() => keepDays.request(nextRecordKeepDays(keepDaysOf(list) ?? 0))} />
          )}
          {deleteOldestOf(list) === null ? null : (
            <Row phone={phone} testId="setting-recordDeleteOldest" label={tt('settingRecordDeleteOldest')} right={<Toggle on={deleteOldestOf(list) === true} />} onOk={() => saveDeleteOldest(list, keepFreeGb, deleteOldestOf(list) !== true)} />
          )}
          <Row phone={phone} testId="setting-recordFreeSpace" label={tt('settingRecordFreeSpace')} right={typeof list?.freeBytes === 'number' ? formatBytes(list.freeBytes, 'en') : '–'} onOk={() => {}} />
        </>
      )}
      <Row phone={phone} testId="setting-recordOpen" label={tt('settingRecordOpen')} right="›" onOk={onOpen} />
      {showDeviceTimeshift() ? null : (
        <Row phone={phone} testId="setting-timeshiftEnabled" label={tt('settingTimeshift')} right={<Toggle on={settings.timeshiftEnabled} />} onOk={() => setTvSettings({ timeshiftEnabled: !settings.timeshiftEnabled })} />
      )}
      <Row phone={phone} testId="setting-timeshiftMinutes" label={tt('settingTimeshiftMinutes')} right={tt('minutesShort', { min: settings.timeshiftMinutes })} onOk={() => setTvSettings({ timeshiftMinutes: nextTimeshiftChoice(settings.timeshiftMinutes) })} />
      {showDeviceTimeshift() ? (
        <Row phone={phone} testId="setting-timeshiftDevice" label={tt('settingTimeshift')} right={<Toggle on={deviceTimeshiftOn(settings, onDevice)} />} onOk={() => setDeviceTimeshift(settings, !deviceTimeshiftOn(settings, onDevice))} />
      ) : null}
      {keepDays.pending ? (phone ? (
        <LtConfirm testId="setting-recordKeepDays-confirm" title={tt('recordKeepDaysConfirmTitle')} body={keepDaysConfirmText(tt, keepDays.pending)} confirmLabel={tt('recDelete')} cancelLabel={tt('cancel')} onCancel={keepDays.cancel} onConfirm={keepDays.confirm} />
      ) : (
        <TvConfirmPanel testId="setting-recordKeepDays-confirm" title={tt('recordKeepDaysConfirmTitle')} body={keepDaysConfirmText(tt, keepDays.pending)} confirmLabel={tt('recDelete')} cancelLabel={tt('cancel')} onCancel={keepDays.cancel} onConfirm={keepDays.confirm} />
      )) : null}
    </>
  )
  if (phone) return rows
  return (
    <section style={{ display: 'flex', flexDirection: 'column', gap: dp(10) }}>
      <Heading hint={locked ? tt('plusRecordingLocked') : tt('settingRecordingHint')}>{tt('settingRecording')}</Heading>
      {rows}
    </section>
  )
}

/** Appens Inställningar i TV-läget: TvRow-rader med hjälptext. */
export function RecordingSettingsTvRows({ tvSettings, tt }: { tvSettings: TvSettings; tt: TT }) {
  const [autoHere, setAutoHere] = useAutoRecordHere()
  const onDevice = useTimeshiftOnDevice()
  // Val en äldre app inte klarar (timeshift.ts) försvinner ur raderna.
  useTimeshiftMinuteChoices()
  const locked = useFeatureLocked('liveTvRecording')
  const { list } = useRecordings(false)
  const keepFreeGb = keepFreeGbOf(list)
  const keepDays = useKeepDaysChange(list, keepFreeGb)
  return (
    <>
      {locked ? (
        // Plus: redan i appens Inställningar — OK går direkt till Supporter.
        <TvRow testId="tv-record-locked" label={tt('settingRecording')} hint={tt('plusRecordingLocked')} value={<span style={{ display: 'inline-flex', alignItems: 'center', gap: dp(6) }}><Icons.Lock size={dp(16)} />{tt('plusBadge')}</span>} onOk={openSupporterSettings} />
      ) : (
        <>
          <TvRow testId="tv-record-enabled" label={tt('settingRecording')} hint={tt('settingRecordingHint')} toggle={tvSettings.recordingEnabled} onToggle={(recordingEnabled) => setTvSettings({ recordingEnabled })} />
          <TvRow testId="tv-record-auto-here" label={tt('settingAutoRecordHere')} hint={tt('settingAutoRecordHereHint')} toggle={autoHere} onToggle={setAutoHere} />
          <TvRow testId="tv-record-start-early" label={tt('settingRecordStartEarly')} value={minutesLabel(tt, tvSettings.recordStartEarlyMin)} onOk={() => setTvSettings({ recordStartEarlyMin: nextRecordStartEarly(tvSettings.recordStartEarlyMin) })} />
          <TvRow testId="tv-record-end-late" label={tt('settingRecordEndLate')} value={minutesLabel(tt, tvSettings.recordEndLateMin)} onOk={() => setTvSettings({ recordEndLateMin: nextRecordEndLate(tvSettings.recordEndLateMin) })} />
          <TvRow testId="tv-record-notify" label={tt('settingRecordNotify')} toggle={tvSettings.recordNotify} onToggle={(recordNotify) => setTvSettings({ recordNotify })} />
          <TvRow testId="tv-record-keep-free" label={tt('settingRecordKeepFree')} hint={tt('settingRecordKeepFreeHint')} value={tt('gigabytes', { gb: keepFreeGb })} onOk={() => { void saveRecordSettings({ folder: list?.folder ?? null, keepFreeGb: nextKeepFree(keepFreeGb) }) }} />
          {keepDaysOf(list) === null ? null : (
            <TvRow testId="tv-record-keep-days" label={tt('settingRecordKeepDays')} hint={tt('settingRecordKeepDaysHint')} value={keepDaysLabel(tt, keepDaysOf(list) ?? 0)} onOk={() => keepDays.request(nextRecordKeepDays(keepDaysOf(list) ?? 0))} />
          )}
          {deleteOldestOf(list) === null ? null : (
            <TvRow testId="tv-record-delete-oldest" label={tt('settingRecordDeleteOldest')} hint={tt('settingRecordDeleteOldestHint')} toggle={deleteOldestOf(list) === true} onToggle={(on) => saveDeleteOldest(list, keepFreeGb, on)} />
          )}
          <TvRow testId="tv-record-free-space" label={tt('settingRecordFreeSpace')} value={typeof list?.freeBytes === 'number' ? formatBytes(list.freeBytes, 'en') : '–'} valueTone="muted" />
        </>
      )}
      <TvRow testId="tv-record-open" label={tt('settingRecordOpen')} caret onOk={openRecordings} />
      {showDeviceTimeshift() ? null : (
        <TvRow testId="tv-timeshift-enabled" label={tt('settingTimeshift')} hint={tt('settingTimeshiftHint')} toggle={tvSettings.timeshiftEnabled} onToggle={(timeshiftEnabled) => setTvSettings({ timeshiftEnabled })} />
      )}
      <TvRow testId="tv-timeshift-minutes" label={tt('settingTimeshiftMinutes')} value={tt('minutesShort', { min: tvSettings.timeshiftMinutes })} onOk={() => setTvSettings({ timeshiftMinutes: nextTimeshiftChoice(tvSettings.timeshiftMinutes) })} />
      {showDeviceTimeshift() ? (
        <TvRow testId="tv-timeshift-device" label={tt('settingTimeshift')} hint={tt('settingTimeshiftDeviceHint')} toggle={deviceTimeshiftOn(tvSettings, onDevice)} onToggle={(on) => setDeviceTimeshift(tvSettings, on)} />
      ) : null}
      {keepDays.pending ? (
        <TvConfirmPanel testId="tv-record-keep-days-confirm" title={tt('recordKeepDaysConfirmTitle')} body={keepDaysConfirmText(tt, keepDays.pending)} confirmLabel={tt('recDelete')} cancelLabel={tt('cancel')} onCancel={keepDays.cancel} onConfirm={keepDays.confirm} />
      ) : null}
    </>
  )
}
