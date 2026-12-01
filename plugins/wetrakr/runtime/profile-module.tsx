import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react'
import { openExternalUrl, useLang, type ProfileModuleProps } from '@/lib/plugin-sdk'
import { profileData } from './host'
import type { Poster, ProfileSnapshot } from './profile-data'
import { cardModel, fmt, moduleState, recentFriends, relTime, totalCells, type TotalCell } from './profile-view-model'
import { PT, chipOff, chipOn, kicker, tabular } from './profile-tokens'
import { fill, pick, S } from './strings'

/// WeTrakr-modulen på profilsidan (handoff design_handoff_wetrakr_module).
/// Kortet: tre siffror och de senaste betygen. Vyn: siffror, vänner,
/// favoriter/betyg och listor — en lista läggs som hemrad med ett tryck.
/// Värden ritar kortets ram, modulhuvudet, fliken och telefonens ark.

function useSnapshot(full: boolean): ProfileSnapshot {
  const snap = useSyncExternalStore(profileData.subscribe, profileData.snapshot, profileData.snapshot)
  useEffect(() => { profileData.load({ full }) }, [full])
  return snap
}

const WETRAKR_URL = 'https://wetrakr.com'
const focusable = (tv: boolean) => (tv ? { 'data-f': '' } : {})

function PosterImg({ poster, radius, style }: { poster: Poster; radius: string; style?: CSSProperties }) {
  const [broken, setBroken] = useState(false)
  return (
    <div style={{ position: 'relative', aspectRatio: '2 / 3', borderRadius: radius, overflow: 'hidden', background: PT.placeholder, ...style }}>
      {poster.posterUrl && !broken
        ? <img src={poster.posterUrl} alt="" loading="lazy" onError={() => setBroken(true)} style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }} />
        : null}
    </div>
  )
}

function Placeholder({ style }: { style?: CSSProperties }) {
  return <div style={{ background: PT.placeholder, borderRadius: '.375rem', ...style }} />
}

// ── Kortet ────────────────────────────────────────────────────────────────

export function WetrakrProfilePreview(_props: ProfileModuleProps) {
  const { lang } = useLang()
  const model = cardModel(useSnapshot(false), lang)
  const column: CSSProperties = { display: 'flex', flexDirection: 'column', justifyContent: 'space-between', height: '100%' }
  if (model.state === 'loading') {
    return (
      <div style={column}>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '.75rem' }}>
          {[0, 1, 2].map((i) => <Placeholder key={i} style={{ height: '2.1rem' }} />)}
        </div>
        <div style={{ fontSize: '.6875rem', color: PT.faint }}>{pick(S.profFetching, lang)}</div>
      </div>
    )
  }
  if (model.state === 'empty') {
    return <div style={{ ...column, justifyContent: 'center', fontSize: '.8125rem', lineHeight: 1.45, color: PT.muted }}>{pick(S.profEmptyCard, lang)}</div>
  }
  return (
    <div style={column}>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3,1fr)', gap: '.75rem' }}>
        {model.totals.map((c) => (
          <div key={c.key}>
            <div style={{ ...tabular, fontSize: '1.25rem', fontWeight: 600, lineHeight: 1, color: c.missing ? PT.faint : PT.text }}>{c.value}</div>
            <div style={{ marginTop: '.25rem', fontSize: '.6875rem', color: PT.muted }}>{c.missing && c.key === 'hours' ? pick(S.profTotalsNotLoaded, lang) : pick(c.label, lang)}</div>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', gap: '.375rem' }}>
        {model.posters.map((p) => (
          <div key={`${p.mediaType}:${p.tmdbId}`} style={{ position: 'relative', width: '2.25rem' }}>
            <PosterImg poster={p} radius=".375rem" style={{ width: '2.25rem', height: '3.25rem', aspectRatio: 'auto' }} />
            {p.score != null ? <ScorePill score={p.score} lang={lang} corner /> : null}
          </div>
        ))}
      </div>
    </div>
  )
}

function ScorePill({ score, lang, corner }: { score: number; lang: string; corner?: boolean }) {
  const pos: CSSProperties = corner ? { right: '-.27em', bottom: '-.27em' } : { left: '.375rem', top: '.375rem' }
  return (
    <span style={{
      position: 'absolute', ...pos, ...tabular, padding: corner ? '0 .3em' : '.1rem .45rem', borderRadius: 999,
      background: PT.bg, border: `1px solid ${PT.cardBorder}`, color: PT.text, fontSize: corner ? '.6875rem' : '.75rem', fontWeight: 600, lineHeight: 1.4,
    }}>{corner ? fmt(score, lang) : `★ ${fmt(score, lang)}`}</span>
  )
}

// ── Vyn ───────────────────────────────────────────────────────────────────

function Section({ title, right, children }: { title: string; right?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '.75rem', marginBottom: '.875rem' }}>
        <div style={{ ...kicker, color: PT.text2 }}>{title}</div>
        {right}
      </div>
      {children}
    </section>
  )
}

function TotalCard({ cell, lang, phone }: { cell: TotalCell; lang: string; phone: boolean }) {
  return (
    <div style={{ background: PT.card, border: `1px solid ${PT.cardBorder}`, borderRadius: phone ? '1.125rem' : '1.25rem', padding: phone ? '1rem' : '1.25rem' }}>
      <div style={{ ...kicker, color: PT.muted }}>{pick(cell.label, lang)}</div>
      {cell.value == null
        ? <Placeholder style={{ marginTop: '.75rem', height: phone ? '1.75rem' : '2.25rem', width: '70%' }} />
        : <div style={{ ...tabular, marginTop: '.625rem', fontSize: phone ? '1.75rem' : '2.25rem', fontWeight: 600, lineHeight: 1, color: cell.missing ? PT.faint : PT.text }}>{cell.value}</div>}
      {cell.sub ? <div style={{ marginTop: '.5rem', fontSize: '.8125rem', color: PT.text2 }}>{cell.sub}</div> : null}
    </div>
  )
}

/** Kort bekräftelse när en lista lagts som hemrad. */
function useToast(): [string | null, (text: string) => void] {
  const [text, setText] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current) }, [])
  return [text, (next) => {
    setText(next)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => setText(null), 2600)
  }]
}

export function WetrakrProfileView({ tv, phone, openTitle, addListRow }: ProfileModuleProps) {
  const { lang } = useLang()
  const snap = useSnapshot(true)
  const state = moduleState(snap)
  const [toast, showToast] = useToast()
  const [tab, setTab] = useState<'favorites' | 'ratings'>('favorites')
  const [retrying, setRetrying] = useState(false)
  const now = Date.now()
  const f = focusable(tv)
  const ring = tv ? 'focus-card-ring' : undefined

  // Ett klick frågar först (Jerry 2026-12-01: "ett val om man vill lägga till på startsidan eller inte").
  const [pending, setPending] = useState<{ listId: string; name: string } | null>(null)
  const addRow = (listId: string, name: string) => setPending({ listId, name })
  const confirmAdd = (listId: string, name: string) => {
    setPending(null)
    const result = addListRow('wetrakr', listId)
    const text = result === 'full' ? S.profRowFull : result === 'exists' ? S.profRowExists : S.profRowAdded
    showToast(fill(pick(text, lang), { name }))
  }
  const open = (p: Poster) => openTitle({ mediaType: p.mediaType, tmdbId: p.tmdbId })

  const footer = (
    <div style={{ borderTop: `1px solid ${PT.cardBorder}`, paddingTop: '1rem', fontSize: '.75rem', color: PT.faint, display: 'flex', flexWrap: 'wrap', gap: '.5rem 1rem', alignItems: 'baseline' }}>
      <span>{pick(S.profFooter, lang)}</span>
      <button type="button" {...f} onClick={() => { void openExternalUrl(WETRAKR_URL) }}
        style={{ color: PT.text2, textDecoration: 'underline', textDecorationColor: 'rgba(255,255,255,.2)', textUnderlineOffset: '.2em', background: 'none', border: 0, padding: 0, font: 'inherit', cursor: 'pointer' }}>
        wetrakr.com ↗
      </button>
    </div>
  )

  if (state === 'empty') {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: '2.5rem' }}>
        <div style={{ background: PT.card, border: `1px solid ${PT.cardBorder}`, borderRadius: '1.25rem', padding: phone ? '1.25rem' : '2rem' }}>
          <div style={{ fontSize: '1.375rem', fontWeight: 600 }}>{pick(S.profEmptyTitle, lang)}</div>
          <p style={{ marginTop: '.5rem', maxWidth: '36rem', fontSize: '.9375rem', lineHeight: 1.6, color: PT.muted }}>{pick(S.profEmptyBody, lang)}</p>
        </div>
        {footer}
      </div>
    )
  }

  const cells = totalCells(snap, lang)
  const friends = snap.friends.state === 'ok' ? recentFriends(snap.friends.data, now) : []
  const favs = snap.favorites.state === 'ok' ? snap.favorites.data : null
  const rates = snap.ratings.state === 'ok' ? snap.ratings.data : null
  const counts = snap.totals.state === 'ok' ? snap.totals.data : null
  const shownTab = tab === 'favorites' && favs?.length === 0 && rates?.length ? 'ratings' : tab
  const shownPosters = shownTab === 'favorites' ? favs : rates

  const posterGrid = phone ? 'repeat(3,1fr)' : `repeat(auto-fill,minmax(${tv ? '7rem' : '7.5rem'},1fr))`
  const lists = snap.lists.state === 'ok' ? snap.lists.data : null
  const groups = lists ? [
    { label: S.profYourLists, rows: lists.own },
    { label: S.profLikedLists, rows: lists.liked },
    { label: S.profFollowedLists, rows: lists.followed },
  ].filter((g) => g.rows.length > 0) : []
  const statuses = snap.statuses.state === 'ok' ? snap.statuses.data.filter((s) => s.count != null) : []

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: phone ? '2rem' : '2.5rem', position: 'relative' }}>
      {state === 'partial' ? (
        <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: '1rem', background: PT.card, border: `1px solid ${PT.cardBorder}`, borderRadius: '1.25rem', padding: '1rem 1.25rem' }}>
          <p style={{ margin: 0, maxWidth: '40rem', fontSize: '.875rem', lineHeight: 1.5, color: PT.text2 }}>{pick(S.profPartial, lang)}</p>
          <button type="button" {...f} disabled={retrying} style={chipOff}
            onClick={() => { setRetrying(true); void profileData.retryTotals().finally(() => setRetrying(false)) }}>
            {pick(retrying ? S.profTrying : S.panelRetry, lang)}
          </button>
        </div>
      ) : null}

      <div style={{ display: 'grid', gap: phone ? '.625rem' : '.875rem', gridTemplateColumns: phone ? 'repeat(2,1fr)' : `repeat(auto-fit,minmax(min(100%,${tv ? '9rem' : '10.5rem'}),1fr))` }}>
        {cells.map((c) => <TotalCard key={c.key} cell={c} lang={lang} phone={phone} />)}
      </div>

      {snap.friends.state === 'loading' || friends.length > 0 ? (
        <Section title={pick(S.profFriendsTitle, lang)} right={<span style={{ fontSize: '.75rem', color: PT.faint }}>{pick(S.profLast7, lang)}</span>}>
          <div style={{ display: 'flex', gap: '.875rem', overflowX: 'auto', paddingBottom: '.25rem', ...(phone ? { margin: '0 -1rem', padding: '0 1rem .25rem' } : {}) }}>
            {snap.friends.state === 'loading'
              ? [0, 1, 2, 3, 4].map((i) => <Placeholder key={i} style={{ flex: 'none', width: phone ? '7.25rem' : tv ? '8.5rem' : '9rem', aspectRatio: '2 / 3', borderRadius: '.75rem' }} />)
              : friends.map((fr) => (
                <button key={`${fr.mediaType}:${fr.tmdbId}`} type="button" {...f} className={ring} onClick={() => open(fr)}
                  style={{ flex: 'none', width: phone ? '7.25rem' : tv ? '8.5rem' : '9rem', textAlign: 'left', background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer', borderRadius: '.75rem' }}>
                  <PosterImg poster={fr} radius=".75rem" />
                  <div style={{ marginTop: '.5rem', fontSize: '.875rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{fr.title}</div>
                  <div style={{ marginTop: '.25rem', display: 'flex', alignItems: 'center', gap: '.375rem', fontSize: '.75rem', color: PT.muted, minWidth: 0 }}>
                    <span style={{ flex: 'none', width: '1.67em', height: '1.67em', borderRadius: 999, display: 'grid', placeItems: 'center', background: PT.chipBg, border: `1px solid ${PT.chipBorder}`, color: PT.text2, fontSize: '.6875rem', fontWeight: 600 }}>
                      {(fr.who ?? '?').slice(0, 1).toLocaleUpperCase()}
                    </span>
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{[fr.who, relTime(fr.at, now, lang)].filter(Boolean).join(' · ')}</span>
                  </div>
                </button>
              ))}
          </div>
        </Section>
      ) : null}

      {(favs?.length || rates?.length) ? (
        <Section title={pick(S.profFavRatTitle, lang)} right={(
          <div style={{ display: 'flex', gap: '.5rem' }}>
            {favs?.length ? <button type="button" {...f} style={shownTab === 'favorites' ? chipOn : chipOff} onClick={() => setTab('favorites')}>{pick(S.profFavorites, lang)} {counts?.favorites != null ? fmt(counts.favorites, lang) : ''}</button> : null}
            {rates?.length ? <button type="button" {...f} style={shownTab === 'ratings' ? chipOn : chipOff} onClick={() => setTab('ratings')}>{pick(S.profRatings, lang)} {counts?.ratings != null ? fmt(counts.ratings, lang) : ''}</button> : null}
          </div>
        )}>
          <div style={{ display: 'grid', gap: phone ? '.625rem' : '.875rem', gridTemplateColumns: posterGrid }}>
            {(shownPosters ?? []).slice(0, phone ? 12 : 24).map((p) => (
              <button key={`${p.mediaType}:${p.tmdbId}`} type="button" {...f} className={ring} onClick={() => open(p)}
                style={{ textAlign: 'left', background: 'none', border: 0, padding: 0, color: 'inherit', cursor: 'pointer', borderRadius: '.75rem', minWidth: 0 }}>
                <div style={{ position: 'relative' }}>
                  <PosterImg poster={p} radius=".75rem" />
                  {shownTab === 'ratings' && p.score != null ? <ScorePill score={p.score} lang={lang} /> : null}
                </div>
                <div style={{ marginTop: '.375rem', fontSize: '.8125rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{p.title}</div>
              </button>
            ))}
          </div>
        </Section>
      ) : null}

      {groups.length > 0 || statuses.length > 0 ? (
        <Section title={pick(S.profListsTitle, lang)}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
            {groups.map((g) => (
              <div key={g.label.en}>
                <div style={{ marginBottom: '.5rem', fontSize: '.75rem', color: PT.muted }}>{pick(g.label, lang)}</div>
                {phone ? (
                  <div style={{ background: PT.card, border: `1px solid ${PT.cardBorder}`, borderRadius: '1rem', overflow: 'hidden' }}>
                    {g.rows.map((row, i) => (
                      <button key={row.listId} type="button" onClick={() => addRow(row.listId, row.name)}
                        style={{ display: 'flex', width: '100%', minHeight: '3.25rem', alignItems: 'center', gap: '.75rem', padding: '.75rem 1rem', background: 'none', border: 0, borderTop: i ? `1px solid ${PT.cardBorder}` : 0, color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                        <span style={{ flex: 1, minWidth: 0, fontSize: '.9375rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</span>
                        {row.itemCount != null ? <span style={{ fontSize: '.8125rem', color: PT.muted }}>{fmt(row.itemCount, lang)}</span> : null}
                        <span style={{ fontSize: '1.25rem', color: PT.faint }}>›</span>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div style={{ display: 'grid', gap: '.625rem', gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%,15rem),1fr))' }}>
                    {g.rows.map((row) => (
                      <button key={row.listId} type="button" {...f} className={ring} onClick={() => addRow(row.listId, row.name)}
                        style={{ display: 'flex', alignItems: 'center', gap: '.75rem', padding: '.875rem 1.125rem', borderRadius: '1rem', background: PT.card, border: `1px solid ${PT.cardBorder}`, color: 'inherit', textAlign: 'left', cursor: 'pointer' }}>
                        <span style={{ flex: 1, minWidth: 0 }}>
                          <span style={{ display: 'block', fontSize: '.9375rem', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{row.name}</span>
                          {row.itemCount != null ? <span style={{ display: 'block', marginTop: '.125rem', fontSize: '.8125rem', color: PT.muted }}>{fill(pick(S.profTitles, lang), { n: fmt(row.itemCount, lang) })}</span> : null}
                        </span>
                        <span style={{ fontSize: '1.25rem', color: PT.faint }}>›</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
            {statuses.length > 0 ? (
              <div>
                <div style={{ marginBottom: '.5rem', fontSize: '.75rem', color: PT.muted }}>{pick(S.profByStatus, lang)}</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '.5rem' }}>
                  {statuses.map((s) => (
                    <button key={s.listId} type="button" {...f} style={chipOff} onClick={() => addRow(s.listId, pick(s.name, lang))}>
                      {pick(s.name, lang)} <span style={{ ...tabular, color: PT.muted, fontWeight: 500 }}>{fmt(s.count ?? 0, lang)}</span>
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        </Section>
      ) : null}

      {footer}

      {pending ? (
        <AddRowDialog name={pending.name} lang={lang} tv={tv} phone={phone}
          onCancel={() => setPending(null)} onConfirm={() => confirmAdd(pending.listId, pending.name)} />
      ) : null}

      {toast ? (
        <div role="status" style={{ position: 'fixed', left: '50%', bottom: '2rem', transform: 'translateX(-50%)', zIndex: 200, padding: '.625rem 1.125rem', borderRadius: 999, background: PT.bg, border: `1px solid ${PT.cardBorder}`, boxShadow: '0 12px 32px rgba(0,0,0,.45)', color: PT.text, fontSize: '.875rem', fontWeight: 600, whiteSpace: 'nowrap' }}>
          {toast}
        </div>
      ) : null}
    </div>
  )
}

/**
 * Frågan före en hemrad: titel, förklaring, Avbryt (startfokus) och Lägg
 * till. Telefon: ark nerifrån. Escape/Bakåt avbryter. Profilens former.
 */
function AddRowDialog({ name, lang, tv, phone, onCancel, onConfirm }: {
  name: string; lang: string; tv: boolean; phone: boolean; onCancel: () => void; onConfirm: () => void
}) {
  const cancelRef = useRef<HTMLButtonElement | null>(null)
  const cancelCb = useRef(onCancel)
  cancelCb.current = onCancel
  useEffect(() => { cancelRef.current?.focus() }, [])
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' && !(tv && e.key === 'Backspace')) return
      e.preventDefault()
      e.stopPropagation()
      cancelCb.current()
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [tv])
  const f = focusable(tv)
  const box: CSSProperties = phone
    ? { width: '100%', background: PT.bg, borderTopLeftRadius: '1.375rem', borderTopRightRadius: '1.375rem', borderTop: `1px solid ${PT.cardBorder}`, boxShadow: '0 -12px 40px rgba(0,0,0,.45)', padding: '1.5rem 1rem max(1.5rem, env(safe-area-inset-bottom))' }
    : { width: 'min(28rem, calc(100% - 2rem))', background: PT.card, border: `1px solid ${PT.cardBorder}`, borderRadius: '1.375rem', boxShadow: '0 20px 60px rgba(0,0,0,.5)', padding: '1.75rem' }
  return (
    <div data-panel-root="" onClick={onCancel}
      style={{ position: 'fixed', inset: 0, zIndex: 1100, background: 'rgba(22,26,35,.72)', display: 'flex', alignItems: phone ? 'flex-end' : 'center', justifyContent: 'center' }}>
      <div role="alertdialog" aria-modal="true" onClick={(e) => e.stopPropagation()} style={{ ...box, color: PT.text }}>
        <div style={{ fontSize: '1.375rem', fontWeight: 600, lineHeight: 1.25, overflowWrap: 'anywhere' }}>{fill(pick(S.profAddRowTitle, lang), { name })}</div>
        <p style={{ margin: '.5rem 0 0', fontSize: '.9375rem', lineHeight: 1.6, color: PT.muted }}>{pick(S.profAddRowBody, lang)}</p>
        <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'flex-end', gap: '.5rem', marginTop: '1.5rem' }}>
          <button ref={cancelRef} type="button" {...f} {...(tv ? { 'data-init': '' } : {})} style={chipOff} onClick={onCancel}>{pick(S.cancel, lang)}</button>
          <button type="button" {...f} style={chipOn} onClick={onConfirm}>{pick(S.profAddRowConfirm, lang)}</button>
        </div>
      </div>
    </div>
  )
}
