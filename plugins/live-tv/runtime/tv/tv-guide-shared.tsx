'use client'

import { useCallback, useEffect, useMemo, useState, type CSSProperties, type JSX } from 'react'
import type { M3uChannel } from '../live-tv-data'
import type { LiveTvModel } from '../live-tv-model'
import { qualityFromName } from '../live-tv-model'
import { ChannelArt, Icons, TV, dp } from './tv-ui'
import type { TvStringKey } from './tv-strings'
import { gp } from './guide-view-shared'
import { buildGroupChips, type GroupChipItem } from './group-chips'
import { getTvSettings, setTvSettings, useTvSettings } from './tv-settings-store'

export function useDebouncedChannel(channel: M3uChannel | null, ms = 300): M3uChannel | null {
  const [value, setValue] = useState(channel)
  useEffect(() => {
    const timer = window.setTimeout(() => setValue(channel), ms)
    return () => window.clearTimeout(timer)
  }, [channel, ms])
  return value
}

export const FAVS_GROUP = '__favs'
/** Virtuella gruppen Catch-up: kanaler med arkiv (live-tv-model `catchUpChannels`). */
export { CATCHUP_GROUP_KEY as CATCHUP_GROUP } from './group-chips'
import { CATCHUP_GROUP_KEY } from './group-chips'
export { MORE_GROUPS } from './group-chips'

/**
 * Chipraden: Alla, Favoriter, högst `MAX_GROUP_CHIPS` grupper och — när de
 * inte ryms — "Alla grupper (N)" sist (`MORE_GROUPS`, öppnar grupplistan, se
 * `tv-group-picker.tsx`). `selected` är vyns aktiva grupp: står den bortom
 * taket ritas den som extra vald chip efter Alla/Favoriter (`group-chips.ts`).
 */
export function useGuideGroups(model: LiveTvModel, tt: (key: TvStringKey, vars?: Record<string, string | number>) => string, selected: string | null = null): GroupChipItem[] {
  return useMemo(() => buildGroupChips({
    groups: model.groups,
    selected,
    hasFavourites: model.favouriteChannels.length > 0,
    hasCatchUp: (model.catchUpChannels?.length ?? 0) > 0,
    labels: { all: tt('allGroups'), favourites: tt('favourites'), catchUp: tt('catchUpGroup'), more: (count) => tt('moreGroups', { count }) },
  }), [model.favouriteChannels.length, model.catchUpChannels?.length, model.groups, selected, tt])
}

/**
 * Den lagrade guidekategorin (`guideCategory`) prövad mot modellen: en grupp
 * som inte längre finns — eller Favoriter utan favoriter — blir Alla (`null`)
 * i stället för en tom vy. Samma regel som TV-guidens (`guide-shell.tsx`).
 */
export function resolveGuideCategory(model: Pick<LiveTvModel, 'groups' | 'favouriteChannels'> & { catchUpChannels?: M3uChannel[] }, stored: string | null): string | null {
  if (stored === null) return null
  if (stored === FAVS_GROUP) return model.favouriteChannels.length > 0 ? stored : null
  if (stored === CATCHUP_GROUP_KEY) return (model.catchUpChannels?.length ?? 0) > 0 ? stored : null
  return model.groups.includes(stored) ? stored : null
}

/**
 * Telefonguidens kategori, LAGRAD som TV-guidens. Den låg tidigare i vyns egen
 * state och nollades till Alla varje gång vyn monterades om — lägesbyte
 * Nu/Tablå, och när spelaren stängdes efter att telefonen vridits till
 * liggande (ytan slutar då räknas som telefon och guiden byter komponent).
 * Discord-rapport 2026-12-04. Lagringen gör också kategorin känd för skalet,
 * så att spelarens kanallista kan hålla sig inom den (`buildTvPlayerProps`).
 *
 * `groupParam` (hubbens kategorikort, djuplänkar) skriver kategorin EN gång
 * vid inträde — `'all'` = Alla — innan första ritningen, så att vyn inte
 * blinkar förbi den gamla kategorin.
 */
export function useGuideCategory(model: Pick<LiveTvModel, 'groups' | 'favouriteChannels'> & { catchUpChannels?: M3uChannel[] }, groupParam?: string): [string | null, (key: string | null) => void] {
  useState(() => {
    if (!groupParam) return
    const next = groupParam === 'all' ? null : groupParam
    if (next !== getTvSettings().guideCategory) setTvSettings({ guideCategory: next })
  })
  const stored = useTvSettings().guideCategory
  const category = useMemo(() => resolveGuideCategory(model, stored), [model.groups, model.favouriteChannels.length, model.catchUpChannels?.length, stored]) // eslint-disable-line react-hooks/exhaustive-deps
  const setCategory = useCallback((key: string | null) => { setTvSettings({ guideCategory: key }) }, [])
  return [category, setCategory]
}

/** Tar bara de två fälten så att vyer kan memoisera på dem (modellobjektet byter identitet varje minut). */
export function filterByGroup(model: Pick<LiveTvModel, 'channels' | 'favouriteChannels'> & { catchUpChannels?: M3uChannel[] }, group: string | null): M3uChannel[] {
  if (group === FAVS_GROUP) return model.favouriteChannels
  if (group === CATCHUP_GROUP_KEY) return model.catchUpChannels ?? []
  if (group) return model.channels.filter((c) => c.group === group)
  return model.channels
}

/** Den gamla kanalstationens bredd (LAN/fjärr-guiden). Ingen importerar talet — kontexten går via `channelColumnStyle`. */
const CHANNEL_CELL_WIDTH_DP = 520

/**
 * Kanalkolumnens LAYOUTKONTEXT — inte bara ett tal. Guidens rubrikkolumn
 * (`tv-guide.tsx`, kolumnrubrikerna) och radens wrapper
 * (`data-testid="guide-row"`) måste bära EXAKT den här stilen, båda, annars
 * glider rubrik och innehåll isär trots att `ChannelCell` fyller ut sin
 * förälder till 100 %.
 *
 * Fixrunda 1 (granskning av M-P3): ett gemensamt tal (`CHANNEL_CELL_WIDTH_DP`
 * + ett `width: '100%'` på `ChannelCell`) räckte INTE. `guide-row` saknade
 * egen bredd/flex-basis, så en procentbredd på dess enda barn föll tillbaka
 * på auto — cellen krympte till sitt innehåll i stället för att fylla raden.
 * Samtidigt åt rubrikens `width: '100%'` + `flexShrink: 0` hela radens
 * bredd och trängde ut NU/SEN/SENARE (som saknar `minWidth: 0`). Två
 * anropsställen med samma tal gav alltså olika renderad bredd — glidningen
 * kom via DOM-strukturen, inte via ett hårdkodat tal, och syntes aldrig i
 * jsdom.
 *
 * Lösningen: samma flex-egenskaper på BÅDA ställena: fast bredd, ingen
 * krympning. (Fas 2:s telefongren med krympbar kolumn och breddgolv är
 * borta — telefonen får en egen guide i fas 3 och använder inte den här
 * kolumnen.)
 */
export function channelColumnStyle(): CSSProperties {
  return { width: dp(CHANNEL_CELL_WIDTH_DP), flexShrink: 0 }
}

export function ChannelCell({ channel, number, pinned, locked, quality, focused, width = dp(CHANNEL_CELL_WIDTH_DP) }: {
  channel: M3uChannel; number: number | null; pinned: boolean; locked: boolean; quality: string | null; focused: boolean; width?: number | string
}) {
  return (
    <div data-testid="guide-channel-cell" style={{ width, height: dp(72), borderRadius: dp(12), display: 'flex', alignItems: 'center', gap: dp(14), padding: `0 ${dp(12)}px`, background: focused ? TV.s10 : 'transparent', flexShrink: 0 }}>
      <span style={{ width: dp(44), fontSize: dp(18), color: 'rgba(243,244,248,0.5)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{number ?? ''}</span>
      <ChannelArt channel={channel} style={{ width: dp(88), height: dp(56), flexShrink: 0 }} radius={dp(8)} />
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: dp(21), fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{channel.name}</div>
        <div style={{ fontSize: dp(15), color: 'rgba(243,244,248,0.5)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{[channel.group, quality].filter(Boolean).join(' · ')}</div>
      </div>
      {pinned ? <span style={{ color: TV.acc }}><Icons.Heart size={dp(18)} filled /></span> : null}
      {locked ? <span style={{ color: 'rgba(243,244,248,0.5)' }}><Icons.Lock size={dp(18)} /></span> : null}
    </div>
  )
}

/** De tre lägenas kanalcell (handoffen "Kanalidentitet"): Grid/Timeline 240 px, Now/Next 340 px. */
export type GuideCellVariant = 'grid' | 'nownext' | 'timeline'

export const GUIDE_CELL_WIDTH: Record<GuideCellVariant, number> = { grid: gp(240), nownext: gp(340), timeline: gp(240) }

/** Logotypens mått per läge (handoffen "Kanalidentitet") — Timeline har ingen. */
const GUIDE_ART_SIZE: Record<'grid' | 'nownext', { width: number; height: number }> = {
  grid: { width: gp(44), height: gp(28) },
  nownext: { width: gp(48), height: gp(30) },
}

/**
 * Kanalcellens LAYOUTKONTEXT (handoffen "Kanalidentitet", regel 6): `flex: 0
 * 0 <bredd>` + `min-width: 0` + `box-sizing: border-box`. Utan `min-width: 0`
 * blir kanalnamnets nowrap-satta min-content-bredd ett golv och cellen växer
 * förbi sin flex-bas — och eftersom EXAKT samma stil måste sitta på både
 * kolumnhuvudet och varje rad (annars glider tidsaxeln 1 px ur fas mot
 * spåren, samma bugg som `channelColumnStyle` dokumenterar ovan för TV), står
 * den HÄR en gång i stället för inline på varje anropsställe.
 */
export function guideCellStyle(variant: GuideCellVariant): CSSProperties {
  const width = GUIDE_CELL_WIDTH[variant]
  return { flex: `0 0 ${width}px`, width, minWidth: 0, boxSizing: 'border-box' }
}

/**
 * Kanalidentiteten delad av Grid, Now/Next och Timeline (handoffen
 * "Kanalidentitet"): nummer · logotyp (inte i Timeline) · namn + `grupp ·
 * kvalitet` (inte i Timeline) · hjärta · lås. Tre bredder, en cell — så tio
 * Sky-kanaler går att skilja åt i alla tre lägen, inte bara i det som råkar
 * ha plats.
 */
export function GuideChannelCell({ channel, number, pinned, locked, variant, fill = false }: {
  channel: M3uChannel
  number: number | null
  pinned: boolean
  locked: boolean
  variant: GuideCellVariant
  /**
   * Fyller sitt KORT i stället för att bära kolumnbredden själv: vyerna
   * ritar cellen inne i ett rundat kort (se `GUIDE_CARD_*`), och kortet är
   * det som står i kolumnens layoutkontext.
   */
  fill?: boolean
}): JSX.Element {
  const art = variant === 'timeline' ? null : GUIDE_ART_SIZE[variant]
  const box: CSSProperties = fill ? { flex: 1, minWidth: 0, height: '100%', boxSizing: 'border-box' } : guideCellStyle(variant)
  return (
    <div data-testid="guide-cell" style={{ ...box, display: 'flex', alignItems: 'center', gap: gp(10), padding: `0 ${gp(12)}px` }}>
      <span style={{ width: gp(26), flexShrink: 0, fontSize: gp(14), color: 'rgba(243,244,248,0.5)', fontVariantNumeric: 'tabular-nums', textAlign: 'right' }}>{number ?? ''}</span>
      {art ? <ChannelArt channel={channel} style={{ width: art.width, flexShrink: 0 }} height={art.height} radius={gp(6)} /> : null}
      <div style={{ minWidth: 0, flex: 1 }}>
        <div style={{ fontSize: gp(15), fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{channel.name}</div>
        {variant !== 'timeline' ? (
          <div style={{ fontSize: gp(12.5), color: 'rgba(243,244,248,0.6)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {[channel.group, qualityFromName(channel)].filter(Boolean).join(' · ')}
          </div>
        ) : null}
      </div>
      {pinned ? <span data-testid="guide-cell-pinned" style={{ color: TV.acc, flexShrink: 0 }}><Icons.Heart size={gp(13)} filled /></span> : null}
      {locked ? <span data-testid="guide-cell-locked" style={{ color: 'rgba(243,244,248,0.45)', flexShrink: 0 }}><Icons.Lock size={gp(13)} /></span> : null}
    </div>
  )
}

