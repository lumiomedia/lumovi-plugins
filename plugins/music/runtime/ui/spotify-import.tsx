import { useEffect, useMemo, useRef, useState } from 'react'
import { QRCodeSVG } from '@/lib/plugin-sdk'
import { phoneFormSupported, usePhoneForm, type PhoneFormSpec, type PhoneValues } from '../../../_shared/phone-form'
import { TV, cardStyle } from '../../../_shared/tv-kit/tv-ui'
import { matchPlaylist, type MatchResult, type SourceSearch } from '../import/match'
import { fetchSpotifyPlaylist, type SpotifyPlaylist, type SpotifyResult } from '../import/spotify'
import { tableLang, useMusicText, type MusicStringKey } from '../music-strings'
import { saveLocalPlaylist } from '../playlists/local-playlists'
import { clientFor, listSources } from '../sources/source-store'
import { centredOnScreen, pagePad, tvSize, type Platform } from './cover'
import { PillButton } from './music-home'
import { usePageFill } from './page-fill'
import { useTvTextGate } from './tv-text-gate'

const ERRORS: Record<Exclude<SpotifyResult['kind'], 'ok'>, MusicStringKey> = {
  bad_link: 'importBadLink',
  not_configured: 'importNotConfigured',
  not_found: 'importNotFound',
  unreachable: 'importUnreachable',
  unsupported: 'lbUnsupported',
}

/**
 * Spotify-import (skärm 16): klistra in länken till en offentlig spellista,
 * se vad den innehåller, leta upp låtarna i det egna biblioteket och skapa en
 * Lumovi-spellista av dem som fanns. Ingenting spelas från Spotify.
 */
export function SpotifyImport({ platform, onCreated }: { platform: Platform; onCreated(id: string): void }) {
  const { mt, lang } = useMusicText()
  const fill = usePageFill()
  const phone = platform === 'phone'
  const tv = platform === 'tv'
  const [link, setLink] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MusicStringKey | null>(null)
  const [playlist, setPlaylist] = useState<SpotifyPlaylist | null>(null)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [result, setResult] = useState<MatchResult | null>(null)
  const abort = useRef<AbortController | null>(null)
  const gate = useTvTextGate(tv, 'url')
  const alive = useRef(true)
  useEffect(() => { alive.current = true; return () => { alive.current = false; abort.current?.abort() } }, [])

  const fetchIt = async (value: string) => {
    if (busy) return
    setBusy(true); setError(null); setPlaylist(null); setResult(null)
    const got = await fetchSpotifyPlaylist(value)
    if (!alive.current) return
    setBusy(false)
    if (got.kind === 'ok') setPlaylist(got.playlist)
    else setError(ERRORS[got.kind])
  }

  const match = async () => {
    if (!playlist || progress) return
    const controller = new AbortController()
    abort.current = controller
    setResult(null)
    setProgress({ done: 0, total: playlist.tracks.length })
    const searches: SourceSearch[] = listSources().map((src) => async (query, size) => (await clientFor(src).search(query, size)).tracks)
    const got = await matchPlaylist(playlist.tracks, searches, { signal: controller.signal, onProgress: (done, total) => { if (alive.current) setProgress({ done, total }) } })
    if (!alive.current) return
    setProgress(null)
    abort.current = null
    // Avbruten: tillbaka till förhandsvisningen, inget halvt resultat.
    if (!got.cancelled) setResult(got)
  }

  const create = () => {
    if (!playlist || !result || result.found.length === 0) return
    const id = saveLocalPlaylist({ title: playlist.name, tracks: result.found, origin: 'spotify' })
    if (id) onCreated(id)
  }

  // TV: slipp skriva länken med fjärrkontrollen — klistra in den på telefonen.
  const [phoneOk, setPhoneOk] = useState(false)
  useEffect(() => {
    if (!tv) return
    let live = true
    void phoneFormSupported().then((ok) => { if (live) setPhoneOk(ok) })
    return () => { live = false }
  }, [tv])
  const fromPhone = (v: PhoneValues) => { const value = v.link ?? ''; setLink(value); void fetchIt(value) }

  const body = tvSize(platform, 15, 14, 22)
  const small = tvSize(platform, 13, 13, 19)
  const inputStyle = { flex: '1 1 320px', minWidth: 0, height: tvSize(platform, 44, 40, 72), borderRadius: tv ? 14 : 12, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: tv ? '0 20px' : '0 16px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit', boxSizing: 'border-box' as const }

  return (
    <div
      data-testid="music-import"
      style={phone
        ? { padding: '12px 16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }
        : { padding: pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: 24, width: '100%', maxWidth: 1016, boxSizing: 'border-box', margin: 'auto', textAlign: 'center', ...centredOnScreen(platform, fill) }}
    >
      <h1 style={{ margin: 0, fontSize: phone ? 24 : tv ? 34 : 24, fontWeight: 600 }}>{mt('importSpotify')}</h1>
      <div style={{ ...cardStyle, background: TV.panel, padding: tvSize(platform, 16, 20, 32), display: 'flex', flexDirection: 'column', gap: tvSize(platform, 12, 16, 20), textAlign: 'left' }}>
        <div style={{ fontSize: body, color: TV.muted, lineHeight: 1.4 }}>{mt('importSpotifyHint')}</div>
        <div style={{ display: 'flex', gap: 32, alignItems: 'flex-start' }}>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: tvSize(platform, 12, 16, 20) }}>
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
              <input
                data-testid="music-import-link"
                data-f=""
                data-init=""
                type="url"
                {...gate}
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label={mt('importLink')}
                placeholder="https://open.spotify.com/playlist/…"
                value={link}
                onChange={(e) => { setLink(e.target.value); setError(null) }}
                style={inputStyle}
              />
              <PillButton platform={platform} testId="music-import-fetch" accent onPress={() => { void fetchIt(link) }} style={busy ? { opacity: 0.6 } : undefined}>{busy ? mt('importFetching') : mt('importFetch')}</PillButton>
            </div>
            {error ? <div role="alert" style={{ fontSize: tvSize(platform, 14, 14, 21), color: '#e5a03a' }}>{mt(error)}</div> : null}

            {playlist ? (
              <div style={{ display: 'flex', alignItems: 'center', gap: tv ? 20 : 14, borderTop: `1px solid ${TV.line}`, paddingTop: tv ? 20 : 14, flexWrap: 'wrap' }}>
                {playlist.image ? <img src={playlist.image} alt="" style={{ width: tvSize(platform, 64, 88, 112), height: tvSize(platform, 64, 88, 112), borderRadius: 12, objectFit: 'cover', flexShrink: 0 }} /> : null}
                <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                  <div style={{ fontSize: tvSize(platform, 18, 20, 28), fontWeight: 600, overflowWrap: 'anywhere' }}>{playlist.name}</div>
                  <div style={{ fontSize: small, color: TV.muted }}>{mt('songs', { count: playlist.total })}</div>
                  {playlist.truncated ? <div style={{ fontSize: small, color: TV.muted, marginTop: 4 }}>{mt('importTruncated')}</div> : null}
                </div>
                {progress ? (
                  <PillButton platform={platform} testId="music-import-cancel" onPress={() => abort.current?.abort()}>{mt('cancel')}</PillButton>
                ) : !result && playlist.total > 0 ? (
                  <PillButton platform={platform} testId="music-import-match" accent onPress={() => { void match() }}>{mt('importMatch')}</PillButton>
                ) : null}
              </div>
            ) : null}

            {progress ? (
              <div data-testid="music-import-progress" style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ height: tv ? 8 : 6, borderRadius: 4, background: TV.s10, overflow: 'hidden' }}>
                  <div style={{ height: '100%', width: `${progress.total > 0 ? (progress.done / progress.total) * 100 : 0}%`, background: TV.acc, transition: 'width 200ms ease' }} />
                </div>
                <div style={{ fontSize: small, color: TV.muted, fontVariantNumeric: 'tabular-nums' }}>{mt('importMatching', { done: progress.done, total: progress.total })}</div>
              </div>
            ) : null}

            {result ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: tv ? 16 : 12 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 14, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 240px', fontSize: tvSize(platform, 17, 15, 26), fontWeight: 600 }}>
                    {result.found.length > 0 ? mt('importFound', { found: result.found.length, total: playlist?.total ?? result.found.length + result.missing.length }) : mt('importNothing')}
                  </div>
                  {result.found.length > 0 ? <PillButton platform={platform} testId="music-import-create" accent onPress={create}>{mt('importCreate')}</PillButton> : null}
                </div>
                {result.missing.length > 0 && result.found.length > 0 ? (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: tv ? 19 : phone ? 12 : 11, fontWeight: tv || phone ? 600 : 700, letterSpacing: '0.14em', textTransform: 'uppercase', color: TV.dim }}>{mt('importMissing')}</div>
                    <div data-f="" tabIndex={0} style={{ maxHeight: tv ? 260 : 220, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4, borderRadius: 10 }}>
                      {result.missing.map((m, i) => (
                        <div key={i} style={{ fontSize: small, color: TV.dim, overflowWrap: 'anywhere' }}><span style={{ color: TV.muted }}>{m.title}</span> · {m.artists.join(', ')}</div>
                      ))}
                    </div>
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
          {tv && phoneOk && !playlist ? <ImportPhoneCard lang={tableLang(lang)} onValues={fromPhone} /> : null}
        </div>
      </div>
    </div>
  )
}

function ImportPhoneCard({ lang, onValues }: { lang: PhoneFormSpec['lang']; onValues(v: PhoneValues): void }) {
  const { mt } = useMusicText()
  const spec = useMemo<PhoneFormSpec>(() => ({
    title: mt('importSpotify'),
    intro: mt('importSpotifyHint'),
    submit: mt('importFetch'),
    lang,
    fields: [{ id: 'link', label: mt('importLink'), kind: 'url', placeholder: 'https://open.spotify.com/playlist/…', required: true }],
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [lang])
  const form = usePhoneForm(true, spec, onValues)
  if (form.failed) return null
  return (
    <div data-testid="music-import-phone" style={{ ...cardStyle, width: 380, flexShrink: 0, padding: 28, display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', textAlign: 'center' }}>
      <div style={{ fontSize: 23, fontWeight: 600 }}>{mt('importPhoneTitle')}</div>
      <div style={{ fontSize: 21, color: TV.muted, lineHeight: 1.4 }}>{mt('importPhoneBody')}</div>
      <div style={{ background: '#fff', padding: 10, borderRadius: 12, width: 240, height: 240, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
        {form.url && !form.expired ? <QRCodeSVG value={form.url} size={220} /> : <span style={{ color: '#333', fontSize: 21 }}>{form.expired ? mt('phoneExpired') : mt('phoneWaiting')}</span>}
      </div>
      {form.expired ? <PillButton testId="music-import-phone-retry" onPress={form.restart}>{mt('phoneNewCode')}</PillButton> : null}
    </div>
  )
}
