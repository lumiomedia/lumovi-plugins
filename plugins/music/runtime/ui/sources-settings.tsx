import { useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react'
import { QRCodeSVG, onProfileChanged, pickPluginFolderAnywhere } from '@/lib/plugin-sdk'
import { phoneFormSupported, usePhoneForm, type PhoneFormSpec, type PhoneValues } from '../../../_shared/phone-form'
import { TV, cardStyle } from '../../../_shared/tv-kit/tv-ui'
import type { MusicSource } from '../model'
import { tableLang, useMusicText, type MusicStringKey } from '../music-strings'
import { clientFor, newSourceId, removeSource, saveSource, useLinkedSources, useSources } from '../sources/source-store'
import { setLinkedEnabled, type LinkedEntry, type LinkedKind } from '../sources/linked-sources'
import { copyCredentials, draftCredentialId, forgetCredentials, registerCredentials } from '../sources/host-credentials'
import { removeWebdavSource, saveWebdavSource, testWebdav } from '../sources/webdav-host'
import { isWebdavTagsOn, setWebdavTagsOn } from '../sources/webdav'
import { centredOnScreen, pagePad, tvSize, type Platform } from './cover'
import { errorKey } from './errors'
import { PillButton } from './music-home'
import { isOnlineLyricsOn, setOnlineLyrics } from '../lyrics/lyrics-source'
import { ScrobbleSettings } from './scrobble-settings'
import { useTvTextGate } from './tv-text-gate'
import { usePageFill } from './page-fill'
import { useAsync } from './use-async'

/**
 * MOT EN LUMOVI-SERVER LIGGER MAPPEN PÅ SERVERN (Jerry 2026-12-21: "folder on
 * this device låter fel"). Webbklienten har ingen egen disk att läsa: mappen
 * väljs bland serverns tillåtna mediemappar. Värden sätter flaggan i sidan.
 */
function isServerHost(): boolean {
  return typeof window !== 'undefined' && (window as unknown as { __LUMOVI_SERVER__?: boolean }).__LUMOVI_SERVER__ === true
}
function localKindKey(): 'kindServerFolder' | 'kindLocal' {
  return isServerHost() ? 'kindServerFolder' : 'kindLocal'
}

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

type OwnKind = 'subsonic' | 'webdav' | 'local'

interface Form {
  editingId?: string
  /** Navidrome/Subsonic eller en WebDAV-mapp; väljs bara för en ny källa. */
  kind: OwnKind
  name: string
  address: string
  user: string
  /** Nytt lösenord. Ett befintligt läses aldrig in hit. */
  password: string
  changePassword: boolean
}

const EMPTY_FORM: Form = { kind: 'subsonic', name: '', address: '', user: '', password: '', changePassword: true }

/** Den valda fliken i inställningarnas egen meny (settings-layout.tsx). */
const SETTINGS_TAB_CURRENT = '[data-testid^="music-settings-tab-"][aria-selected="true"]'

export function SourcesSettings({ platform, pushLayer, openImport, onSourceAdded, hideScrobble = false, inSettings = false }: { /** Skrivbordet: sidan står i Inställningar, uppe till vänster som de andra sidorna där (inte centrerad). */ inSettings?: boolean; platform: Platform; pushLayer: PushLayer; openImport?: () => void; /** En NY källa sparades: sidan går direkt till musiken (redigering stannar här). */ onSourceAdded?: () => void; /** Musikens meny: rapporteringen bor under Ljud. */ hideScrobble?: boolean }) {
  /*
    FJÄRRENS VÄGAR I FORMULÄRET (Jerry 2026-12-16, TV-läget): ▴ från källtypens knappar ska gå till
    det som står ovanför — Redigera/Ta bort på sista källan — och ◂ till inställningsmenyn. Fokusmotorn
    väljer annars närmaste station i sidled, och den låg i menyn. Motorn läser `data-f-up`/`data-f-left`
    som väljare (samma mönster som hörnspelaren), så märkena sätts efter varje ritning.
  */
  useEffect(() => {
    if (platform !== 'tv' || typeof document === 'undefined') return
    const root = document.querySelector('[data-testid="music-sources"]')
    if (!root) return
    root.querySelectorAll('[data-music-last-src]').forEach((el) => el.removeAttribute('data-music-last-src'))
    const edits = root.querySelectorAll('[data-testid^="music-src-edit-"]')
    const last = edits[edits.length - 1]
    last?.setAttribute('data-music-last-src', '')
    root.querySelectorAll<HTMLElement>('[data-testid^="music-src-kind-"]').forEach((chip, n) => {
      if (last) chip.setAttribute('data-f-up', '[data-music-last-src]')
      else chip.removeAttribute('data-f-up')
      if (n === 0) chip.setAttribute('data-f-left', SETTINGS_TAB_CURRENT)
    })
    root.querySelectorAll<HTMLElement>('input[data-f], [data-testid^="music-src-edit-"]').forEach((el) => {
      if (!el.hasAttribute('data-f-left') && el.tagName === 'INPUT') el.setAttribute('data-f-left', SETTINGS_TAB_CURRENT)
    })
  })
  const fill = usePageFill()
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  const allSources = useSources()
  // De egna (Navidrome/Subsonic, WebDAV) redigeras här; de kopplade har en egen lista.
  const sources = useMemo(() => allSources.filter((s) => s.kind === 'subsonic' || s.kind === 'webdav' || s.kind === 'local'), [allSources])
  const hasWebdav = sources.some((s) => s.kind === 'webdav')
  const [webdavTags, setWebdavTags] = useState(isWebdavTagsOn)
  const linked = useLinkedSources()
  const [form, setForm] = useState<Form | null>(null)
  const [confirmId, setConfirmId] = useState<string | null>(null)
  const [lyricsOnline, setLyricsOnline] = useState(isOnlineLyricsOn)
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
    <div
      data-testid="music-sources"
      // En mittkolumn (Jerry 2026-12-13): `margin: auto` i sidans flexkolumn
      // ställer den mitt på sidan, också med formuläret öppet.
      style={phone
        ? { padding: '12px 16px 24px', display: 'flex', flexDirection: 'column', gap: 16, maxWidth: 980 }
        : inSettings && platform === 'desktop'
          ? { padding: pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: 20, width: '100%', boxSizing: 'border-box', textAlign: 'left' }
          : { padding: pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: 24, width: '100%', maxWidth: 1016, boxSizing: 'border-box', margin: 'auto', textAlign: 'center', ...centredOnScreen(platform, fill) }}
    >
      <h1 style={{ margin: 0, fontSize: phone ? 24 : platform === 'tv' ? 34 : inSettings ? 20 : 24, fontWeight: 600 }}>{mt('sources')}</h1>
      {/* Flikraden (Scrobbling, Offline, Spotify-import) kommer med de flikarna — en ensam flik vore en död kontroll. */}

      {sources.length === 0 && linked.length === 0 && !form ? <p style={{ margin: 0, color: TV.muted, fontSize: tvSize(platform, 15, 14, 22) }}>{mt('noSources')}</p> : null}

      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
        {sources.map((s) => (
          <SourceRow
            key={s.id}
            source={s}
            platform={platform}
            confirming={confirmId === s.id}
            onEdit={() => openForm({ editingId: s.id, kind: s.kind === 'webdav' || s.kind === 'local' ? s.kind : 'subsonic', name: s.label, address: s.url, user: s.user, password: '', changePassword: false })}
            onRemove={() => askRemove(s.id)}
            onConfirmRemove={() => { closeConfirm(); if (form?.editingId === s.id) closeForm(); removeSource(s.id); void (s.kind === 'webdav' ? removeWebdavSource(s.id) : forgetCredentials(s.id)) }}
            onCancelRemove={closeConfirm}
          />
        ))}
      </div>

      {linked.length > 0 && !form ? (
        <div data-testid="music-linked" style={{ display: 'flex', flexDirection: 'column', gap: 12, textAlign: 'left' }}>
          <div>
            <div style={{ fontSize: tvSize(platform, 17, 20, 24), fontWeight: 600 }}>{mt('linkedHeading')}</div>
            <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted, lineHeight: 1.4, marginTop: 4 }}>{mt('linkedHint')}</div>
          </div>
          {linked.map((entry) => <LinkedRow key={entry.source.id} entry={entry} platform={platform} />)}
        </div>
      ) : null}

      {form ? (
        <SourceForm key={form.editingId ?? 'new'} initial={form} existing={sources.find((s) => s.id === form.editingId)} platform={platform} onDone={(added) => { closeForm(); if (added) onSourceAdded?.() }} />
      ) : (
        <div><PillButton platform={platform} testId="music-src-add" accent init={sources.length === 0} onPress={() => openForm(EMPTY_FORM)}>{mt('addSource')}</PillButton></div>
      )}

      {/* Låttexter på nätet: säger vad som skickas vart, och går att stänga av. */}
      {!form ? (
        <div style={{ ...cardStyle, padding: tvSize(platform, 14, 16, 24), display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', textAlign: 'left' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontSize: tvSize(platform, 16, 15, 23), fontWeight: 600 }}>{mt('lyricsOnline')}</div>
            <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted, lineHeight: 1.4, marginTop: 4 }}>{mt('lyricsOnlineHint')}</div>
          </div>
          <PillButton platform={platform} testId="music-lyrics-online" onPress={() => { const next = !lyricsOnline; setOnlineLyrics(next); setLyricsOnline(next) }}>{lyricsOnline ? mt('on') : mt('off')}</PillButton>
        </div>
      ) : null}
      {/* Taggläsning för WebDAV: säger vad den kostar i nedladdning, och går att stänga av. */}
      {!form && hasWebdav ? (
        <div style={{ ...cardStyle, padding: tvSize(platform, 14, 16, 24), display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', textAlign: 'left' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontSize: tvSize(platform, 16, 15, 23), fontWeight: 600 }}>{mt('webdavTags')}</div>
            <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted, lineHeight: 1.4, marginTop: 4 }}>{mt('webdavTagsHint')}</div>
          </div>
          <PillButton platform={platform} testId="music-webdav-tags" onPress={() => { const next = !webdavTags; setWebdavTagsOn(next); setWebdavTags(next) }}>{webdavTags ? mt('on') : mt('off')}</PillButton>
        </div>
      ) : null}
      {!form && !hideScrobble ? <ScrobbleSettings platform={platform} /> : null}
      {/* Spotify-import: en egen sida (skärm 16). */}
      {!form && openImport ? (
        <div style={{ ...cardStyle, padding: tvSize(platform, 14, 16, 24), display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap', textAlign: 'left' }}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            <div style={{ fontSize: tvSize(platform, 16, 15, 23), fontWeight: 600 }}>{mt('importSpotify')}</div>
            <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted, lineHeight: 1.4, marginTop: 4 }}>{mt('importSpotifyHint')}</div>
          </div>
          <PillButton platform={platform} testId="music-open-import" onPress={openImport}>{mt('importSpotify')}</PillButton>
        </div>
      ) : null}
    </div>
  )
}

const LINKED_TYPE: Record<string, string> = { jellyfin: 'Jellyfin', emby: 'Emby', plex: 'Plex' }

/** En inloggad media-server: namn, status och en av/på-knapp för musiken. */
function LinkedRow({ entry, platform }: { entry: LinkedEntry; platform: Platform }) {
  const { mt, lang } = useMusicText()
  const phone = platform === 'phone'
  const { source, enabled } = entry
  const ping = useAsync(() => (enabled ? clientFor(source).ping() : Promise.resolve(null)), [source.id, source.url, enabled])
  let status: string
  let ok = false
  if (!enabled) status = mt('off')
  else if (ping.loading) status = mt('checking')
  else if (ping.error !== undefined) status = mt(errorKey(ping.error))
  else {
    ok = true
    const n = ping.data?.songCount
    status = n === undefined ? mt('connectedPlain') : mt('connected', { count: n.toLocaleString(lang) })
  }
  return (
    <div data-testid={`music-linked-row-${source.id}`} style={{ ...cardStyle, padding: phone ? 14 : platform === 'tv' ? 20 : 16, display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
      <div style={{ flex: '1 1 240px', minWidth: 0 }}>
        <div style={{ fontSize: tvSize(platform, 16, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{source.label}</div>
        <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.faint, overflowWrap: 'anywhere' }}>{LINKED_TYPE[source.kind] ?? source.kind} · {hostOf(source.url)}</div>
        <div style={{ fontSize: tvSize(platform, 13, 13, 19), marginTop: 4, color: ok ? TV.text : TV.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
          <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flexShrink: 0, background: !enabled ? TV.s16 : ping.loading ? TV.s16 : ok ? '#3ccf6e' : '#e5a03a' }} />
          <span>{status}</span>
        </div>
      </div>
      <PillButton platform={platform} testId={`music-linked-toggle-${source.id}`} onPress={() => setLinkedEnabled(source.kind as LinkedKind, !enabled)}>{enabled ? mt('on') : mt('off')}</PillButton>
    </div>
  )
}

function SourceRow({ source, platform, confirming, onEdit, onRemove, onConfirmRemove, onCancelRemove }: {
  source: MusicSource; platform: Platform; confirming: boolean
  onEdit(): void; onRemove(): void; onConfirmRemove(): void; onCancelRemove(): void
}) {
  const { mt, lang } = useMusicText()
  const phone = platform === 'phone'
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
    <div data-testid={`music-src-row-${source.id}`} style={{ ...cardStyle, padding: phone ? 14 : platform === 'tv' ? 20 : 16, display: 'flex', flexDirection: 'column', gap: 12 }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 240px', minWidth: 0 }}>
          <div style={{ fontSize: tvSize(platform, 16, 14, 23), fontWeight: 600, overflowWrap: 'anywhere' }}>{source.label}</div>
          <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.faint, overflowWrap: 'anywhere' }}>{source.kind === 'webdav' ? mt('sourceTypeWebdav') : source.kind === 'local' ? mt(localKindKey()) : mt('sourceType')} · {source.kind === 'local' ? source.url : hostOf(source.url)}</div>
          <div style={{ fontSize: tvSize(platform, 13, 13, 19), marginTop: 4, color: ok ? TV.text : TV.muted, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span aria-hidden="true" style={{ width: 8, height: 8, borderRadius: 999, flexShrink: 0, background: ping.loading ? TV.s16 : ok ? '#3ccf6e' : '#e5a03a' }} />
            <span>{status}</span>
          </div>
        </div>
        {!confirming ? (
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PillButton platform={platform} testId={`music-src-edit-${source.id}`} onPress={onEdit}>{mt('edit')}</PillButton>
            <PillButton platform={platform} testId={`music-src-remove-${source.id}`} onPress={onRemove}>{mt('remove')}</PillButton>
          </div>
        ) : null}
      </div>
      {confirming ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: `1px solid ${TV.line}`, paddingTop: 12 }}>
          <div style={{ fontSize: tvSize(platform, 16, 14, 23), fontWeight: 600 }}>{mt('removeConfirm', { name: source.label })}</div>
          <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted }}>{mt('removeBody')}</div>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <PillButton platform={platform} testId="music-src-remove-confirm" accent init onPress={onConfirmRemove}>{mt('remove')}</PillButton>
            <PillButton platform={platform} testId="music-src-remove-cancel" onPress={onCancelRemove}>{mt('cancel')}</PillButton>
          </div>
        </div>
      ) : null}
    </div>
  )
}

function SourceForm({ initial, existing, platform, onDone }: { initial: Form; existing?: MusicSource; platform: Platform; onDone(added: boolean): void }) {
  const { mt } = useMusicText()
  const phone = platform === 'phone'
  const tv = platform === 'tv'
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
    if (f.kind === 'local') { await submitLocal(f, failed); return }
    const url = normalizeAddress(f.address)
    const user = f.user.trim()
    const keepLogin = Boolean(existing) && !f.changePassword
    if (!url || !user || (!keepLogin && !f.password)) { failed('fillAll'); return }
    // Ett sparat lösenord följer aldrig med till en annan server.
    if (existing && keepLogin && originOf(existing.url) !== originOf(url)) { failed('newServerPassword'); return }
    if (f.kind === 'webdav') { await submitWebdav(f, url, user, keepLogin, failed); return }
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
    onDone(!existing)
  }

  // En mapp på enheten: läses direkt (ingen inloggning); sparas när den gick att läsa.
  const submitLocal = async (f: Form, failed: (key: MusicStringKey) => void) => {
    const folder = f.address.trim()
    if (!folder) { failed('fillFolder'); return }
    inFlight.current = true
    setBusy(true)
    setError(null)
    const epoch = profileEpoch.current
    const id = existing?.id ?? newSourceId()
    const label = f.name.trim() || folder.replace(/[\\/]+$/, '').split(/[\\/]/).pop() || folder
    try {
      await clientFor({ id, kind: 'local', label, url: folder, user: '' }).ping()
    } catch (e) {
      failed(errorKey(e))
      return
    }
    inFlight.current = false
    if (!alive.current || profileEpoch.current !== epoch) return
    setBusy(false)
    saveSource({ id, kind: 'local', label, url: folder, user: '' })
    onDone(!existing)
  }

  // WebDAV: värden provar och sparar inloggningen (lösenordet stannar där);
  // pluginens lista får värdens id. Tomt lösenord vid redigering = det sparade.
  const submitWebdav = async (f: Form, url: string, user: string, keepLogin: boolean, failed: (key: MusicStringKey) => void) => {
    inFlight.current = true
    setBusy(true)
    setError(null)
    const epoch = profileEpoch.current
    const login = { ...(existing ? { id: existing.id } : {}), url, user, password: keepLogin ? '' : f.password }
    const label = f.name.trim() || hostOf(url)
    let id: string
    try {
      await testWebdav(login)
      if (!alive.current || profileEpoch.current !== epoch) { inFlight.current = false; return }
      id = await saveWebdavSource({ ...login, name: label })
    } catch (e) {
      failed(errorKey(e))
      return
    }
    inFlight.current = false
    if (!alive.current || profileEpoch.current !== epoch) return
    setBusy(false)
    if (existing && existing.id !== id) removeSource(existing.id)
    saveSource({ id, kind: 'webdav', label, url, user })
    onDone(!existing)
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
    <div data-testid="music-src-form" style={{ ...cardStyle, background: TV.panel, padding: tvSize(platform, 16, 20, 32), display: 'flex', flexDirection: 'column', gap: tvSize(platform, 12, 16, 20), textAlign: 'left' }}>
      <div style={{ display: 'flex', alignItems: 'baseline', gap: 12, flexWrap: 'wrap' }}>
        <h2 style={{ margin: 0, fontSize: tvSize(platform, 18, 20, 28), fontWeight: 600 }}>{existing ? mt('editSource') : mt('newSource')}</h2>
        {existing ? <span style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.faint }}>{f.kind === 'webdav' ? mt('sourceTypeWebdav') : f.kind === 'local' ? mt(localKindKey()) : mt('sourceType')}</span> : null}
      </div>
      {!existing ? (
        <div role="radiogroup" style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          {(['subsonic', 'webdav', 'local'] as const).map((k) => (
            <PillButton platform={platform} key={k} testId={`music-src-kind-${k}`} accent={f.kind === k} onPress={() => set({ kind: k })}>{k === 'webdav' ? mt('kindWebdav') : k === 'local' ? mt(localKindKey()) : mt('kindNavidrome')}</PillButton>
          ))}
        </div>
      ) : null}
      <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
        <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: tvSize(platform, 12, 16, 20) }}>
          <Field label={mt('fieldName')} platform={platform}>
            <TextInput testId="music-src-name" value={f.name} onChange={(v) => set({ name: v })} placeholder={f.address && f.kind !== 'local' ? hostOf(normalizeAddress(f.address)) : ''} platform={platform} init />
          </Field>
          {f.kind === 'local' ? (
            <Field label={mt('fieldFolder')} platform={platform}>
              <div style={{ display: 'flex', gap: 10, alignItems: 'center', flexWrap: 'wrap' }}>
                <div style={{ flex: '1 1 240px', minWidth: 0 }}>
                  <TextInput testId="music-src-folder" value={f.address} onChange={(v) => set({ address: v })} placeholder={isServerHost() ? '' : platform === 'phone' ? '/storage/emulated/0/Music' : '~/Music'} platform={platform} />
                </div>
                <PillButton platform={platform} testId="music-src-pick-folder" onPress={() => { void pickPluginFolderAnywhere().then((path) => { if (path) set({ address: path }) }) }}>{mt('pickFolder')}</PillButton>
              </div>
            </Field>
          ) : (
            <>
            <Field label={mt('fieldAddress')} platform={platform}>
              <TextInput testId="music-src-address" value={f.address} onChange={(v) => set({ address: v })} placeholder={f.kind === 'webdav' ? 'https://nas.local/dav/Music' : 'http://nas.local:4533'} platform={platform} inputMode="url" />
            </Field>
            <Field label={mt('fieldUser')} platform={platform}>
              <TextInput testId="music-src-user" value={f.user} onChange={(v) => set({ user: v })} platform={platform} />
            </Field>
            <Field label={mt('fieldPassword')} platform={platform}>
              {existing && !f.changePassword ? (
                <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
                  <span aria-hidden="true" style={{ fontSize: tvSize(platform, 16, 14, 23), letterSpacing: 2, color: TV.muted }}>••••</span>
                  <PillButton platform={platform} testId="music-src-change-password" onPress={() => set({ changePassword: true, password: '' })}>{mt('changePassword')}</PillButton>
                </div>
              ) : (
                <TextInput testId="music-src-password" type="password" value={f.password} onChange={(v) => set({ password: v })} platform={platform} />
              )}
            </Field>
            </>
          )}
        </div>
        {tv && phoneOk && f.kind !== 'local' ? <PhoneCard round={phoneRound} existing={existing} initial={f} onValues={fromPhone} /> : null}
      </div>
      {error ? <div role="alert" style={{ fontSize: tvSize(platform, 14, 14, 21), color: '#e5a03a' }}>{mt(error)}</div> : null}
      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <PillButton platform={platform} testId="music-src-save" accent onPress={() => { void submit(f) }} style={busy ? { opacity: 0.6 } : undefined}>{busy ? mt('testing') : mt('testAndSave')}</PillButton>
        <PillButton platform={platform} testId="music-src-cancel" onPress={() => onDone(false)}>{mt('cancel')}</PillButton>
      </div>
    </div>
  )
}

function Field({ label, platform, children }: { label: string; platform: Platform; children: ReactNode }) {
  return (
    <label style={{ display: 'flex', flexDirection: 'column', gap: platform === 'tv' ? 8 : 6 }}>
      <span style={{ fontSize: tvSize(platform, 13, 14, 21), fontWeight: platform === 'desktop' ? 600 : undefined, color: TV.muted }}>{label}</span>
      {children}
    </label>
  )
}

function TextInput({ testId, value, onChange, placeholder, platform, type = 'text', inputMode, init = false }: {
  testId: string; value: string; onChange(v: string): void; placeholder?: string; platform: Platform
  type?: 'text' | 'password'; inputMode?: 'url'; init?: boolean
}) {
  // TV: Live TV:s radmått — 72 hög, 23 px text.
  const tv = platform === 'tv'
  // TV: tangentbordet kommer på OK, inte på fokus.
  const gate = useTvTextGate(tv, inputMode)
  const style: CSSProperties = { height: tvSize(platform, 44, 40, 72), borderRadius: tv ? 14 : 12, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: tv ? '0 20px' : '0 16px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit', width: '100%', boxSizing: 'border-box' }
  return (
    <input
      data-testid={testId}
      data-f=""
      {...(init ? { 'data-init': '' } : {})}
      type={type}
      {...gate}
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
    <div data-testid="music-src-phone" style={{ ...cardStyle, width: 380, flexShrink: 0, padding: 28, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', textAlign: 'center' }}>
      <div style={{ fontSize: 23, fontWeight: 600 }}>{mt('phoneCardTitle')}</div>
      <div style={{ fontSize: 21, color: TV.muted, lineHeight: 1.4 }}>{mt('phoneCardBody')}</div>
      <div style={{ background: '#fff', padding: 10, borderRadius: 12, width: 240, height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {form.url && !form.expired ? <QRCodeSVG value={form.url} size={220} /> : <span style={{ color: '#333', fontSize: 21 }}>{form.expired ? mt('phoneExpired') : mt('phoneWaiting')}</span>}
      </div>
      {form.expired ? <PillButton testId="music-src-phone-retry" onPress={form.restart}>{mt('phoneNewCode')}</PillButton> : null}
    </div>
  )
}
