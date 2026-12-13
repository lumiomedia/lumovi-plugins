import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { QRCodeSVG, onProfileChanged } from '@/lib/plugin-sdk'
import { phoneFormSupported, usePhoneForm, type PhoneFormSpec, type PhoneValues } from '../../../_shared/phone-form'
import { TV, cardStyle } from '../../../_shared/tv-kit/tv-ui'
import type { MusicSource } from '../model'
import { tableLang, useMusicText, type MusicStringKey } from '../music-strings'
import { clientFor, newSourceId, removeSource, saveSource, useSources } from '../sources/source-store'
import { copyCredentials, draftCredentialId, forgetCredentials, registerCredentials } from '../sources/host-credentials'
import type { Platform } from './cover'
import { errorKey } from './errors'
import { PillButton } from './music-home'
import { useAsync } from './use-async'

/**
 * Adressen som användaren skrev, utan avslutande snedstreck. Utan schema
 * blir det https://. Ett uttryckligt http:// behålls — Navidrome i hemmanätet
 * kör ofta utan TLS.
 */
export function normalizeAddress(raw: string): string {
  const s = raw.trim().replace(/\/+$/, '')
  if (!s) return ''
  return /^https?:\/\//i.test(s) ? s : `https://${s}`
}

function originOf(url: string): string {
  try { return new URL(url).origin.toLowerCase() } catch { return url }
}

function hostOf(url: string): string {
  try { return new URL(url).hostname || url } catch { return url }
}

type PushLayer = (close: () => void) => () => void

interface Form {
  editingId?: string
  name: string
  address: string
  user: string
  /** Nytt lösenord. Ett befintligt läses aldrig in hit. */
  password: string
  changePassword: boolean
}

const EMPTY_FORM: Form = { name: '', address: '', user: '', password: '', changePassword: true }

export function SourcesSettings({ platform, pushLayer }: { platform: Platform; pushLayer: PushLayer }) {
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  const sources = useSources()
  const [form, setForm] = useState<Form | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const layerOff = useRef<{ form?: () => void; confirm?: () => void }>({})

  const openForm = (f: Form) => {
    layerOff.current.form?.()
    setForm(f)
    const off = pushLayer(() => { off(); setForm(null) })
    layerOff.current.form = off
  }
  const closeForm = () => { layerOff.current.form?.(); layerOff.current.form = undefined; setForm(null) }
  const askRemove = (id: string) => {
    setConfirmId(id)
    const off = pushLayer(() => { off(); setConfirmId(null) })
    layerOff.current.confirm = off
  }
  const closeConfirm = () => { layerOff.current.confirm?.(); layerOff.current.confirm = undefined; setConfirmId(null) }

  return (
    <div data-testid="music-sources" style={{ padding: phone ? '12px 16px 24px' : '32px 40px 40px', display: 'flex', flexDirection: 'column', gap: phone ? 16 : 24, maxWidth: 980 }}>
      <h1 style={{ margin: 0, fontSize: phone ? 24 : 34, fontWeight: 600 }}>{mt('sources')}</h1>
      {/* Flikraden (Scrobbling, Offline, Spotify-import) kommer med de flikarna — en ensam flik vore en död kontroll. */}

      {sources.length === 0 && !form ? <p style={{ margin: 0, color: TV.muted, fontSize: phone ? 15 : 18 }}>{mt('noSources')}</p> : null}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        {sources.map((s) => (
          <SourceRow
            key={s.id}
            source={s}
            phone={phone}
            confirming={confirmId === s.id}
            onEdit={() => openForm({ editingId: s.id, name: s.label, address: s.url, user: s.user, password: '', changePassword: false })}
            onRemove={() => askRemove(s.id)}
            onConfirmRemove={() => { closeConfirm(); if (form?.editingId === s.id) closeForm(); removeSource(s.id); void forgetCredentials(s.id) }}
            onCancelRemove={closeConfirm}
          />
        ))}
      </div>

      {form ? (
        <SourceForm key={form.editingId ?? 'new'} initial={form} existing={sources.find((s) => s.id === form.editingId)} phone={phone} tv={platform === 'tv'} onDone={closeForm} />
      ) : (
        <div><PillButton testId="music-src-add" accent init={sources.length === 0} onPress={() => openForm(EMPTY_FORM)}>{mt('addSource')}</PillButton></div>
      )}
    </div>
  )
}

function SourceRow({ source, phone, confirming, onEdit, onRemove, onConfirmRemove, onCancelRemove }: {
  source: MusicSource; phone: boolean; confirming: boolean
  onEdit(): void; onRemove(): void; onConfirmRemove(): void; onCancelRemove(): void
}) {
  const { mt, lang } = useMusicText()
  const ping = useAsync(() => clientFor(source).ping(), [source.url, source.user])
  let status: string
  let ok = false
  if (ping.loading) status = mt('checking')
  else if (ping.error !== undefined) status = mt(errorKey(ping.error))
  else {
    ok = true
    const n = ping.data?.songCount
    status = n === undefined ? mt('connectedPlain') : mt('connected', { count: n.toLocaleString(lang) })
  }
  return (
    <div data-testid={`music-src-row-${source.id}`} style={{ ...cardStyle, padding: phone ? 14 : 20, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div style={{ fontSize: phone ? 16 : 20, fontWeight: 600, overflowWrap: 'anywhere' }}>{source.label}</div>
          <div style={{ fontSize: phone ? 13 : 16, color: TV.faint, overflowWrap: 'anywhere' }}>{mt('sourceType')} · {hostOf(source.url)}</div>
          <div style={{ fontSize: phone ? 13 : 16, marginTop: 4, color: ok ? TV.text : TV.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flexShrink: 0, background: ping.loading ? TV.s16 : ok ? '#3ccf6e' : '#e5a03a' }} />
            <span>{status}</span>
          </div>
        </div>
        {!confirming ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PillButton testId={`music-src-edit-${source.id}`} onPress={onEdit}>{mt('edit')}</PillButton>
            <PillButton testId={`music-src-remove-${source.id}`} onPress={onRemove}>{mt('remove')}</PillButton>
          </div>
        ) : null}
      </div>
      {confirming ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${TV.line}`, paddingTop: 12 }}>
          <div style={{ fontSize: phone ? 16 : 19, fontWeight: 600 }}>{mt('removeConfirm', { name: source.label })}</div>
          <div style={{ fontSize: phone ? 13 : 16, color: TV.muted }}>{mt('removeBody')}</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PillButton testId="music-src-remove-confirm" accent init onPress={onConfirmRemove}>{mt('remove')}</PillButton>
            <PillButton testId="music-src-remove-cancel" onPress={onCancelRemove}>{mt('cancel')}</PillButton>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function SourceForm({ initial, existing, phone, tv, onDone }: { initial: Form; existing?: MusicSource; phone: boolean; tv: boolean; onDone(): void }) {
  const { mt } = useMusicText()
  // TV: fyll i på telefonen (värdens /api/phone-form), om appen har vägen.
  const [phoneOk, setPhoneOk] = useState(false)
  const [phoneRound, setPhoneRound] = useState(0)
  useEffect(() => {
    if (!tv) return
    let live = true
    void phoneFormSupported().then((ok) => { if (live) setPhoneOk(ok) })
    return () => { live = false }
  }, [tv])
  const [f, setF] = useState<Form>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MusicStringKey | null>(null)
  const set = (patch: Partial<Form>) => { setF((x) => ({ ...x, ...patch })); setError(null) }

  // Pågående försök: en ref, inte `busy` — två snabba tryck (eller en hållen
  // OK-knapp) ser båda samma renderade `busy`.
  const inFlight = useRef(false)
  // Formuläret stängt eller profilen bytt medan testet pågick: resultatet slängs.
  const alive = useRef(true)
  const profileEpoch = useRef(0)
  useEffect(() => {
    alive.current = true
    const off = onProfileChanged(() => { profileEpoch.current += 1 })
    return () => { alive.current = false; off() }
  }, [])

  const submit = async (f: Form, fromPhone = false) => {
    if (inFlight.current) return
    // Svaret från telefonen förbrukar koden: ett misslyckat försök får en ny QR.
    const failed = (key: MusicStringKey) => {
      inFlight.current = false
      if (!alive.current) return
      setBusy(false); setError(key); if (fromPhone) setPhoneRound((n) => n + 1)
    }
    const url = normalizeAddress(f.address)
    const user = f.user.trim()
    const keepLogin = Boolean(existing) && !f.changePassword
    if (!url || !user || (!keepLogin && !f.password)) { failed('fillAll'); return }
    // Ett sparat lösenord följer aldrig med till en annan server.
    if (existing && keepLogin && originOf(existing.url) !== originOf(url)) { failed('newServerPassword'); return }
    inFlight.current = true
    setBusy(true)
    setError(null)
    const epoch = profileEpoch.current
    const id = existing?.id ?? newSourceId()
    const unchanged = Boolean(existing) && keepLogin && existing!.url === url && existing!.user === user
    // Ny källa: direkt under sitt id. En befintlig testas under ett utkast-id,
    // så att den fungerande inloggningen bara byts när testet gått igenom.
    const testId = unchanged ? id : existing ? draftCredentialId() : id
    try {
      if (unchanged) { /* samma inloggning, inget att registrera */ }
      else if (existing && keepLogin) await copyCredentials(id, testId, { url, user })
      else await registerCredentials(testId, { url, user, password: f.password })
    } catch (e) {
      failed(errorKey(e))
      return
    }
    const label = f.name.trim() || hostOf(url)
    const discard = () => { if (!unchanged) void forgetCredentials(testId) }
    try {
      await clientFor({ id: testId, kind: 'subsonic', label, url, user }).ping()
    } catch (e) {
      discard()
      failed(errorKey(e))
      return
    }
    if (!alive.current || profileEpoch.current !== epoch) { inFlight.current = false; discard(); return }
    if (testId !== id) {
      try {
        await copyCredentials(testId, id, { url, user })
      } catch (e) {
        discard()
        failed(errorKey(e))
        return
      }
      void forgetCredentials(testId)
      if (!alive.current || profileEpoch.current !== epoch) { inFlight.current = false; return }
    }
    inFlight.current = false
    setBusy(false)
    saveSource({ id, kind: 'subsonic', label, url, user })
    onDone()
  }

  // Telefonens svar fyller formuläret och kör Testa och spara. Tomt lösenord
  // vid redigering = behåll inloggningen.
  const fromPhone = (v: PhoneValues) => {
    const next: Form = {
      ...f,
      name: v.name ?? f.name,
      address: v.address ?? f.address,
      user: v.user ?? f.user,
      ...(v.password ? { password: v.password, changePassword: true } : {}),
    }
    setF(next)
    setError(null)
    // Ett test pågår redan: fälten fylls, och en ny kod ges för nästa försök.
    if (inFlight.current) { setPhoneRound((n) => n + 1); return }
    void submit(next, true)
  }

  return (
    <div data-testid="music-src-form" style={{ ...cardStyle, background: TV.panel, padding: phone ? 16 : 24, display: 'flex', flexDirection: 'column', gap: phone ? 12 : 16 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: phone ? 18 : 26, fontWeight: 600 }}>{existing ? mt('editSource') : mt('newSource')}</h2>
        <span style={{ fontSize: phone ? 13 : 16, color: TV.faint }}>{mt('sourceType')}</span>
      </div>
      <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: phone ? 12 : 16 }}>
          <Field label={mt('fieldName')} phone={phone}>
            <TextInput testId="music-src-name" value={f.name} onChange={(v) => set({ name: v })} placeholder={f.address ? hostOf(normalizeAddress(f.address)) : ''} phone={phone} init />
          </Field>
          <Field label={mt('fieldAddress')} phone={phone}>
            <TextInput testId="music-src-address" value={f.address} onChange={(v) => set({ address: v })} placeholder="http://nas.local:4533" phone={phone} inputMode="url" />
          </Field>
          <Field label={mt('fieldUser')} phone={phone}>
            <TextInput testId="music-src-user" value={f.user} onChange={(v) => set({ user: v })} phone={phone} />
          </Field>
          <Field label={mt('fieldPassword')} phone={phone}>
            {existing && !f.changePassword ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                <span aria-hidden="true" style={{ fontSize: phone ? 16 : 20, letterSpacing: 2, color: TV.muted }}>••••</span>
                <PillButton testId="music-src-change-password" onPress={() => set({ changePassword: true, password: '' })}>{mt('changePassword')}</PillButton>
              </div>
            ) : (
              <TextInput testId="music-src-password" type="password" value={f.password} onChange={(v) => set({ password: v })} phone={phone} />
            )}
          </Field>
        </div>
        {tv && phoneOk ? <PhoneCard round={phoneRound} existing={existing} initial={f} onValues={fromPhone} /> : null}
      </div>
      {error ? <div role="alert" style={{ fontSize: phone ? 14 : 17, color: '#e5a03a' }}>{mt(error)}</div> : null}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <PillButton testId="music-src-save" accent onPress={() => { void submit(f) }} style={busy ? { opacity: 0.6 } : undefined}>{busy ? mt('testing') : mt('testAndSave')}</PillButton>
        <PillButton testId="music-src-cancel" onPress={onDone}>{mt('cancel')}</PillButton>
      </div>
    </div>
  )
}

function Field({ label, phone, children }: { label: string; phone: boolean; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <span style={{ fontSize: phone ? 13 : 16, color: TV.muted }}>{label}</span>
      {children}
    </label>
  )
}

function TextInput({ testId, value, onChange, placeholder, phone, type = 'text', inputMode, init = false }: {
  testId: string; value: string; onChange(v: string): void; placeholder?: string; phone: boolean
  type?: 'text' | 'password'; inputMode?: 'url'; init?: boolean
}) {
  const style: CSSProperties = { height: phone ? 44 : 52, borderRadius: 12, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: '0 16px', fontSize: phone ? 16 : 18, fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' }
  return (
    <input
      data-testid={testId}
      data-f=""
      {...(init ? { 'data-init': '' } : {})}
      type={type}
      inputMode={inputMode}
      autoComplete={type === 'password' ? 'new-password' : 'off'}
      autoCapitalize="off"
      autoCorrect="off"
      spellCheck={false}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      style={style}
    />
  )
}

/**
 * "Slipp skriva på TV:n": QR till värdens telefonformulär. Svaret lämnas ut en
 * gång; `round` ökar när ett försök misslyckats och ger en ny kod.
 */
function PhoneCard({ round, existing, initial, onValues }: { round: number; existing?: MusicSource; initial: Form; onValues(v: PhoneValues): void }) {
  const { mt, lang } = useMusicText()
  const keepLogin = Boolean(existing) && !initial.changePassword
  const spec = useMemo<PhoneFormSpec>(() => ({
    title: existing ? mt('editSource') : mt('newSource'),
    intro: mt('phoneFormIntro'),
    submit: mt('testAndSave'),
    lang: tableLang(lang),
    fields: [
      { id: 'name', label: mt('fieldName'), kind: 'text', value: initial.name },
      { id: 'address', label: mt('fieldAddress'), kind: 'url', placeholder: 'http://nas.local:4533', value: initial.address, required: true },
      { id: 'user', label: mt('fieldUser'), kind: 'text', value: initial.user, required: true },
      { id: 'password', label: mt('fieldPassword'), kind: 'password', required: !keepLogin, ...(keepLogin ? { placeholder: mt('phoneKeepPassword') } : {}) },
    ],
    // Koden skapas en gång per runda; senare skrivningar på TV:n följer inte med.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [round, lang])
  const form = usePhoneForm(true, spec, onValues)
  const last = useRef(round)
  useEffect(() => { if (last.current !== round) { last.current = round; form.restart() } }, [round, form])
  if (form.failed) return null
  return (
    <div data-testid="music-src-phone" style={{ ...cardStyle, width: 300, flexShrink: 0, padding: 20, display: 'flex', flexDirection: 'column', gap: 12, alignItems: 'flex-start' }}>
      <div style={{ fontSize: 20, fontWeight: 600 }}>{mt('phoneCardTitle')}</div>
      <div style={{ fontSize: 16, color: TV.muted, lineHeight: 1.4 }}>{mt('phoneCardBody')}</div>
      <div style={{ background: '#fff', padding: 10, borderRadius: 12, width: 200, height: 200, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {form.url && !form.expired ? <QRCodeSVG value={form.url} size={180} /> : <span style={{ color: '#333', fontSize: 15 }}>{form.expired ? mt('phoneExpired') : mt('phoneWaiting')}</span>}
      </div>
      {form.expired ? <PillButton testId="music-src-phone-retry" onPress={form.restart}>{mt('phoneNewCode')}</PillButton> : null}
    </div>
  )
}
