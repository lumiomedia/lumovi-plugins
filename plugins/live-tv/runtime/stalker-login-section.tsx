'use client'

import { useEffect, useRef, useState } from 'react'
import { LtBtn, LtNote, LtRows, LtTextRow, UI, fmtInt, useLtScale } from './settings-ui'
import { useHubText } from './hub-strings'
import { importXtreamLoginChannels } from './xtream-login-section'
import {
  normalizeMac,
  randomMagMac,
  saveStalkerLogin,
  testStalkerLogin,
  type StalkerLoginInput,
  type StalkerTestResult,
} from './stalker-logins'

type HubKey = Parameters<ReturnType<typeof useHubText>['h']>[0]

export type StalkerFormState = 'idle' | 'testing' | 'working' | 'done'

/** Felkod → text. `invalid_mac` sätts här, resten kommer från värdens test. */
const ERROR_KEYS: Record<string, HubKey> = {
  invalid_mac: 'stalkerInvalidMac',
  unreachable: 'stalkerErrUnreachable',
  not_a_portal: 'stalkerErrNotAPortal',
  auth_failed: 'stalkerErrAuthFailed',
  blocked: 'stalkerErrBlocked',
  save_failed: 'stalkerSaveFailed',
}

function formatExpiry(expDate: number | null, locale: string): string | null {
  if (!expDate) return null
  const when = new Date(expDate * 1000)
  if (Number.isNaN(when.getTime())) return null
  return when.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' })
}

/**
 * "Logga in på nytt" för en Stalker-lista som kommit hit utan sin inloggning
 * (stalker_logins följer inte med): formuläret töms, får fokus, och nästa
 * sparning återanvänder listans inloggnings-id så att SAMMA lista lagas.
 */
const prefillListeners = new Set<(loginId: string) => void>()

export function prefillStalkerLogin(loginId: string): void {
  for (const listener of [...prefillListeners]) listener(loginId)
}

/**
 * Formulärets tillstånd och handlingar, delat mellan skrivbordets sektion
 * och TV-ytorna (stegen i tv/settings-tabs.tsx). Ingen JSX här.
 */
export function useStalkerLoginForm({ onImported, onPrefill }: { onImported?: (listId: string, existedBefore: boolean) => void; onPrefill?: () => void } = {}) {
  const [portal, setPortal] = useState('')
  const [mac, setMac] = useState('')
  const [login, setLogin] = useState('')
  const [password, setPassword] = useState('')
  const [serial, setSerial] = useState('')
  const [deviceId, setDeviceId] = useState('')
  const [state, setState] = useState<StalkerFormState>('idle')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<Extract<StalkerTestResult, { ok: true }> | null>(null)
  const [macCreated, setMacCreated] = useState(false)
  const [importProgress, setImportProgress] = useState<{ received: number; total: number | null } | null>(null)
  const [reuseId, setReuseId] = useState<string | null>(null)
  const onPrefillRef = useRef(onPrefill)
  useEffect(() => { onPrefillRef.current = onPrefill })

  useEffect(() => {
    const listener = (loginId: string) => {
      setPortal('')
      setMac('')
      setLogin('')
      setPassword('')
      setSerial('')
      setDeviceId('')
      setError(null)
      setResult(null)
      setState('idle')
      setReuseId(loginId)
      onPrefillRef.current?.()
    }
    prefillListeners.add(listener)
    return () => { prefillListeners.delete(listener) }
  }, [])

  function input(): StalkerLoginInput | null {
    if (!normalizeMac(mac)) {
      setError('invalid_mac')
      return null
    }
    return { ...(reuseId ? { id: reuseId } : {}), portal, mac, login, password, serial, deviceId }
  }

  function createMac() {
    setMac(randomMagMac())
    setMacCreated(true)
    setError(null)
  }

  async function runTest(): Promise<Extract<StalkerTestResult, { ok: true }> | null> {
    setError(null)
    setResult(null)
    const value = input()
    if (!value) return null
    setState('testing')
    const reply = await testStalkerLogin(value)
    setState('idle')
    if (!reply.ok) {
      setError(reply.error)
      return null
    }
    setResult(reply)
    return reply
  }

  async function connect() {
    const tested = await runTest()
    if (!tested) return
    const value = input()
    if (!value) return
    setState('working')
    try {
      const saved = await saveStalkerLogin({ ...value, streamNeedsCookie: tested.streamNeedsCookie })
      setReuseId(null)
      try {
        await importXtreamLoginChannels(saved.xtream, (p) => setImportProgress(p), onImported)
      } finally {
        setImportProgress(null)
      }
      setState('done')
      window.setTimeout(() => setState('idle'), 1800)
    } catch {
      setState('idle')
      setError('save_failed')
    }
  }

  return {
    portal, setPortal, mac, setMac, login, setLogin, password, setPassword, serial, setSerial, deviceId, setDeviceId,
    state, error, result, macCreated, importProgress, createMac, runTest, connect,
  }
}

/** "EXPERIMENTELL"-märket bredvid rubriken. */
export function ExperimentalBadge() {
  const { h } = useHubText()
  const { px } = useLtScale()
  return (
    <span
      data-testid="stalker-experimental"
      style={{ flex: 'none', borderRadius: 999, background: UI.accent900, padding: '2px 8px', fontSize: px(10.5), fontWeight: 500, letterSpacing: '0.08em', color: UI.text, textTransform: 'uppercase' }}
    >
      {h('experimental')}
    </span>
  )
}

/**
 * STALKER-PORTAL på skrivbordet: Portal URL, MAC (med "Skapa MAC"), knapparna
 * Testa och Logga in & hämta, och "Avancerat" för portaler som vill ha
 * användarnamn, lösenord, serienummer eller enhets-id.
 */
export function StalkerLoginSection({ onImported }: { onImported?: (listId: string, existedBefore: boolean) => void } = {}) {
  const { h, locale } = useHubText()
  const { px } = useLtScale()
  const rootRef = useRef<HTMLDivElement | null>(null)
  const form = useStalkerLoginForm({
    onImported,
    onPrefill: () => {
      rootRef.current?.scrollIntoView?.({ block: 'center' })
      rootRef.current?.querySelector('input')?.focus()
    },
  })
  const [advanced, setAdvanced] = useState(false)
  const busy = form.state === 'testing' || form.state === 'working'
  const fetchLabel = form.state === 'working' ? h('loggingIn') : form.state === 'done' ? h('loginFetched') : h('stalkerConnect')
  const expiry = form.result ? formatExpiry(form.result.expDate, locale) : null
  const okText = form.result
    ? form.result.status === 'expired'
      ? h('stalkerExpired')
      : expiry
        ? h('stalkerConnectedUntil', { date: expiry })
        : h('stalkerConnected')
    : null

  return (
    <div ref={rootRef} data-testid="stalker-login">
      <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', marginBottom: 8 }}>
        <ExperimentalBadge />
      </div>
      <LtRows>
        <LtTextRow first label={h('portalUrl')} value={form.portal} onChange={form.setPortal} placeholder="http://host:8080/c/" fieldWidth={240} onEnter={() => void form.connect()} />
        <LtTextRow
          label={h('macAddress')}
          value={form.mac}
          onChange={form.setMac}
          placeholder="00:1A:79:12:34:56"
          fieldWidth={180}
          button={h('createMac')}
          onButton={form.createMac}
          onEnter={() => void form.connect()}
        />
        {advanced ? (
          <>
            <LtTextRow label={h('username')} value={form.login} onChange={form.setLogin} placeholder={h('username')} fieldWidth={180} />
            <LtTextRow label={h('password')} value={form.password} onChange={form.setPassword} placeholder={h('password')} fieldWidth={180} secret />
            <LtTextRow label={h('serialNumber')} value={form.serial} onChange={form.setSerial} fieldWidth={180} />
            <LtTextRow label={h('deviceId')} value={form.deviceId} onChange={form.setDeviceId} fieldWidth={180} />
          </>
        ) : null}
      </LtRows>
      {form.macCreated ? <LtNote style={{ marginTop: 8 }}>{h('createMacHint')}</LtNote> : null}
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 10 }}>
        <LtBtn onClick={() => setAdvanced((open) => !open)} active={advanced} expanded={advanced}>{h('stalkerAdvanced')}</LtBtn>
        <LtBtn onClick={() => void form.runTest()} disabled={busy}>{form.state === 'testing' ? h('stalkerTesting') : h('stalkerTest')}</LtBtn>
        <LtBtn variant="accent" onClick={() => void form.connect()} disabled={busy}>{fetchLabel}</LtBtn>
      </div>
      {advanced ? <LtNote style={{ marginTop: 6 }}>{h('stalkerAdvancedHint')}</LtNote> : null}
      {form.error ? (
        <p role="alert" style={{ margin: '8px 0 0', fontSize: px(12.5), color: UI.danger }}>{h(ERROR_KEYS[form.error] ?? 'stalkerErrUnreachable')}</p>
      ) : null}
      {okText && !form.error ? <p role="status" style={{ margin: '8px 0 0', fontSize: px(12.5), color: UI.green }}>{okText}</p> : null}
      {form.importProgress ? (
        <LtNote style={{ marginTop: 8 }}>
          {form.importProgress.total
            ? h('listImportProgress', { received: fmtInt(form.importProgress.received, locale), total: fmtInt(form.importProgress.total, locale) })
            : h('listImportProgressUnknown')}
        </LtNote>
      ) : null}
    </div>
  )
}
