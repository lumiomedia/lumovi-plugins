import { useEffect, useState } from 'react'
import { QRCodeSVG } from '@/lib/plugin-sdk'
import { TV, cardStyle } from '../../../_shared/tv-kit/tv-ui'
import { useMusicText } from '../music-strings'
import { closeParty, decide, openParty, setAutoApprove, useParty } from '../party/party-controller'
import { useMusicFeature } from '../plus'
import { centredOnScreen, pagePad, tvSize, type Platform } from './cover'
import { PillButton } from './music-home'
import { usePageFill } from './page-fill'

/** Gästens adress: 3012 på TV:ns IP. `/party?kod=` öppnar festen i telefonens webbläsare. */
export function partyGuestUrl(ip: string, code: string): string {
  return `http://${ip}:3012/party?kod=${encodeURIComponent(code)}`
}

function useLanIp(enabled: boolean): string | null {
  const [ip, setIp] = useState<string | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    fetch('/api/lan-ip').then((r) => r.json()).then((j: { ip?: string | null }) => { if (alive) setIp(j?.ip ?? null) }).catch(() => {})
    return () => { alive = false }
  }, [enabled])
  return ip
}

/**
 * Festläget: QR-kod för gästerna, förslagen att godkänna och autogodkänn.
 * Festen lever vidare när sidan stängs (kontrollen håller TV:ns ström) —
 * bara Avsluta festen stänger den.
 */
export function PartyView({ platform }: { platform: Platform }) {
  const { mt } = useMusicText()
  const fill = usePageFill()
  const party = useParty()
  const plus = useMusicFeature('musicParty')
  const ip = useLanIp(party.open)
  const [busy, setBusy] = useState(false)
  const phone = platform === 'phone'
  const text = (a: number, b: number, c: number) => ({ fontSize: tvSize(platform, a, b, c) })
  const url = party.open && party.code && ip ? partyGuestUrl(ip, party.code) : null
  const guests = party.frame?.guests ?? []
  const pending = party.frame?.pending ?? []

  const start = async () => { setBusy(true); await openParty().finally(() => setBusy(false)) }

  return (
    <div
      data-testid="music-party"
      style={phone
        ? { padding: '12px 16px 24px', display: 'flex', flexDirection: 'column', gap: 16 }
        : { padding: pagePad(platform, fill), display: 'flex', flexDirection: 'column', gap: 24, width: '100%', maxWidth: 1180, boxSizing: 'border-box', margin: 'auto', ...centredOnScreen(platform, fill) }}
    >
      <h1 style={{ margin: 0, fontSize: phone ? 24 : platform === 'tv' ? 34 : 24, fontWeight: 600, textAlign: party.open ? 'left' : 'center' }}>{mt('party')}</h1>

      {!party.open ? (
        <div style={{ ...cardStyle, padding: tvSize(platform, 20, 24, 44), display: 'flex', flexDirection: 'column', gap: 18, alignItems: 'center', textAlign: 'center', maxWidth: 680, margin: '0 auto' }}>
          <div style={{ ...text(15, 14, 22), color: TV.muted, lineHeight: 1.45 }}>{mt('partyIntro')}</div>
          {plus
            ? <PillButton platform={platform} accent init testId="music-party-start" onPress={() => { if (!busy) void start() }}>{mt('partyStart')}</PillButton>
            : <div data-testid="music-party-plus" style={{ ...text(15, 14, 21), color: TV.text }}>{mt('partyPlus')}</div>}
          {party.error ? <div role="alert" style={{ ...text(14, 14, 19), color: '#ff8a80' }}>{mt('partyOpenFailed')}</div> : null}
        </div>
      ) : (
        <div style={{ display: 'flex', gap: tvSize(platform, 16, 28, 36), flexWrap: 'wrap', alignItems: 'flex-start' }}>
          <div style={{ ...cardStyle, padding: tvSize(platform, 16, 20, 28), display: 'flex', flexDirection: 'column', gap: 14, alignItems: 'center', flex: phone ? '1 1 100%' : '0 0 auto' }}>
            <div style={{ ...text(15, 15, 22), fontWeight: 600 }}>{mt('partyScan')}</div>
            <div style={{ background: '#fff', padding: 12, borderRadius: 14, width: tvSize(platform, 200, 260, 300), height: tvSize(platform, 200, 260, 300), boxSizing: 'border-box', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              {url ? <QRCodeSVG data-testid="music-party-qr" value={url} size={tvSize(platform, 176, 236, 276)} /> : null}
            </div>
            <div data-testid="music-party-code" style={{ font: `600 ${tvSize(platform, 28, 28, 40)}px ui-monospace, monospace`, letterSpacing: '.18em' }}>{party.code}</div>
            {url ? <div style={{ ...text(12, 12, 17), color: TV.muted, maxWidth: 300, overflowWrap: 'anywhere', textAlign: 'center' }}>{mt('partyOrOpen', { url })}</div> : null}
            <div style={{ ...text(13, 13, 19), color: TV.muted }}>{guests.length === 1 ? mt('partyOneGuest') : guests.length ? mt('partyGuests', { n: guests.length }) : mt('partyNoGuests')}</div>
            {guests.length ? (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, justifyContent: 'center', maxWidth: 320 }}>
                {guests.map((g) => (
                  <span key={g.id} style={{ ...text(12, 12, 16), padding: '4px 10px', borderRadius: 999, background: TV.s08, border: `1px solid ${g.color}` }}>{g.name}</span>
                ))}
              </div>
            ) : null}
          </div>

          <div style={{ flex: '1 1 380px', minWidth: 0, display: 'flex', flexDirection: 'column', gap: 14 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
              <div style={{ ...text(17, 20, 25), fontWeight: 600, marginRight: 'auto' }}>{mt('partyRequests')}</div>
              <PillButton platform={platform} testId="music-party-auto" onPress={() => setAutoApprove(!party.autoApprove)}>{`${mt('partyAuto')} · ${party.autoApprove ? mt('on') : mt('off')}`}</PillButton>
            </div>
            {pending.length === 0 ? (
              <div style={{ ...cardStyle, padding: tvSize(platform, 16, 16, 26), ...text(14, 14, 20), color: TV.muted }}>{mt('partyNoRequests')}</div>
            ) : (
              <div data-testid="music-party-pending" style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                {pending.map((p, i) => (
                  <div key={p.id} style={{ ...cardStyle, padding: tvSize(platform, 12, 16, 18), display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
                    <div style={{ flex: '1 1 220px', minWidth: 0 }}>
                      <div style={{ ...text(16, 14, 23), fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.item.title}</div>
                      <div style={{ ...text(13, 13, 19), color: TV.muted, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {[p.item.artist, mt('partyFrom', { name: p.by.name })].filter(Boolean).join(' · ')}
                      </div>
                    </div>
                    <PillButton platform={platform} accent init={i === 0} testId={`music-party-approve-${p.id}`} onPress={() => void decide(p, true)}>{mt('partyApprove')}</PillButton>
                    <PillButton platform={platform} testId={`music-party-decline-${p.id}`} onPress={() => void decide(p, false)}>{mt('partyDecline')}</PillButton>
                  </div>
                ))}
              </div>
            )}
            <div style={{ marginTop: 8 }}>
              <PillButton platform={platform} testId="music-party-end" onPress={() => void closeParty()}>{mt('partyEnd')}</PillButton>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
