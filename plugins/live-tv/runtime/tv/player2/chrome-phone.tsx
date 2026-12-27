'use client'

import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import { channelKey, type M3uChannel } from '../../live-tv-data'
import { formatClock } from '../../live-tv-ui'
import { RecordingErrorNote } from '../recording-error-note'
import { PHONE_STAGE_BOX } from '../mobile/player-chrome-phone'
import { TV } from '../tv-ui'
import { MIcons } from '../mobile/mobile-icons'
import { MT } from '../mobile/mobile-tokens'
import { lt, useLargeText } from '../mobile/use-large-text'
import { filterPlayerMenu } from '../player-menu-items'
import type { TvPlayerChromeProps } from '../tv-player-chrome'
import { P2, P2_SCRIM } from './tokens'
import { P2Icon, type P2IconName } from './icons'
import { formatLag } from './timeline-model'
import { cleanChannelName } from './title-clean'
import { PlayerTimeline } from './timeline'
import { formatRecElapsed } from './title-block'
import { multiviewKeyFor, panelModel, type PanelRow } from './side-panel'
import { guideChannels, useGuideRows } from './guide-sheet'
import { usePlayerModel } from './use-player-model'
import { AvOptions, GuideRows, NO_BUTTON, PanelRows } from './pointer-panels'

type Tab = 'channels' | 'matches'
type Over = 'guide' | 'av' | 'more' | null

/** Telefonens toppmarginal: kameran i skärmen och statusfältet. */
const SAFE_TOP = 'max(0px, var(--android-inset-top, 0px), env(safe-area-inset-top, 0px))'
const ONE_LINE = { minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' } as const
const BG = '#0A0D14'

/**
 * Live-spelarens krom på telefon, stående (handoffen 2026-12-27, ritad i
 * 390 × 844). Bilden ligger överst med kontrollerna i; kanal och program,
 * knapparna, Next och flikarna Channels/Matches/Guide ligger under. Ljud och
 * undertexter och tablån lägger sig över allt under bilden, som alltid syns.
 *
 * Spelarroten är en kolumn med scenen först (live-tv-player.tsx). Kromet
 * lägger därför sina delar som syskon: luften för statusfältet före scenen,
 * överlägget absolut över scenen, och resten som kolumnens sista barn.
 */
export function PlayerChromePhone({ channel, tv, controls, paused, onTogglePause, onClose }: TvPlayerChromeProps) {
  const [visible, setVisible] = useState(true)
  const [tab, setTab] = useState<Tab>('channels')
  const [over, setOver] = useState<Over>(null)
  const [guideIndex, setGuideIndex] = useState(0)
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set())
  const [scrubbing, setScrubbing] = useState(false)
  // Synläget (stor text): texten skalas och tryckytorna växer, som i den gamla telefonspelaren.
  const large = useLargeText()
  const hit = large.active ? 56 : 44
  // Sekundklockan går bara medan kontrollerna i bilden syns: varje tick ritar om hela kolumnen.
  const m = usePlayerModel({ channel, tv, controls, paused, onTogglePause, onClose, scrubbing, clockActive: visible })
  const { tt } = m

  // Kontrollerna i bilden göms av sig själva; ett tryck i bilden växlar dem.
  const timerRef = useRef<number | null>(null)
  const clearTimer = useCallback(() => { if (timerRef.current !== null) window.clearTimeout(timerRef.current); timerRef.current = null }, [])
  const reveal = useCallback(() => {
    setVisible(true)
    clearTimer()
    if (tv.bannerHideMs > 0) timerRef.current = window.setTimeout(() => setVisible(false), tv.bannerHideMs)
  }, [tv.bannerHideMs, clearTimer])
  useEffect(() => { reveal(); return clearTimer }, [reveal, clearTimer, m.key])
  const onStageTap = (event: ReactPointerEvent<HTMLDivElement>) => {
    const target = event.target instanceof Element ? event.target : null
    if (target?.closest('button, [role="slider"]')) { reveal(); return }
    if (visible) { clearTimer(); setVisible(false) } else reveal()
  }

  // Bakåt: det som ligger över stängs först, sedan spelaren.
  const keyRef = useRef<(event: KeyboardEvent) => void>(() => {})
  keyRef.current = (event) => {
    if (event.key !== 'Escape' && event.key !== 'Backspace') return
    if (tv.gateOpen) return
    event.preventDefault()
    event.stopImmediatePropagation()
    if (over) setOver(null)
    else onClose()
  }
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => keyRef.current(event)
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [])

  const minute = Math.floor(tv.nowMs / 60_000)
  /* eslint-disable react-hooks/exhaustive-deps */
  const rows = useMemo(() => panelModel({ tab, channel, tv, sources: m.sources, nowMs: minute * 60_000, picked }).rows, [tab, m.key, tv.neighbours, tv.pinnedKeys, tv.sport, m.sources, picked, minute])
  const gChannels = useMemo(() => guideChannels(channel, tv), [m.key, tv.neighbours, tv.pinnedKeys])
  /* eslint-enable react-hooks/exhaustive-deps */
  const gChannel = gChannels[Math.min(guideIndex, gChannels.length - 1)] ?? channel
  const guide = useGuideRows(over === 'guide' ? gChannel : null, tv.nowMs)

  const switchChannel = (next: M3uChannel) => { setOver(null); tv.onSwitchChannel(next) }
  const pickRow = (row: PanelRow) => {
    if (row.kind === 'channel') { if (!row.playing) tv.onSwitchChannel(row.channel) }
    else if (row.kind === 'match') tv.sport?.onSwitchMatch(row.match)
    else if (row.kind === 'together' && tv.sport) {
      const sport = tv.sport
      const keys = sport.matches.filter((x) => picked.has(x.id)).map((x) => multiviewKeyFor(x, sport)).filter((k): k is string => k !== null).slice(0, 4)
      if (keys.length >= 2) sport.onOpenMultiview(keys)
    }
  }
  const markMatch = (id: string) => setPicked((prev) => { const next = new Set(prev); if (next.has(id)) next.delete(id); else if (next.size < 4) next.add(id); return next })
  /** Source går till nästa källa vid tryck (handoffen: de andra ytorna visar en lista). */
  const nextSource = () => {
    const at = m.sources.findIndex((s) => s.current)
    m.sources[(at + 1) % m.sources.length]?.pick()
  }

  const icon = (label: string, name: P2IconName, run: () => void, opts: { on?: boolean; tone?: string } = {}) => (
    <button type="button" aria-label={label} aria-pressed={opts.on} onClick={run} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: opts.tone ?? '#fff', display: 'grid', placeItems: 'center' }}><P2Icon name={name} size={24} /></button>
  )
  const round = (label: string, name: P2IconName, size: number, run: () => void, disabled = false) => (
    <button type="button" aria-label={label} disabled={disabled} onClick={run} style={{ ...NO_BUTTON, width: size, height: size, borderRadius: '50%', border: size > 48 ? '1.5px solid rgba(255,255,255,.34)' : 0, background: 'rgba(8,11,18,.6)', color: disabled ? 'rgba(255,255,255,.35)' : '#fff', display: 'grid', placeItems: 'center' }}><P2Icon name={name} size={size > 48 ? 28 : size} /></button>
  )
  const tool = (id: string, name: P2IconName, label: string, text: string, run: () => void, opts: { on?: boolean; tone?: string } = {}) => (
    <button key={id} type="button" data-p2-tool={id} aria-label={label} aria-pressed={opts.on} onClick={run} style={{ ...NO_BUTTON, height: large.active ? 72 : 60, borderRadius: 12, background: 'transparent', color: opts.tone ?? (opts.on ? P2.selectedText : P2.text), fontSize: lt(12, large), fontWeight: 600, whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', gap: 5, minWidth: 0 }}>
      <P2Icon name={name} size={24} /><span style={{ maxWidth: '100%', ...ONE_LINE }}>{text}</span>
    </button>
  )
  const recOn = !!m.rec.active
  const tools = [
    controls?.av ? tool('av', 'audioSubtitles', tt('playerAudioSubs'), tt('playerAudio'), () => setOver('av')) : null,
    m.sources.length > 1 ? tool('source', 'source', tt('playerSource'), m.sourceLabel ?? tt('playerSource'), nextSource) : null,
    m.rec.enabled ? tool('record', 'record', recOn ? tt('stopRecording') : tt('playerRecord'), recOn ? `REC ${formatRecElapsed(m.recSeconds ?? 0)}` : m.rec.locked ? tt('plusBadge') : tt('playerRecord'), () => { void m.rec.toggle() }, { on: recOn, tone: recOn ? P2.recIcon : undefined }) : null,
    controls?.sleep ? tool('sleep', 'sleep', tt('playerSleep'), m.sleepLabel ?? tt('playerSleep'), controls.sleep.onCycle, { on: m.sleepLabel !== null }) : null,
    controls ? tool('picture', 'pictureFormat', `${tt('playerPicture')} · ${controls.aspectLabel}`, controls.aspectLabel, controls.onCycleAspect) : null,
    tool('more', 'multiview', tt('moreActions'), tt('moreActions'), () => setOver('more')),
  ].filter(Boolean)
  // Det som saknar egen knapp: kanalinfo, multiview, statistik.
  const moreActions = filterPlayerMenu([
    { key: 'info', label: tt('menuChannelDetails'), run: tv.onOpenChannelDetails },
    { key: 'multi', label: tt('menuMultiview'), run: tv.onOpenMultiview },
    { key: 'multi-add', label: tt('menuAddMultiview'), run: () => tv.onAddToMultiview(channel) },
    ...(controls?.stats ? [{ key: 'stats', label: controls.stats.on ? tt('menuStatsHide') : tt('menuStatsShow'), run: controls.stats.toggle }] : []),
  ], tv.playerMenuHidden ?? [])
  const tabs: { id: Tab | 'guide'; label: string }[] = [{ id: 'channels', label: tt('playerChannels') }, ...(tv.sport ? [{ id: 'matches' as const, label: tt('playerMatches') }] : []), { id: 'guide', label: tt('playerGuide') }]
  const together = rows.find((r): r is Extract<PanelRow, { kind: 'together' }> => r.kind === 'together')
  const range = m.tl.scale === 'program' ? `${formatClock(m.tl.from * 1000, tv.locale)} – ${formatClock(m.tl.to * 1000, tv.locale)}` : ''
  const head = (title: string) => (
    <div style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '8px 6px 4px 16px' }}>
      <div role="heading" aria-level={2} style={{ fontSize: 18, fontWeight: 700 }}>{title}</div>
      <button type="button" aria-label={tt('playerClosePanel')} onClick={() => setOver(null)} style={{ ...NO_BUTTON, width: 44, height: 44, borderRadius: 10, background: 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name="close" size={22} /></button>
    </div>
  )

  return (
    <>
      {/* order −1: luften ritas före scenen i spelarrotens kolumn. */}
      <div aria-hidden="true" style={{ order: -1, flexShrink: 0, height: SAFE_TOP, background: BG }} />
      <div data-testid="p2-stage" onPointerDown={onStageTap} style={{ position: 'absolute', top: SAFE_TOP, left: 0, right: 0, ...PHONE_STAGE_BOX, zIndex: 30, color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums' }}>
        {visible ? (
          <div style={{ position: 'absolute', inset: 0, background: P2_SCRIM.phone }}>
            <div style={{ position: 'absolute', left: 6, right: 6, top: 4, display: 'flex', justifyContent: 'space-between' }}>
              {icon(tt('playerClose'), 'close', onClose)}
              <span style={{ display: 'flex' }}>
                {controls ? icon(controls.muted ? tt('playerUnmute') : tt('playerMute'), 'volume', controls.onToggleMute, { on: controls.muted, tone: controls.muted ? P2.liveText : undefined }) : null}
                {controls?.onEnterPip ? <button type="button" aria-label={tt('playerPip')} onClick={controls.onEnterPip} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: '#fff', display: 'grid', placeItems: 'center' }}><MIcons.Pip size={22} /></button> : null}
                <button type="button" aria-label={tv.favourite ? tt('menuRemoveFavourite') : tt('menuAddFavourite')} aria-pressed={tv.favourite} onClick={tv.onToggleFavourite} style={{ ...NO_BUTTON, width: 44, height: 44, background: 'transparent', color: '#fff', display: 'grid', placeItems: 'center' }}><MIcons.Heart size={22} filled={tv.favourite} /></button>
                {controls ? icon(controls.fullscreen ? tt('playerExitFullscreen') : tt('playerFullscreen'), controls.fullscreen ? 'exitFullscreen' : 'fullscreen', controls.onToggleFullscreen) : null}
              </span>
            </div>
            <div style={{ position: 'absolute', left: 0, right: 0, top: '50%', transform: 'translateY(-60%)', display: 'flex', justifyContent: 'center', alignItems: 'center', gap: 34 }}>
              {m.seekable ? round(tt('playerBack30'), 'back30', 48, () => { m.seekBy(-30) }) : null}
              {round(paused ? tt('playerPlay') : tt('playerPause'), paused ? 'play' : 'pause', 64, onTogglePause)}
              {m.seekable ? round(tt('playerForward30'), 'forward30', 48, () => { m.seekBy(30) }, !m.behind) : null}
            </div>
            {m.isReplay ? (
              <span data-testid="p2-live" style={{ position: 'absolute', left: 10, bottom: 34, height: 30, padding: '0 10px', borderRadius: 8, background: 'rgba(8,11,18,.55)', color: P2.textSecondary, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center' }}>{tt('replay')}</span>
            ) : m.behind ? (
              // 30 px hög enligt handoffen; tryckytan är större än den ser ut (padding utanför).
              <button type="button" data-testid="p2-live" onClick={m.goLive} style={{ ...NO_BUTTON, position: 'absolute', left: 4, bottom: 28, padding: 6, background: 'transparent' }}>
                <span style={{ height: 30, padding: '0 10px', borderRadius: 8, background: P2.behind, color: P2.onBehind, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7, whiteSpace: 'nowrap' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: P2.onBehind }} />{tt('playerGoLive', { lag: formatLag(m.input.lag) })}</span>
              </button>
            ) : (
              <span data-testid="p2-live" style={{ position: 'absolute', left: 10, bottom: 34, height: 30, padding: '0 10px', borderRadius: 8, background: 'rgba(8,11,18,.55)', color: P2.liveText, fontSize: 13, fontWeight: 700, display: 'flex', alignItems: 'center', gap: 7 }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: P2.live }} />{tt('live')}</span>
            )}
            {range ? <span style={{ position: 'absolute', right: 16, bottom: 40, fontSize: 13, fontWeight: 600 }}>{range}</span> : null}
            <div style={{ position: 'absolute', left: 16, right: 16, bottom: 0 }} onPointerDown={() => setScrubbing(true)} onPointerUp={() => window.setTimeout(() => setScrubbing(false), 1500)} onPointerCancel={() => setScrubbing(false)}>
              <PlayerTimeline tl={m.tl} surface="phone" focused={scrubbing && m.seekable} pending={m.pending} lag={m.input.lag} locale={tv.locale} onSeekPct={m.seekPct} labels={false} />
            </div>
          </div>
        ) : null}
      </div>

      <div data-p2="phone" data-p2-safe-bottom="1" style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none', paddingBottom: MT.SAFE_BOTTOM, boxSizing: 'border-box', display: 'flex', flexDirection: 'column', background: BG, color: P2.text, fontFamily: TV.font, fontVariantNumeric: 'tabular-nums', lineHeight: 1.3 }}>
        {over === 'guide' ? (
          <section data-testid="p2-guide" aria-label={tt('playerGuide')} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {head(tt('playerToday'))}
            <div style={{ flex: 'none', display: 'flex', gap: 8, overflowX: 'auto', scrollbarWidth: 'none', padding: '4px 16px 10px' }}>
              {gChannels.map((c, i) => (
                <button key={channelKey(c)} type="button" aria-pressed={i === guideIndex} onClick={() => setGuideIndex(i)} style={{ ...NO_BUTTON, flex: 'none', height: 44, padding: '0 14px', borderRadius: 10, background: i === guideIndex ? P2.focus : P2.surfaceChip, color: P2.text, fontSize: 14, fontWeight: 600, whiteSpace: 'nowrap' }}>{cleanChannelName(c.name).name}</button>
              ))}
            </div>
            <div style={{ flex: 1, minHeight: 0, overflowY: 'auto', scrollbarWidth: 'none' }}>
              <GuideRows rows={guide.rows} loading={guide.loading} gChannel={gChannel} playingKey={m.key} tv={tv} onWatch={switchChannel} compact />
            </div>
          </section>
        ) : over === 'more' ? (
          <section data-testid="p2-more" aria-label={tt('moreActions')} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {head(tt('moreActions'))}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: '4px 16px 16px' }}>
              {moreActions.map((a) => (
                <button key={a.key} type="button" onClick={() => { setOver(null); a.run() }} style={{ ...NO_BUTTON, minHeight: large.active ? 64 : 52, padding: '0 14px', borderRadius: 12, background: P2.surfaceChip, color: P2.text, fontSize: lt(15, large), fontWeight: 600, textAlign: 'left' }}>{a.label}</button>
              ))}
            </div>
          </section>
        ) : over === 'av' && controls?.av ? (
          <section data-testid="p2-av" aria-label={tt('playerAudioSubs')} style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
            {head(tt('playerAudioSubs'))}
            <AvOptions av={controls.av} locale={tv.locale} />
          </section>
        ) : (
          <>
            <div style={{ flex: 'none', padding: '16px 16px 14px', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <span data-testid="p2-channel" style={{ fontSize: lt(14, large), fontWeight: 600, color: P2.textSecondary, display: 'flex', alignItems: 'center', gap: 10 }}>
                {m.channelLine}
                {m.recSeconds !== null ? <span data-testid="p2-rec" style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '2px 8px', borderRadius: 6, background: P2.rec, color: '#fff', fontSize: 12, fontWeight: 700 }}><span style={{ width: 7, height: 7, borderRadius: '50%', background: '#fff' }} />REC {formatRecElapsed(m.recSeconds)}</span> : null}
              </span>
              <div role="heading" aria-level={1} data-testid="p2-title" style={{ fontSize: lt(25, large), lineHeight: 1.2, fontWeight: 700, letterSpacing: '-.01em' }}>{m.title}</div>
              {m.quality || m.meta ? (
                <div data-testid="p2-meta" style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: lt(14, large), color: P2.textMutedTv }}>
                  {m.quality ? <span style={{ padding: '2px 7px', borderRadius: 5, border: '1px solid rgba(255,255,255,.3)', color: P2.text, fontSize: 12, fontWeight: 700 }}>{m.quality}</span> : null}
                  {m.meta ? <span style={ONE_LINE}>{m.meta}</span> : null}
                </div>
              ) : null}
            </div>
            {m.rec.error ? <div style={{ flex: 'none', padding: '0 16px 10px' }}><RecordingErrorNote error={m.rec.error} ps={(n) => n} tt={tt} onOpenSupporter={m.rec.openSupporter} /></div> : null}
            {tools.length > 0 ? <div data-testid="p2-tools" style={{ flex: 'none', display: 'grid', gridTemplateColumns: `repeat(${tools.length}, minmax(0, 1fr))`, padding: '0 8px 12px' }}>{tools}</div> : null}
            {m.next && tab === 'channels' ? (
              <div data-testid="p2-next" style={{ flex: 'none', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, margin: '0 16px', padding: '8px 8px 8px 14px', borderRadius: 12, background: P2.surfaceChip }}>
                <span style={{ fontSize: lt(14, large), fontWeight: 600, ...ONE_LINE }}><span style={{ color: P2.textMuted, fontWeight: 500 }}>{formatClock(m.next.programme.start, tv.locale)}</span>{'  '}{m.next.title}</span>
                <button type="button" aria-label={m.reminded ? tt('reminderSet') : tt('remindMe')} aria-pressed={m.reminded} onClick={m.toggleRemind} style={{ ...NO_BUTTON, flex: 'none', width: 44, height: 44, borderRadius: 10, background: m.reminded ? P2.selectedStrong : 'transparent', color: P2.text, display: 'grid', placeItems: 'center' }}><P2Icon name={m.reminded ? 'check' : 'bell'} size={22} /></button>
              </div>
            ) : null}
            <div role="tablist" style={{ flex: 'none', display: 'flex', gap: 4, padding: '14px 10px 4px' }}>
              {tabs.map((t) => (
                <button key={t.id} type="button" role="tab" aria-selected={t.id === tab} onClick={() => { if (t.id === 'guide') { setGuideIndex(0); setOver('guide') } else setTab(t.id) }} style={{ ...NO_BUTTON, height: hit, padding: '0 14px', borderRadius: 10, background: t.id === tab ? P2.focus : 'transparent', color: t.id === tab ? P2.text : P2.textMuted, fontSize: lt(15, large), fontWeight: 600 }}>{t.label}</button>
              ))}
            </div>
            <div style={{ flex: 'none', padding: '0 6px 24px', display: 'flex', flexDirection: 'column', gap: 2 }}>
              <PanelRows rows={rows} tv={tv} picked={picked} onPick={pickRow} onMark={markMatch} textScale={large.active ? large.textScale : 1} />
            </div>
            {together ? (
              <div style={{ flex: 'none', padding: '10px 16px 30px' }}>
                <button type="button" onClick={() => pickRow(together)} style={{ ...NO_BUTTON, width: '100%', height: 50, borderRadius: 12, background: P2.focus, color: P2.text, fontSize: 16, fontWeight: 700 }}>{tt('playerWatchTogether', { n: together.count })}</button>
              </div>
            ) : null}
          </>
        )}
      </div>
    </>
  )
}
