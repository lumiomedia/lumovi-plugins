import { useEffect, useState } from 'react'
import { TV, cardStyle } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText, type MusicStringKey } from '../music-strings'
import { connectListenBrainz, disconnectListenBrainz, isServerScrobblingOn, listenBrainzStatus, setServerScrobbling, type ListenBrainzStatus } from '../scrobble/targets'
import { tvSize, type Platform } from './cover'
import { PillButton } from './music-home'
import { useTvTextGate } from './tv-text-gate'

/**
 * Scrobbling under Källor (skärm 15): den egna servern av/på, och ListenBrainz
 * med användarens token. Token lämnar fältet direkt till värden, som sparar
 * den per enhet — aldrig i profillagringen, som synkas.
 */
export function ScrobbleSettings({ platform }: { platform: Platform }) {
  const { mt } = useMusicText()
  const tv = platform === 'tv'
  const [server, setServer] = useState(isServerScrobblingOn)
  const [lb, setLb] = useState<ListenBrainzStatus | null>(null)
  const [token, setToken] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<MusicStringKey | null>(null)
  const gate = useTvTextGate(tv)
  useEffect(() => {
    let live = true
    void listenBrainzStatus({ fresh: true }).then((s) => { if (live) setLb(s) })
    return () => { live = false }
  }, [])

  const connect = async () => {
    if (busy || !token.trim()) return
    setBusy(true)
    setError(null)
    const r = await connectListenBrainz(token)
    setBusy(false)
    // Fältet töms oavsett utfall: token ska inte ligga kvar på skärmen.
    setToken('')
    if (r.ok) { setLb({ connected: true, ...(r.user ? { user: r.user } : {}) }); return }
    setError(r.reason === 'invalid' ? 'lbInvalid' : r.reason === 'unsupported' ? 'lbUnsupported' : 'lbUnreachable')
  }
  const disconnect = async () => { await disconnectListenBrainz(); setLb({ connected: false }) }

  const title = (text: string) => <div style={{ fontSize: tvSize(platform, 16, 15, 23), fontWeight: 600 }}>{text}</div>
  const hint = (text: string) => <div style={{ fontSize: tvSize(platform, 13, 13, 19), color: TV.muted, lineHeight: 1.4, marginTop: 4 }}>{text}</div>
  const card = { ...cardStyle, padding: tvSize(platform, 14, 16, 24), display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' as const, textAlign: 'left' as const }

  return (
    <>
      <div data-testid="music-scrobble" style={card}>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          {title(mt('scrobbleServer'))}
          {hint(mt('scrobbleServerHint'))}
        </div>
        <PillButton platform={platform} testId="music-scrobble-server" onPress={() => { const next = !server; setServerScrobbling(next); setServer(next) }}>{server ? mt('on') : mt('off')}</PillButton>
      </div>
      {lb ? (
        <div data-testid="music-lb" style={card}>
          <div style={{ flex: '1 1 320px', minWidth: 0 }}>
            {title(mt('listenBrainz'))}
            {lb.connected
              ? hint(lb.user ? mt('lbConnected', { user: lb.user }) : mt('lbConnectedPlain'))
              : hint(mt('lbHint'))}
            {error ? <div role="alert" style={{ fontSize: tvSize(platform, 14, 14, 21), color: '#e5a03a', marginTop: 6 }}>{mt(error)}</div> : null}
          </div>
          {lb.connected ? (
            <PillButton platform={platform} testId="music-lb-disconnect" onPress={() => { void disconnect() }}>{mt('lbDisconnect')}</PillButton>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', flex: '1 1 360px' }}>
              <input
                data-testid="music-lb-token"
                data-f=""
                {...gate}
                type="password"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                aria-label={mt('lbToken')}
                placeholder={mt('lbToken')}
                value={token}
                onChange={(e) => { setToken(e.target.value); setError(null) }}
                style={{ flex: '1 1 200px', minWidth: 0, height: tvSize(platform, 44, 40, 72), borderRadius: tv ? 14 : 12, border: `1px solid ${TV.lineCard}`, background: TV.s08, color: TV.text, padding: tv ? '0 20px' : '0 16px', fontSize: tvSize(platform, 16, 14, 23), fontFamily: 'inherit', boxSizing: 'border-box' }}
              />
              <PillButton platform={platform} testId="music-lb-connect" accent onPress={() => { void connect() }} style={busy ? { opacity: 0.6 } : undefined}>{busy ? mt('lbConnecting') : mt('lbConnect')}</PillButton>
            </div>
          )}
        </div>
      ) : null}
    </>
  )
}
