import { useEffect, useMemo, useState } from 'react'
import type { TvNav } from './tv-shell'
import { TV, dp, station } from './tv-ui'
import { useTvText } from './tv-strings'
import { Check, PickerPanel } from './tv-list-picker'
import type { useTextPrompt } from './tv-text-entry'
import { listGroups } from '../index-client'
import { rawGroupOrderFor, sortGroups, withRawOrder } from '../group-order'
import { useTvSettings } from './tv-settings-store'
import { useNarrowSurface } from '../hooks/useNarrowSurface'
import { curatedGroupCounts, hiddenByCuration, mergeNameConflict, normalizeCuration } from '../list-curation'
import { countriesInGroups, countryLabel, countryOfGroup, preferredCountry, toggleCountry } from '../group-country'
import { TvVodCategoryPicker, useSourceHasVod } from '../vod-categories-picker'
import { useVodChoiceMade } from '../vod-category-filter'
import { markListCurationSeen, updateLiveTvListCuration, type ListCuration, type LiveTvList } from '../live-tv-data'

const rowStyle = {
  height: dp(64),
  minHeight: dp(64),
  borderRadius: dp(12),
  display: 'flex',
  alignItems: 'center',
  gap: dp(14),
  padding: `0 ${dp(12)}px`,
  fontSize: dp(19),
  cursor: 'pointer',
} as const

/**
 * Kategoripanelen på TV (spec 2026-09-24), på samma PickerPanel-mönster som
 * kanal- och Xtream-väljarna. OK på en grupprad växlar visas/dold. "Slå ihop…"
 * växlar till markeringsläge, där OK markerar i stället och raden "Slå ihop
 * markerade (N)" frågar efter namnet via TV-tangentbordet. OK på en
 * ihopslagen rad delar upp den. Allt är lokalt till Spara.
 */
export function TvCurationPicker({ nav, list, mode, keyboard, onClose }: {
  nav: TvNav
  list: LiveTvList
  mode: 'settings' | 'after-import'
  keyboard: ReturnType<typeof useTextPrompt>
  onClose: () => void
}) {
  const { tt, lang, locale } = useTvText()
  const [groups, setGroups] = useState<{ name: string; count: number }[] | null>(null)
  const [draft, setDraft] = useState<ListCuration>(() => ({
    hidden: [...(list.curation?.hidden ?? [])],
    merges: (list.curation?.merges ?? []).map((m) => ({ name: m.name, groups: [...m.groups] })),
    ...(list.curation?.countries ? { countries: [...list.curation.countries] } : {}),
  }))
  const [mergeMode, setMergeMode] = useState(false)
  const [marked, setMarked] = useState<Set<string>>(new Set())
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let live = true
    listGroups(list.source ?? null)
      .then((fetched) => { if (live) setGroups(fetched.length > 0 ? fetched : (list.groups ?? [])) })
      .catch(() => { if (live) setGroups(list.groups ?? []) })
    return () => { live = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [list.id, list.source])

  // Gruppordningen följer inställningen; spellistans ordning läses ur källans
  // laddade kanaler (kvittot är i bokstavsordning, se group-order.ts).
  const groupOrder = useTvSettings().groupOrder
  const known = useMemo(() => new Set((groups ?? []).map((g) => g.name)), [groups])
  const claimed = useMemo(() => new Set(draft.merges.flatMap((m) => m.groups)), [draft.merges])
  const merges = draft.merges
    .map((m) => ({
      ...m,
      groups: m.groups.filter((g) => known.has(g)),
      count: (groups ?? []).filter((g) => m.groups.includes(g.name)).reduce((sum, g) => sum + g.count, 0),
    }))
    .filter((m) => m.groups.length > 0)
  // Landsfiltret: grupperna från bortvalda länder styrs av landsraderna och
  // står inte med bland grupperna (en växel där skulle inte synas).
  const countries = useMemo(() => countriesInGroups(groups ?? []), [groups])
  const allCodes = countries.map((c) => c.code)
  const onlyCode = preferredCountry(lang, countries)
  const countryOn = (code: string) => !draft.countries?.length || draft.countries.includes(code)
  const setCountries = (next: string[] | undefined) =>
    setDraft((d) => {
      const { countries: _old, ...rest } = d
      return next ? { ...rest, countries: next } : rest
    })
  const byCountry = (name: string) => {
    const code = countryOfGroup(name)
    return code !== null && !countryOn(code)
  }
  const plain = sortGroups(withRawOrder((groups ?? []).filter((g) => !claimed.has(g.name) && !byCountry(g.name)), rawGroupOrderFor(list.source)), groupOrder)
  const summary = groups
    ? tt('curationSummary', {
        groups: curatedGroupCounts(groups, draft).length,
        hidden: (groups ?? []).filter((g) => !claimed.has(g.name) && hiddenByCuration(draft)(g.name)).length,
        merged: draft.merges.length,
      })
    : ''

  const toggleHidden = (name: string) => setDraft((d) => ({ ...d, hidden: d.hidden.includes(name) ? d.hidden.filter((g) => g !== name) : [...d.hidden, name] }))
  const toggleMark = (name: string) => setMarked((m) => {
    const next = new Set(m)
    if (next.has(name)) next.delete(name)
    else next.add(name)
    return next
  })
  const finishMerge = () => {
    if (marked.size < 2) return
    keyboard.ask(tt('mergeNameLabel'), '', (value) => {
      const conflict = mergeNameConflict(value, groups ?? [], draft, [...marked])
      if (conflict) {
        setError(conflict === 'empty' ? tt('mergeNameEmpty') : conflict === 'duplicate' ? tt('mergeNameTaken') : tt('mergeNameIsGroup'))
        return
      }
      const members = [...marked]
      setDraft((d) => ({ ...d, merges: [...d.merges, { name: value.trim(), groups: members }] }))
      setMarked(new Set())
      setMergeMode(false)
      setError(null)
    })
  }
  // Film- och seriekategorierna bor i en egen väljare (vod-categories-picker.tsx)
  // men nås härifrån — det är här man letar efter "kategorierna".
  const hasVod = useSourceHasVod(list.source)
  const vodChoiceMade = useVodChoiceMade(list.source ?? null)
  const [vodOpen, setVodOpen] = useState(false)
  const save = () => { updateLiveTvListCuration(list.id, normalizeCuration(draft)); onClose() }
  const skip = () => { markListCurationSeen(list.id); onClose() }
  const dismiss = mode === 'after-import' ? skip : onClose
  const phone = useNarrowSurface()

  /*
    TELEFONEN: TÄTT SIDHUVUD (Jerry 2026-12-20: "den är rätt rörig … alla
    knapparna tar upp mycket plats direkt"). Sju åtgärder stod som en rad var
    och fyllde hela första skärmen innan en enda kategori syntes. Nu:
      • Spara uppe till höger på bakåtpilens rad (bakåtpilen = ut utan att spara,
        så Avbryt behövs inte som egen knapp),
      • listans namn och räkningen som EN dämpad rad,
      • övriga åtgärder som piller i en rad som bryts vid behov,
    och listan börjar direkt med kategorierna. TV och skrivbord behåller
    raderna: där är varje rad en fjärrstation.
  */
  const showAll = () => setDraft((d) => ({ ...d, hidden: [] }))
  const hideAll = () => setDraft((d) => ({ ...d, hidden: plain.map((g) => g.name) }))
  // Invertera: dolda blir synliga och tvärtom (bara grupper utanför ihopslagningar).
  const invert = () => setDraft((d) => ({ ...d, hidden: plain.map((g) => g.name).filter((name) => !d.hidden.includes(name)) }))
  const toggleMerge = () => { setMergeMode((m) => !m); setMarked(new Set()); setError(null) }
  const vodLabel = vodChoiceMade ? tt('vodCategoriesTitle') : tt('vodChoicePendingTitle')
  const showVod = hasVod && Boolean(list.source)
  const pill = (active = false) => ({
    minHeight: 40, padding: '0 14px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', flexShrink: 0, whiteSpace: 'nowrap',
    fontSize: 14, fontWeight: active ? 600 : 400, cursor: 'pointer', boxSizing: 'border-box',
    background: active ? TV.accMix(18) : TV.s08, color: active ? TV.acc : TV.text,
  } as const)
  const phoneHeader = phone ? (
    <div data-testid="curation-save" {...station(save, undefined, { 'data-init': '' })} style={{ minHeight: 44, padding: '0 22px', borderRadius: 999, display: 'inline-flex', alignItems: 'center', fontSize: 15, fontWeight: 600, cursor: 'pointer', background: TV.acc, color: '#111' }}>{tt('save')}</div>
  ) : undefined
  const phoneChips = (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
      <div data-testid="curation-summary" style={{ fontSize: 13, color: TV.dim, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
        {list.name}{' · '}{mode === 'after-import' ? tt('curationIntro') : summary}
      </div>
      <div data-testid="curation-actions" data-row="" style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
        {mode === 'after-import' ? <div data-testid="curation-skip" {...station(dismiss)} style={pill()}>{tt('skip')}</div> : null}
        <div data-testid="curation-show-all" {...station(showAll)} style={pill()}>{tt('showAll')}</div>
        <div data-testid="curation-hide-all" {...station(hideAll)} style={pill()}>{tt('hideAll')}</div>
        <div data-testid="curation-invert" {...station(invert)} style={pill()}>{tt('invertVisibility')}</div>
        <div data-testid="curation-merge-mode" {...station(toggleMerge)} style={pill(mergeMode)}>{tt('mergeInto')}</div>
        {showVod ? <div data-testid="curation-vod-categories" {...station(() => setVodOpen(true))} style={pill(!vodChoiceMade)}>{vodLabel} ›</div> : null}
      </div>
    </div>
  )

  return (
    <>
    <PickerPanel
      nav={nav}
      title={`${tt('categories')} · ${list.name}`}
      testId="curation-picker"
      backButton={tt('back')}
      onClose={dismiss}
      headerRight={phoneHeader}
      chips={phone ? phoneChips : <div style={{ fontSize: dp(16), color: TV.dim }}>{mode === 'after-import' ? tt('curationIntro') : summary}</div>}
      rows={(
        <>
          {phone ? null : (
            <>
              <div data-testid="curation-save" {...station(save, undefined, { 'data-init': '' })} style={{ ...rowStyle, color: TV.acc }}>{tt('save')}</div>
              <div data-testid="curation-skip" {...station(dismiss)} style={rowStyle}>{mode === 'after-import' ? tt('skip') : tt('cancel')}</div>
              <div {...station(showAll)} style={rowStyle}>{tt('showAll')}</div>
              <div {...station(hideAll)} style={rowStyle}>{tt('hideAll')}</div>
              <div data-testid="curation-invert" {...station(invert)} style={rowStyle}>{tt('invertVisibility')}</div>
              <div data-testid="curation-merge-mode" {...station(toggleMerge)} style={{ ...rowStyle, color: mergeMode ? TV.acc : undefined }}>{tt('mergeInto')}</div>
            </>
          )}
          {mergeMode ? (
            <div data-testid="curation-merge-done" {...station(finishMerge)} style={{ ...rowStyle, color: marked.size >= 2 ? TV.acc : TV.dim }}>
              {tt('mergeSelected', { n: marked.size })}
            </div>
          ) : null}
          {showVod && !phone ? (
            <div data-testid="curation-vod-categories" {...station(() => setVodOpen(true))} style={{ ...rowStyle, ...(vodChoiceMade ? null : { color: TV.acc, fontWeight: 600 }) }}>{vodLabel} ›</div>
          ) : null}
          {countries.length >= 2 && !mergeMode ? (
            <>
              <div style={{ padding: `${dp(10)}px ${dp(12)}px ${dp(2)}px`, fontSize: dp(15), color: TV.dim, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{tt('curationCountries')}</div>
              {onlyCode ? (
                <div data-testid="curation-country-only" {...station(() => setCountries([onlyCode]))} style={{ ...rowStyle, color: TV.acc }}>
                  {tt('curationOnlyCountry', { country: countryLabel(onlyCode, locale) })}
                </div>
              ) : null}
              {countries.map((c) => (
                <div key={`c:${c.code}`} data-testid={`curation-country-${c.code}`} {...station(() => setCountries(toggleCountry(draft.countries, c.code, allCodes)))} style={rowStyle}>
                  <Check on={countryOn(c.code)} label={countryLabel(c.code, locale)} />
                  <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: countryOn(c.code) ? undefined : TV.dim }}>{countryLabel(c.code, locale)}</span>
                  <span style={{ color: TV.dim }}>{c.count}</span>
                </div>
              ))}
              <div style={{ padding: `${dp(10)}px ${dp(12)}px ${dp(2)}px`, fontSize: dp(15), color: TV.dim, textTransform: 'uppercase', letterSpacing: '0.08em' }}>{tt('categories')}</div>
            </>
          ) : null}
          {error ? <div role="alert" style={{ padding: dp(12), fontSize: dp(16), color: '#fca5a5' }}>{error}</div> : null}
          {groups === null ? <div style={{ padding: dp(12), fontSize: dp(17), color: TV.dim }}>{tt('loadingChannels')}</div> : null}
          {groups && groups.length === 0 ? <div style={{ padding: dp(12), fontSize: dp(17), color: TV.dim }}>{tt('noCategoriesInList')}</div> : null}
          {merges.map((m) => (
            <div
              key={`m:${m.name}`}
              data-testid={`curation-merge-${m.name}`}
              {...station(() => setDraft((d) => ({ ...d, merges: d.merges.filter((x) => x.name !== m.name) })))}
              style={rowStyle}
            >
              <Check on label={m.name} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {m.name}
                <span style={{ color: TV.dim, fontSize: dp(15) }}> · {tt('mergeContains', { groups: m.groups.join(', ') })} · {tt('splitMerge')}</span>
              </span>
              <span style={{ color: TV.dim }}>{m.count}</span>
            </div>
          ))}
          {plain.map((g) => (
            <div
              key={`g:${g.name}`}
              data-testid={`curation-row-${g.name}`}
              {...station(() => (mergeMode ? toggleMark(g.name) : toggleHidden(g.name)))}
              style={rowStyle}
            >
              <Check on={mergeMode ? marked.has(g.name) : !draft.hidden.includes(g.name)} label={g.name} />
              <span style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', color: draft.hidden.includes(g.name) && !mergeMode ? TV.dim : undefined }}>
                {g.name}
              </span>
              <span style={{ color: TV.dim }}>{g.count}</span>
            </div>
          ))}
        </>
      )}
    />
    {vodOpen && list.source ? <TvVodCategoryPicker nav={nav} source={list.source} onClose={() => setVodOpen(false)} /> : null}
    </>
  )
}
