'use client'

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode, type SyntheticEvent } from 'react'
import { createPortal } from 'react-dom'
import { TOKENS, getTvKeyboardPanel, openExternalUrl, resolvePluginText, useLang, type MediaDetailsActionProps } from '@/lib/plugin-sdk'
import { forgetLists, hasAuth, onAuthChanged, titleApi } from './host'
import { commentCredit, createPanelController, titleRef, type PanelState } from './panel-controller'
import { GLASS_LAYER_CLASS, initialRatingFocus, isPanelBackKey, opener as openerParts, overlayAttrs, panelKeyReachesFocusEngine, panelLayout, panelSheetStyle, pillStyle, refocusIndex, stationProps, toggleStyle, type PanelLayout } from './panel-layout'
import { fill, S, type Text } from './strings'

/// Detaljsidans WeTrakr-knapp och panel. All logik bor i panel-controller.ts
/// och panel-layout.ts; här ritas bara läget.
///
/// Tre ytor (panel-layout.ts): `dialog` på dator, `sheet` (ark från
/// nederkanten) på telefon och `tv` för fjärren — värden skickar då
/// `tvFocusProps` och knappen står i raden bredvid Spela.
///
/// Typografi i `var(--st-*)`: tokens följer TV-scenens skala och synlägets
/// textstorlek. Ett px-värde hade blivit halva storleken på TV.

const ERRORS: Record<string, Text> = {
  paused: S.panelErrorPaused,
  'limit-note': S.panelErrorLimit,
  'limit-list': S.panelErrorLimitList,
  'note-empty': S.panelErrorNoteEmpty,
  load: S.panelErrorLoad,
}

const FONT = { label: 'var(--st-label)', small: 'var(--st-small)', body: 'var(--st-body)', h3: 'var(--st-h3)' }

function useViewportWidth(): number {
  return useSyncExternalStore(
    (notify) => {
      window.addEventListener('resize', notify)
      return () => window.removeEventListener('resize', notify)
    },
    () => window.innerWidth,
    () => 1024,
  )
}

export function WetrakrDetailsButton({ item, className, tvFocusProps, surface }: MediaDetailsActionProps) {
  const { lang } = useLang()
  const ref = useMemo(() => titleRef(item as never), [item])
  const [open, setOpen] = useState(false)
  const opener = useRef<HTMLButtonElement | null>(null)
  const tv = tvFocusProps != null
  if (!ref) return null
  const close = () => {
    setOpen(false)
    // Fjärren: fokus tillbaka till knappen, annars står motorn på en nod som
    // just försvann och nästa pil hoppar till sidans startfokus.
    if (tv) requestAnimationFrame(() => opener.current?.focus({ preventScroll: true }))
  }
  const look = openerParts(tv ? 'tv' : surface === 'phone' ? 'phone' : 'desktop')
  const label = resolvePluginText(S.panelOpen, lang)
  return (
    <>
      <button
        ref={opener}
        type="button"
        className={[className, look.className].filter(Boolean).join(' ')}
        data-wetrakr-details=""
        {...look.attrs}
        {...(tvFocusProps ?? {})}
        title={label}
        aria-label={label}
        onClick={() => setOpen(true)}
        style={look.style}
      >
        <span className={look.glyphClass}><WetrakrGlyph /></span>
        {look.labelClass ? <span data-hero-icon-label="" className={look.labelClass}>{label}</span> : null}
      </button>
      {open ? createPortal(<Panel tmdbId={ref.tmdbId} kind={ref.kind} title={item.title} tv={tv} onClose={close} />, document.body) : null}
    </>
  )
}

/** WeTrakr-märket: ett W i samma linjestil som ikonerna bredvid Spela. */
function WetrakrGlyph() {
  return (
    <svg className="h-3.5 w-3.5" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d="M3 6.5 7 18l5-9.5L17 18l4-11.5" />
    </svg>
  )
}

/** Händelser från panelen ska inte nå detaljsidan under (svep tillbaka, rullning). */
const stop = (event: SyntheticEvent) => event.stopPropagation()

const isTextField = (target: EventTarget | null) => {
  const el = target as HTMLElement | null
  return !!el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.isContentEditable)
}

function Panel({ tmdbId, kind, title, tv, onClose }: { tmdbId: string; kind: 'movie' | 'show'; title: string; tv: boolean; onClose: () => void }) {
  const { lang } = useLang()
  const tx = (text: Text) => resolvePluginText(text, lang)
  const layout = panelLayout({ tv, viewportWidth: useViewportWidth() })
  // Inloggningen kan ändras medan panelen är öppen (utgången session, frånkoppling).
  const authed = useSyncExternalStore(onAuthChanged, hasAuth, hasAuth)
  const controller = useMemo(
    () => createPanelController({ api: titleApi, ref: { tmdbId, kind }, forgetLists }),
    [tmdbId, kind],
  )
  const state = useSyncExternalStore(controller.subscribe, controller.get, controller.get)
  const [keyboardOpen, setKeyboardOpen] = useState(false)
  const box = useRef<HTMLDivElement | null>(null)
  useEffect(() => { if (authed) void controller.open() }, [controller, authed])
  useEffect(() => {
    // Fångstfasen: detaljsidans egen Bakåt-lyssnare kör annars först och
    // stänger sidan under panelen. preventDefault säger åt den att stå ner.
    const onKey = (event: KeyboardEvent) => {
      if (!isPanelBackKey({ key: event.key, layout, keyboardOpen, inTextField: isTextField(event.target) })) return
      event.preventDefault()
      event.stopPropagation()
      onClose()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose, layout, keyboardOpen])

  // Fjärren: startfokus i panelen (ditt betyg när läget laddat, annars Stäng).
  const loaded = state.title != null
  // Bara när panelen öppnas och när läget laddat — INTE när tangentbordet
  // stängs: då ska fokus stå kvar på Skriv anteckning (se återfokuseringen nedan).
  useEffect(() => {
    if (layout !== 'tv') return
    const init = box.current?.querySelector<HTMLElement>('[data-init]')
    init?.focus({ preventScroll: true })
  }, [layout, loaded, authed])

  // Fjärren: en knapp som försvinner efter tryck (Visa anteckning, Planera
  // samlingen, Spara listor, tangentbordet som stängs) tar fokus med sig.
  // Efter varje rendering: står fokus inte längre i panelen, flytta det till
  // stationen närmast platsen där det senast stod.
  // Samma knapp går först, om den finns kvar och går att fokusera (en
  // inaktiverad betygsknapp under en skrivning tappar fokus till body och
  // får tillbaka det när skrivningen är klar).
  const last = useRef<{ el: HTMLElement; top: number; left: number } | null>(null)
  const posIn = (el: HTMLElement, root: HTMLElement) => {
    const r = el.getBoundingClientRect()
    const b = root.getBoundingClientRect()
    return { top: r.top - b.top + root.scrollTop, left: r.left - b.left }
  }
  useEffect(() => {
    const root = box.current
    const was = last.current
    if (layout !== 'tv' || keyboardOpen || !root || !was) return
    if (root.contains(document.activeElement)) return
    if (root.contains(was.el) && !(was.el as HTMLButtonElement).disabled) {
      was.el.focus({ preventScroll: false })
      return
    }
    const stations = Array.from(root.querySelectorAll<HTMLElement>('[data-f]'))
    const index = refocusIndex(was, stations.map((el) => ({ ...posIn(el, root), disabled: (el as HTMLButtonElement).disabled })))
    if (index >= 0) stations[index].focus({ preventScroll: false })
  })

  const { overlay, frame, box: boxStyle } = panelSheetStyle(layout)
  const Keyboard = layout === 'tv' ? getTvKeyboardPanel() : null

  return (
    <div
      data-wetrakr-panel=""
      data-wetrakr-layout={layout}
      {...overlayAttrs(layout)}
      onClick={onClose}
      onWheel={stop}
      onPointerDown={stop}
      onTouchStart={stop}
      onTouchMove={stop}
      onKeyDown={(event) => { if (!panelKeyReachesFocusEngine(layout, event.key)) event.stopPropagation() }}
      style={overlay}
    >
      <div style={frame} onClick={(event) => event.stopPropagation()}>
      {/* Sidomenyns glas, i ett eget lager bakom den rullande rutan. */}
      <div aria-hidden data-wetrakr-glass="" className={GLASS_LAYER_CLASS} style={{ position: 'absolute', inset: 0, zIndex: -1, margin: 0 }} />
      <div
        ref={box}
        role="dialog"
        aria-modal="true"
        aria-label={`WeTrakr · ${title}`}
        onClick={(event) => event.stopPropagation()}
        onFocus={(event) => { if (box.current) last.current = { el: event.target as HTMLElement, ...posIn(event.target as HTMLElement, box.current) } }}
        style={{ ...boxStyle, color: TOKENS.text }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontSize: FONT.label, letterSpacing: '.14em', textTransform: 'uppercase', color: TOKENS.textDim }}>WeTrakr</div>
            <div style={{ fontSize: FONT.h3, fontWeight: 600, overflowWrap: 'anywhere' }}>{title}</div>
          </div>
          <Pill layout={layout} compact init={!loaded || !authed} onClick={onClose}>{tx(S.panelClose)}</Pill>
        </div>
        {!authed
          ? <Muted>{tx(S.panelNotConnected)}</Muted>
          : <Body state={state} controller={controller} tx={tx} lang={lang} layout={layout} onEditNote={Keyboard ? () => setKeyboardOpen(true) : null} />}
      </div>
      </div>
      {Keyboard && keyboardOpen ? (
        // Barn till överlägget (position: fixed) — tangentbordspanelen är
        // absolut placerad och täcker då hela skärmen, inte bara rutans
        // rullade del. Den äger Bakåt och Backspace medan den är öppen.
        <div onClick={(event) => event.stopPropagation()}>
          <Keyboard
            title={tx(S.panelNote)}
            hint={tx(S.panelNoteHint)}
            initial={state.note.draftText}
            maxLength={10_000}
            onDone={(value) => { controller.editNote(value); setKeyboardOpen(false) }}
            onClose={() => setKeyboardOpen(false)}
          />
        </div>
      ) : null}
    </div>
  )
}

type Controller = ReturnType<typeof createPanelController>

function Body({ state, controller, tx, lang, layout, onEditNote }: {
  state: PanelState
  controller: Controller
  tx: (t: Text) => string
  lang: string
  layout: PanelLayout
  onEditNote: (() => void) | null
}) {
  if (state.phase === 'loading' || state.phase === 'idle') return <Muted>{tx(S.panelLoading)}</Muted>
  if (state.phase === 'missing') return <Muted>{tx(S.panelMissing)}</Muted>
  if (state.phase === 'error' || !state.title) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10, alignItems: 'flex-start' }}>
        <Muted>{tx(ERRORS[state.error ?? 'load'] ?? S.panelErrorLoad)}</Muted>
        <Pill layout={layout} onClick={() => { void controller.open() }}>{tx(S.panelRetry)}</Pill>
      </div>
    )
  }
  const t = state.title
  const number = (n: number, digits = 0) => n.toLocaleString(lang, { maximumFractionDigits: digits, minimumFractionDigits: digits })
  const errorText = state.error ? tx(ERRORS[state.error] ?? S.panelErrorGeneric) : null
  const focusRating = initialRatingFocus(t.mine.rating)
  const rateSize = layout === 'tv' ? '2.75rem' : layout === 'sheet' ? 40 : 34
  const tvEditing = layout === 'tv'

  return (
    <>
      {errorText ? <div role="alert" style={{ fontSize: FONT.small, color: '#ff8a96' }}>{errorText}</div> : null}

      {t.community ? (
        <Section label={tx(S.panelCommunity)}>
          <div style={{ fontSize: FONT.h3 }}>★ {number(t.community.rating, 1)} · {fill(tx(S.panelVotes), { n: number(t.community.votes) })}</div>
        </Section>
      ) : null}

      <Section label={tx(S.panelYourRating)}>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          {Array.from({ length: 10 }, (_, i) => i + 1).map((value) => (
            <button
              key={value}
              type="button"
              {...stationProps(layout, { init: value === focusRating })}
              data-wetrakr-rate={value}
              aria-pressed={t.mine.rating === value}
              disabled={state.writing.rating}
              onClick={() => { void controller.rate(value) }}
              style={{ width: rateSize, height: rateSize, borderRadius: 999, cursor: 'pointer', fontSize: FONT.body, fontWeight: 600, border: '1px solid rgba(255,255,255,.14)', color: '#fff', background: t.mine.rating != null && value <= t.mine.rating ? 'rgba(245,197,24,.85)' : 'rgba(255,255,255,.05)' }}
            >
              {value}
            </button>
          ))}
        </div>
        <Muted>{tx(S.panelRatingHint)}</Muted>
      </Section>

      <Section label={tx(S.panelFavorite)}>
        <Toggle layout={layout} pressed={t.mine.favorite} disabled={state.writing.favorite} onClick={() => { void controller.toggleFavorite() }} activeColor="rgba(255,90,106,.8)" marker={t.mine.favorite ? '♥' : '♡'} dataAttr="data-wetrakr-favorite">
          {tx(S.panelFavorite)}
        </Toggle>
      </Section>

      <Section label={tx(S.panelLists)}>
        {t.lists.length === 0 ? <Muted>{tx(S.panelNoLists)}</Muted> : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6, alignItems: 'flex-start' }}>
            {/* Växlingsknappar, inte kryssrutor: fjärren når dem och tummen träffar dem. */}
            {t.lists.map((list) => (
              <Toggle key={list.id} layout={layout} pressed={list.included} disabled={state.busy} onClick={() => controller.toggleList(list.id)} marker={list.included ? '✓' : '+'} dataAttr="data-wetrakr-list">
                {list.name}
              </Toggle>
            ))}
            {state.listsDirty ? <Pill layout={layout} accent onClick={() => { void controller.saveLists() }}>{tx(S.panelSaveLists)}</Pill> : null}
          </div>
        )}
      </Section>

      <Section label={tx(S.panelNote)}>
        {!state.note.loaded ? (
          <Pill layout={layout} onClick={() => { void controller.openNote() }}>{tx(S.panelNoteShow)}</Pill>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 8, alignItems: 'flex-start' }}>
            {tvEditing ? (
              // Fjärren: texten visas, och skrivs med appens TV-tangentbord.
              // En äldre värd utan tangentbordet visar bara texten.
              <>
                <div style={{ fontSize: FONT.body, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere', color: state.note.draftText ? TOKENS.text : TOKENS.textMute }}>
                  {state.note.draftText || tx(S.panelNoteNone)}
                </div>
                {onEditNote ? <Pill layout={layout} onClick={onEditNote}>{tx(S.panelNoteEdit)}</Pill> : null}
              </>
            ) : (
              <textarea
                value={state.note.draftText}
                maxLength={10_000}
                aria-label={tx(S.panelNote)}
                onChange={(event) => controller.editNote(event.target.value)}
                rows={3}
                style={{ width: '100%', boxSizing: 'border-box', borderRadius: 10, padding: 10, background: 'rgba(255,255,255,.05)', color: '#fff', border: '1px solid rgba(255,255,255,.1)', fontSize: FONT.body }}
              />
            )}
            {!tvEditing || onEditNote ? (
              <>
                <Toggle layout={layout} pressed={state.note.draftSpoiler} onClick={() => controller.setNoteSpoiler(!state.note.draftSpoiler)} marker={state.note.draftSpoiler ? '✓' : '+'} dataAttr="data-wetrakr-note-spoiler">
                  {tx(S.panelNoteSpoiler)}
                </Toggle>
                <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                  <Pill layout={layout} accent onClick={() => { void controller.saveNote() }}>{tx(S.panelSave)}</Pill>
                  {state.note.text ? <Pill layout={layout} onClick={() => { void controller.removeNote() }}>{tx(S.panelRemove)}</Pill> : null}
                </div>
              </>
            ) : null}
            <Muted>{tx(S.panelNoteHint)}</Muted>
          </div>
        )}
      </Section>

      {t.collection ? (
        <Section label={tx(S.panelCollection)}>
          <div style={{ fontSize: FONT.body }}>{fill(tx(S.panelCollectionProgress), { w: t.collection.watched, r: t.collection.released })}</div>
          {t.collection.status !== 'planning' && t.collection.status !== 'watched' ? (
            <Pill layout={layout} onClick={() => { void controller.planCollection() }}>{tx(S.panelPlanCollection)}</Pill>
          ) : null}
        </Section>
      ) : null}

      {state.comments?.enabled ? (
        <Section label={tx(S.panelComments)}>
          {state.comments.comments.length === 0 ? <Muted>{tx(S.panelNoComments)}</Muted> : state.comments.comments.map((comment) => (
            <div key={comment.id} style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '8px 10px', borderRadius: 10, background: 'rgba(255,255,255,.035)' }}>
              <div style={{ fontSize: FONT.small, fontWeight: 600, color: TOKENS.textMute }}>{comment.author}</div>
              {comment.spoiler && !state.revealed.has(String(comment.id)) ? (
                <SpoilerButton layout={layout} label={tx(S.panelSpoiler)} onReveal={() => controller.reveal(comment.id)} />
              ) : (
                <div style={{ fontSize: FONT.body, lineHeight: 1.45, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
                  {comment.parts.map((part, index) => (part.spoiler && !state.revealed.has(`${comment.id}:${index}`)
                    ? <SpoilerButton key={index} layout={layout} inline label={tx(S.panelSpoiler)} onReveal={() => controller.reveal(`${comment.id}:${index}`)} />
                    : <span key={index}>{part.text}</span>))}
                </div>
              )}
              {/* Varje kommentar krediterar sin källa (WeTrakrs villkor). På
                  TV är det text: en länk ut ur appen går inte att följa med fjärren. */}
              {layout === 'tv' ? (
                <div style={{ fontSize: FONT.small, color: TOKENS.textDim }}>{commentCredit(comment.source, lang)}</div>
              ) : (
                <a
                  href={comment.url}
                  onClick={(event) => { event.preventDefault(); void openExternalUrl(comment.url) }}
                  style={{ fontSize: FONT.small, color: TOKENS.textDim, cursor: 'pointer', alignSelf: 'flex-start' }}
                >
                  {commentCredit(comment.source, lang)} ↗
                </a>
              )}
            </div>
          ))}
        </Section>
      ) : null}

      {/* Attribution (WeTrakrs villkor). */}
      <div style={{ fontSize: FONT.small, color: TOKENS.textDim }}>{tx(S.dataFromWetrakr)}</div>
    </>
  )
}

function Pill({ layout, onClick, children, accent = false, init = false, compact = false }: { layout: PanelLayout; onClick: () => void; children: ReactNode; accent?: boolean; init?: boolean; compact?: boolean }) {
  return (
    <button type="button" {...stationProps(layout, { init })} onClick={onClick} style={pillStyle(layout, accent, compact)}>
      {children}
    </button>
  )
}

function Toggle({ layout, pressed, disabled, onClick, children, marker, activeColor, dataAttr }: {
  layout: PanelLayout
  pressed: boolean
  disabled?: boolean
  onClick: () => void
  children: ReactNode
  marker: string
  activeColor?: string
  dataAttr: string
}) {
  return (
    <button
      type="button"
      {...stationProps(layout)}
      {...{ [dataAttr]: '' }}
      aria-pressed={pressed}
      disabled={disabled}
      onClick={onClick}
      style={toggleStyle(layout, pressed, activeColor)}
    >
      <span aria-hidden="true">{marker}</span>
      <span style={{ overflowWrap: 'anywhere' }}>{children}</span>
    </button>
  )
}

function SpoilerButton({ layout, label, onReveal, inline = false }: { layout: PanelLayout; label: string; onReveal: () => void; inline?: boolean }) {
  return (
    <button
      type="button"
      {...stationProps(layout)}
      onClick={onReveal}
      style={{ display: inline ? 'inline' : 'block', fontSize: FONT.small, color: TOKENS.textDim, background: 'rgba(255,255,255,.06)', border: 'none', borderRadius: 6, cursor: 'pointer', padding: '0 6px' }}
    >
      {label}
    </button>
  )
}

function Section({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
      <div style={{ fontSize: FONT.label, letterSpacing: '.1em', textTransform: 'uppercase', color: TOKENS.textDim }}>{label}</div>
      {children}
    </div>
  )
}

function Muted({ children }: { children: ReactNode }) {
  return <div style={{ fontSize: FONT.small, color: TOKENS.textMute }}>{children}</div>
}
