'use client'

import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { PillBtn, TOKENS, openExternalUrl, resolvePluginText, useLang, type MediaDetailsActionProps } from '@/lib/plugin-sdk'
import { forgetLists, hasAuth, onAuthChanged, titleApi } from './host'
import { commentCredit, createPanelController, titleRef, type PanelState } from './panel-controller'
import { fill, S, type Text } from './strings'

/// Detaljsidans WeTrakr-knapp och panel (steg 3). All logik bor i
/// panel-controller.ts; här ritas bara läget.

const ERRORS: Record<string, Text> = {
  paused: S.panelErrorPaused,
  'limit-note': S.panelErrorLimit,
  'limit-list': S.panelErrorLimitList,
  'note-empty': S.panelErrorNoteEmpty,
  load: S.panelErrorLoad,
}

export function WetrakrDetailsButton({ item, className }: MediaDetailsActionProps) {
  const { lang } = useLang()
  const ref = useMemo(() => titleRef(item as never), [item])
  const [open, setOpen] = useState(false)
  if (!ref) return null
  return (
    <>
      <button
        type="button"
        className={className}
        data-wetrakr-details=""
        onClick={() => setOpen(true)}
        style={{ borderRadius: 999, padding: '6px 14px', fontSize: 13, fontWeight: 600, color: '#fff', background: 'rgba(15,23,42,.55)', border: '1px solid rgba(255,255,255,.14)', cursor: 'pointer' }}
      >
        {resolvePluginText(S.panelOpen, lang)}
      </button>
      {open ? createPortal(<Panel tmdbId={ref.tmdbId} kind={ref.kind} title={item.title} onClose={() => setOpen(false)} />, document.body) : null}
    </>
  )
}

/** Händelser från panelen ska inte nå detaljsidan under (svep tillbaka, rullning). */
const stop = (event: SyntheticEvent) => event.stopPropagation()

function Panel({ tmdbId, kind, title, onClose }: { tmdbId: string; kind: 'movie' | 'show'; title: string; onClose: () => void }) {
  const { lang } = useLang()
  const tx = (text: Text) => resolvePluginText(text, lang)
  // Inloggningen kan ändras medan panelen är öppen (utgången session, frånkoppling).
  const authed = useSyncExternalStore(onAuthChanged, hasAuth, hasAuth)
  const controller = useMemo(
    () => createPanelController({ api: titleApi, ref: { tmdbId, kind }, forgetLists }),
    [tmdbId, kind],
  )
  const state = useSyncExternalStore(controller.subscribe, controller.get, controller.get)
  useEffect(() => { if (authed) void controller.open() }, [controller, authed])
  useEffect(() => {
    // Fångstfasen: detaljsidans egen Escape-lyssnare kör annars först och
    // stänger sidan under panelen. preventDefault säger åt den att stå ner.
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape') return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  return (
    <div
      data-wetrakr-panel=""
      onClick={onClose}
      onWheel={stop}
      onPointerDown={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onKeyDown={stop}
      style={{ position: 'fixed', inset: 0, zIndex: 2000, background: 'rgba(2,6,23,.6)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16 }}
    >
      <div
        role="dialog"
        aria-label={`WeTrakr · ${title}`}
        onClick={(event) => event.stopPropagation()}
        style={{ width: 'min(520px, 100%)', maxHeight: '85vh', overflowY: 'auto', borderRadius: 18, background: '#0f1422', border: '1px solid rgba(255,255,255,.08)', padding: 20, display: 'flex', flexDirection: 'column', gap: 16, color: TOKENS.text }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div>
            <div style={{ fontSize: 11, letterSpacing: '.14em', textTransform: 'uppercase', color: TOKENS.textDim }}>WeTrakr</div>
            <div style={{ fontSize: 17, fontWeight: 600 }}>{title}</div>
          </div>
          <PillBtn onClick={onClose}>{tx(S.panelClose)}</PillBtn>
        </div>
        {!authed ? <Muted>{tx(S.panelNotConnected)}</Muted> : <Body state={state} controller={controller} tx={tx} lang={lang} />}
      </div>
    </div>
  )
}

type Controller = ReturnType<typeof createPanelController>

function Body({ state, controller, tx, lang }: { state: PanelState; controller: Controller; tx: (t: Text) => string; lang: string }) {
  if (state.phase === 'loading' || state.phase === 'idle') return <Muted>{tx(S.panelLoading)}</Muted>
  if (state.phase === 'missing') return <Muted>{tx(S.panelMissing)}</Muted>
  if (state.phase === 'error' || !state.title) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <Muted>{tx(ERRORS[state.error ?? 'load'] ?? S.panelErrorLoad)}</Muted>
        <PillBtn onClick={() => { void controller.open() }}>{tx(S.panelRetry)}</PillBtn>
      </div>
    )
  }
  const t = state.title
  const number = (n: number, digits = 0) => n.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits })
  const errorText = state.error ? tx(ERRORS[state.error] ?? S.panelErrorGeneric) : null

  return (
    <>
      {errorText ? <div role="alert" style={{ fontSize: 12.5, color: '#ff8a96' }}>{errorText}</div> : null}

      {t.community ? (
        <Section label={tx(S.panelCommunity)}>
          <div style={{ fontSize: 15 }}>★ {number(t.community.rating, 1)} · {fill(tx(S.panelVotes), { n: number(t.community.votes) })}</div>
        </Section>
      ) : null}

      <Section label={tx(S.panelYourRating)}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((value) => (
            <button
              key={value}
              type="button"
              data-wetrakr-rate={value}
              aria-pressed={t.mine.rating === value}
              disabled={state.writing.rating}
              onClick={() => { void controller.rate(value) }}
              style={{ width: 34, height: 34, borderRadius: 999, cursor: 'pointer', fontWeight: 600, border: '1px solid rgba(255,255,255,.14)', color: '#fff', background: t.mine.rating != null && value <= t.mine.rating ? 'rgba(245,197,24,.85)' : 'rgba(255,255,255,.05)' }}
            >
              {value}
            </button>
          ))}
        </div>
        <Muted>{tx(S.panelRatingHint)}</Muted>
      </Section>

      <Section label={tx(S.panelFavorite)}>
        <button
          type="button"
          data-wetrakr-favorite=""
          aria-pressed={t.mine.favorite}
          disabled={state.writing.favorite}
          onClick={() => { void controller.toggleFavorite() }}
          style={{ alignSelf: 'flex-start', borderRadius: 999, padding: '6px 14px', cursor: 'pointer', color: '#fff', border: '1px solid rgba(255,255,255,.14)', background: t.mine.favorite ? 'rgba(255,90,106,.8)' : 'rgba(255,255,255,.05)' }}
        >
          {t.mine.favorite ? '♥' : '♡'} {tx(S.panelFavorite)}
        </button>
      </Section>

      <Section label={tx(S.panelLists)}>
        {t.lists.length === 0 ? <Muted>{tx(S.panelNoLists)}</Muted> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            {t.lists.map((list) => (
              <label key={list.id} style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 13.5, cursor: 'pointer' }}>
                <input type="checkbox" checked={list.included} disabled={state.busy} onChange={() => controller.toggleList(list.id)} />
                {list.name}
              </label>
            ))}
            {state.listsDirty ? <PillBtn variant="accent" onClick={() => { void controller.saveLists() }}>{tx(S.panelSaveLists)}</PillBtn> : null}
          </div>
        )}
      </Section>

      <Section label={tx(S.panelNote)}>
        {!state.note.loaded ? (
          <PillBtn onClick={() => { void controller.openNote() }}>{tx(S.panelNoteShow)}</PillBtn>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
            <textarea
              value={state.note.draftText}
              maxLength={10_000}
              onChange={(event) => controller.editNote(event.target.value)}
              rows={3}
              style={{ width: '100%', borderRadius: 10, padding: 10, background: 'rgba(255,255,255,.05)', color: '#fff', border: '1px solid rgba(255,255,255,.1)', fontSize: 13.5 }}
            />
            <label style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: 12.5 }}>
              <input type="checkbox" checked={state.note.draftSpoiler} onChange={(event) => controller.setNoteSpoiler(event.target.checked)} />
              {tx(S.panelNoteSpoiler)}
            </label>
            <div style={{ display: 'flex', gap: 8 }}>
              <PillBtn variant="accent" onClick={() => { void controller.saveNote() }}>{tx(S.panelSave)}</PillBtn>
              {state.note.text ? <PillBtn onClick={() => { void controller.removeNote() }}>{tx(S.panelRemove)}</PillBtn> : null}
            </div>
            <Muted>{tx(S.panelNoteHint)}</Muted>
          </div>
        )}
      </Section>

      {t.collection ? (
        <Section label={tx(S.panelCollection)}>
          <div style={{ fontSize: 13.5 }}>{fill(tx(S.panelCollectionProgress), { w: t.collection.watched, r: t.collection.released })}</div>
          {t.collection.status !== 'planning' && t.collection.status !== 'watched' ? (
            <PillBtn onClick={() => { void controller.planCollection() }}>{tx(S.panelPlanCollection)}</PillBtn>
          ) : null}
        </Section>
      ) : null}

      {state.comments?.enabled ? (
        <Section label={tx(S.panelComments)}>
          {state.comments.comments.length === 0 ? <Muted>{tx(S.panelNoComments)}</Muted> : state.comments.comments.map((comment) => (
            <div key={comment.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,.035)' }}>
              <div style={{ fontSize: 12, fontWeight: 600, color: TOKENS.textMute }}>{comment.author}</div>
              {comment.spoiler && !state.revealed.has(String(comment.id)) ? (
                <SpoilerButton label={tx(S.panelSpoiler)} onReveal={() => controller.reveal(comment.id)} />
              ) : (
                <div style={{ fontSize: 13.5, lineHeight: 1.45, whiteSpace: 'pre-wrap' }}>
                  {comment.parts.map((part, index) => (part.spoiler && !state.revealed.has(`${comment.id}:${index}`)
                    ? <SpoilerButton key={index} inline label={tx(S.panelSpoiler)} onReveal={() => controller.reveal(`${comment.id}:${index}`)} />
                    : <span key={index}>{part.text}</span>))}
                </div>
              )}
              {/* Varje kommentar krediterar sin källa och länkar till den på wetrakr.com (WeTrakrs villkor). */}
              <a
                href={comment.url}
                onClick={(event) => { event.preventDefault(); void openExternalUrl(comment.url) }}
                style={{ fontSize: 11.5, color: TOKENS.textDim, cursor: 'pointer', alignSelf: 'flex-start' }}
              >
                {commentCredit(comment.source, lang)} ↗
              </a>
            </div>
          ))}
        </Section>
      ) : null}

      {/* Attribution (WeTrakrs villkor). */}
      <div style={{ fontSize: 11.5, color: TOKENS.textDim }}>{tx(S.dataFromWetrakr)}</div>
    </>
  )
}

function SpoilerButton({ label, onReveal, inline = false }: { label: string; onReveal: () => void; inline?: boolean }) {
  return (
    <button
      type="button"
      onClick={onReveal}
      style={{ display: inline ? 'inline' : 'block', fontSize: 12.5, color: TOKENS.textDim, background: 'rgba(255,255,255,.06)', border: 'none', borderRadius: 6, cursor: 'pointer', padding: '0 6px' }}
    >
      {label}
    </button>
  )
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: 11, letterSpacing: '.1em', textTransform: 'uppercase', color: TOKENS.textDim }}>{label}</div>
      {children}
    </div>
  )
}

function Muted({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: 12.5, color: TOKENS.textMute }}>{children}</div>
}
