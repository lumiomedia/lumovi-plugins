import { useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { TV, cardStyle } from '../../../_shared/tv-kit/tv-ui'
import type { MusicSource } from '../model'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { clientFor, removeSource, saveSource, useSources } from '../sources/source-store'
import { forgetCredentials, rebindCredentials, registerCredentials } from '../sources/host-credentials'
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
            onConfirmRemove={() => { closeConfirm(); if (form?.editingId === s.id) closeForm(); removeSource(s.id); void forgetCredentials(s.credentialId) }}
            onCancelRemove={closeConfirm}
          />
        ))}
      </div>

      {form ? (
        <SourceForm key={form.editingId ?? 'new'} initial={form} existing={sources.find((s) => s.id === form.editingId)} phone={phone} onDone={closeForm} />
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
  const ping = useAsync(() => clientFor(source).ping(), [source.url, source.user, source.credentialId])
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

function SourceForm({ initial, existing, phone, onDone }: { initial: Form; existing?: MusicSource; phone: boolean; onDone(): void }) {
  const { mt } = useMusicText()
  const [f, setF] = useState<Form>(initial)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MusicStringKey | null>(null)
  const set = (patch: Partial<Form>) => { setF((x) => ({ ...x, ...patch })); setError(null) }

  const submit = async () => {
    if (busy) return
    const url = normalizeAddress(f.address)
    const user = f.user.trim()
    const keepLogin = Boolean(existing) && !f.changePassword
    if (!url || !user || (!keepLogin && !f.password)) { setError('fillAll'); return }
    setBusy(true)
    setError(null)
    // Inloggningen hos värden: samma som förut, kopierad till ny adress/användare,
    // eller ny med det nya lösenordet. En ny post raderas om pingen misslyckas.
    let credentialId: string
    let fresh = false
    try {
      if (existing && keepLogin && existing.url === url && existing.user === user) credentialId = existing.credentialId
      else if (existing && keepLogin) { credentialId = await rebindCredentials(existing.credentialId, { url, user }); fresh = true }
      else { credentialId = await registerCredentials({ url, user, password: f.password }); fresh = true }
    } catch (e) {
      setBusy(false)
      setError(errorKey(e))
      return
    }
    const draft: MusicSource = { id: existing?.id ?? '__draft', kind: 'subsonic', label: f.name.trim() || hostOf(url), url, user, credentialId }
    try {
      await clientFor(draft).ping()
    } catch (e) {
      if (fresh) void forgetCredentials(credentialId)
      setBusy(false)
      setError(errorKey(e))
      return
    }
    setBusy(false)
    saveSource({ ...draft, id: existing?.id })
    if (fresh && existing) void forgetCredentials(existing.credentialId)
    onDone()
  }

  return (
    <div data-testid="music-src-form" style={{ ...cardStyle, background: TV.panel, padding: phone ? 16 : 24, display: 'flex', flexDirection: 'column', gap: phone ? 12 : 16 }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: phone ? 18 : 26, fontWeight: 600 }}>{existing ? mt('editSource') : mt('newSource')}</h2>
        <span style={{ fontSize: phone ? 13 : 16, color: TV.faint }}>{mt('sourceType')}</span>
      </div>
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
      {error ? <div role="alert" style={{ fontSize: phone ? 14 : 17, color: '#e5a03a' }}>{mt(error)}</div> : null}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <PillButton testId="music-src-save" accent onPress={() => { void submit() }} style={busy ? { opacity: 0.6 } : undefined}>{busy ? mt('testing') : mt('testAndSave')}</PillButton>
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
