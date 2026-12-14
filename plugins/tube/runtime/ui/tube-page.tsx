import { useEffect, useRef, useState } from 'react'
import { useTvMode, type BrowsePageProps } from '@/lib/plugin-sdk'
import { TV, station } from '../../../_shared/tv-kit/tv-ui'
import { useTvTextGate } from '../../../_shared/tv-kit/tv-text-gate'
import { createYtController, videoIdFromLink, type YtState } from '../player/yt-frame'
import { listRecents, rememberVideo, type RecentVideo } from '../recents'
import { SB_CATEGORIES, fetchSegments, getActions, setAction, type SbAction, type SbCategory, type SbSegment } from '../sponsorblock'
import { useTubeText, type TubeStringKey } from '../tube-strings'
import { PlayerFrame, formatClock, type Platform } from './player-frame'

const NEXT_ACTION: Record<SbAction, SbAction> = { skip: 'ask', ask: 'show', show: 'off', off: 'skip' }
const ACTION_LABEL: Record<SbAction, TubeStringKey> = { skip: 'actSkip', ask: 'actAsk', show: 'actShow', off: 'actOff' }

function usePlatform(): Platform {
  const tv = useTvMode()
  if (tv) return 'tv'
  return typeof window !== 'undefined' && Math.min(window.innerWidth, window.innerHeight) < 640 ? 'phone' : 'desktop'
}

/**
 * YOUTUBE-SIDAN (Y1 utan inloggning): klistra in en länk, fortsätt där du var,
 * och välj vad SponsorBlock gör. Flöden och prenumerationer kräver inloggning
 * och kommer med den.
 *
 * Allt står i en centrerad spalt, och på TV följer måtten Live TV:s skala
 * (fält 72/23, knappar 56/21, rader 76, liten text 19).
 */
export function TubePage({ controllerFactory, loadSegments }: BrowsePageProps & {
  controllerFactory?: typeof createYtController
  loadSegments?: (videoId: string) => Promise<SbSegment[]>
}) {
  const { tt } = useTubeText()
  const platform = usePlatform()
  const tv = platform === 'tv'
  const size = (phone: number, desktop: number, tvPx: number) => (tv ? tvPx : platform === 'phone' ? phone : desktop)
  const [link, setLink] = useState('')
  const [bad, setBad] = useState(false)
  const [playing, setPlaying] = useState<{ id: string; startSec: number } | null>(null)
  const [recents, setRecents] = useState<RecentVideo[]>(() => listRecents())
  const [actions, setActions] = useState(() => getActions())
  const last = useRef<YtState | null>(null)
  const gate = useTvTextGate(tv, 'url')

  const open = (id: string, startSec = 0) => { last.current = null; started.current = false; setBad(false); setPlaying({ id, startSec }) }
  const submit = () => {
    const id = videoIdFromLink(link)
    if (!id) { setBad(true); return }
    open(id, listRecents().find((r) => r.id === id)?.positionSec ?? 0)
  }
  // Minns videon: vid Stäng, och när sidan lämnas på annat sätt (appens meny,
  // Bakåt i värden). En video som inte gick att spela minns vi inte, och
  // platsen man hade skrivs inte över av en spelare som aldrig hann starta.
  const started = useRef(false)
  const playingRef = useRef(playing)
  playingRef.current = playing
  const remember = () => {
    const now = playingRef.current
    const s = last.current
    if (!now || s?.status === 'error') return
    const positionSec = s && started.current ? s.positionSec : now.startSec
    rememberVideo({ id: now.id, title: s?.title ?? '', author: s?.author ?? '', positionSec, durationSec: s?.durationSec ?? 0 })
  }
  useEffect(() => () => remember(), [])
  const close = () => {
    remember()
    setRecents(listRecents())
    playingRef.current = null
    setPlaying(null)
  }
  const stepAction = (c: SbCategory) => { setAction(c, NEXT_ACTION[actions[c]]); setActions(getActions()) }

  const heading = { fontSize: size(20, 24, 26), fontWeight: 600, margin: 0 } as const
  const small = { fontSize: size(13, 14, 19), color: TV.dim } as const
  const row = { minHeight: size(56, 60, 76), borderRadius: 14, background: 'rgba(255,255,255,0.06)', display: 'flex', alignItems: 'center', gap: 16, padding: tv ? '0 24px' : '0 16px', cursor: 'pointer' } as const

  return (
    <div data-testid="tube-page" style={{ minHeight: '100%', color: TV.text, fontFamily: TV.font, padding: tv ? '48px 48px 80px' : '24px 16px 80px', boxSizing: 'border-box' }}>
      <div style={{ maxWidth: tv ? 1016 : 720, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: tv ? 36 : 24 }}>
        <section style={{ display: 'flex', flexDirection: 'column', gap: tv ? 16 : 10 }}>
          <h1 style={heading}>{tt('heading')}</h1>
          <label htmlFor="tube-link" style={small}>{tt('linkLabel')}</label>
          <div style={{ display: 'flex', gap: 12, alignItems: 'center' }}>
            <input id="tube-link" data-testid="tube-link" data-f="" {...gate} value={link} placeholder={tt('linkPlaceholder')} autoComplete="off" spellCheck={false}
              onChange={(e) => { setLink(e.target.value); setBad(false) }}
              // TV: OK öppnar och stänger fältet (grinden ovan). Annars spelar Enter länken.
              {...(tv ? {} : { onKeyDown: (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter') { e.preventDefault(); submit() } } })}
              style={{ flex: 1, minWidth: 0, height: size(44, 48, 72), fontSize: size(16, 16, 23), padding: tv ? '0 24px' : '0 14px', borderRadius: 14, border: `1px solid ${TV.lineCard}`, background: 'rgba(255,255,255,0.06)', color: TV.text, outline: 'none', boxSizing: 'border-box' }} />
            <div {...station(submit, undefined, { 'data-testid': 'tube-open', 'data-init': '' })}
              style={{ height: size(44, 48, 56), padding: tv ? '0 26px' : '0 18px', borderRadius: 999, background: '#fff', color: '#000', display: 'flex', alignItems: 'center', fontSize: size(15, 16, 21), fontWeight: 600, cursor: 'pointer', flexShrink: 0 }}>
              {tt('open')}
            </div>
          </div>
          {bad ? <div role="alert" style={{ fontSize: size(13, 14, 19), color: '#e5a03a' }}>{tt('badLink')}</div> : null}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={heading}>{tt('recents')}</h2>
          {recents.length === 0 ? <div style={small}>{tt('noRecents')}</div> : recents.map((r) => (
            <div key={r.id} {...station(() => open(r.id, r.positionSec), undefined, { 'data-testid': `tube-recent-${r.id}` })} style={row}>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: size(15, 16, 23), fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.title || tt('untitled')}</div>
                {r.author ? <div style={{ ...small, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.author}</div> : null}
              </div>
              {r.durationSec > 0 ? <div style={{ ...small, fontVariantNumeric: 'tabular-nums', flexShrink: 0 }}>{formatClock(r.positionSec)} / {formatClock(r.durationSec)}</div> : null}
            </div>
          ))}
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          <h2 style={heading}>{tt('sbTitle')}</h2>
          <div style={small}>{tt('sbBody')}</div>
          {SB_CATEGORIES.map((c) => (
            <div key={c} {...station(() => stepAction(c), undefined, { 'data-testid': `tube-sb-${c}` })} style={row}>
              <div style={{ flex: 1, minWidth: 0, fontSize: size(15, 16, 23) }}>{tt(c)}</div>
              <div style={{ fontSize: size(14, 15, 21), color: actions[c] === 'off' ? TV.dim : TV.text, flexShrink: 0 }}>{tt(ACTION_LABEL[actions[c]])}</div>
            </div>
          ))}
          <div data-testid="tube-sb-credit" style={small}>{tt('sbCredit')}</div>
        </section>
      </div>

      {playing ? (
        <PlayerFrame key={playing.id} videoId={playing.id} startSec={playing.startSec} platform={platform} onClose={close} onEnded={close}
          onProgress={(s) => { last.current = s; if (s.status === 'playing') started.current = true }}
          {...(controllerFactory ? { controllerFactory } : {})} {...(loadSegments ? { loadSegments } : { loadSegments: fetchSegments })} />
      ) : null}
    </div>
  )
}
