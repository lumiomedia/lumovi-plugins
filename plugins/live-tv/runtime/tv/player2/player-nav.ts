import { SEEK_STEP_S } from './timeline-model'
import { programmeAt, stepProgramme, windowStart, type Prog } from './guide-grid'

/**
 * Spelarens fjärrnavigering på TV som ren reducerare (handoffen 2026-12-27,
 * tabellen "Fjärrkontrollen" och prototypens `key()` i TV.dc.html).
 *
 * Kromen tar ALLA fjärrtangenter själv och ritar fokus ur det här tillståndet;
 * appens fokusmotor flyttar ingenting i spelaren. Därför kan fokus inte
 * försvinna när en knapp läggs in eller tas bort (Go live), och pilarna gör
 * aldrig två saker samtidigt. Fokus i knappraden är knappens ID, inte dess
 * plats i raden.
 */
export type NavMode = 'off' | 'zap' | 'controls' | 'timeline' | 'panel' | 'guide' | 'av' | 'more'
export type PanelTab = 'channels' | 'matches' | 'sources'
export type ControlId = 'pause' | 'live' | 'channels' | 'matches' | 'guide' | 'av' | 'source' | 'record' | 'picture' | 'sleep' | 'mute' | 'remind' | 'more'

export interface NavState {
  mode: NavMode
  /** Knappen i fokus i knappraden. */
  focus: ControlId
  tab: PanelTab
  /** Raden i panel/guide/meny. −1 = flikraden respektive guidens kategorier. */
  row: number
  /** 1 = multiviewknappen på en matchrad. */
  col: 0 | 1
  /** Guiden: tiden fokus står på. Upp/ner byter kanal och behåller den. */
  focusTime: number
  /** Guiden: vald kategori (index). */
  category: number
  /** Guiden med kategorierna som dropdown: raden i den öppna menyn, −1 = stängd. */
  catMenu: number
  /** Kanalpanelen: vald kategori (index, 0 = alla). */
  panelCat: number
  /** Kanalpanelens kategorimeny: raden i fokus, −1 = stängd. */
  panelMenu: number
  /** Guiden: kanalraden man lämnade med vänster vid rutnätets kant; ner från kategorierna går tillbaka dit. −1 = ingen. */
  backRow: number
}

export type NavKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back' | 'chUp' | 'chDown'

/** Det reduceraren behöver veta om det som ritas just nu. */
export interface NavCtx {
  controls: readonly ControlId[]
  tabs: readonly PanelTab[]
  /** Rader i den öppna listan (panelens flik, guidens kanaler eller menyn). */
  rowCount: number
  /** Raden för kanalen som spelas i fliken Channels. */
  playingRow: number
  /** Antal matchrader som har en multiviewknapp (raderna 0 … multiRows − 1). */
  multiRows: number
  /** Tittaren ligger efter live. */
  behind: boolean
  /** Det finns en cache att spola i. */
  seekable: boolean
  /** Guidens kategorier. */
  guideCategories: number
  /** Kanalpanelens kategorier; 0 eller 1 = inget filter att välja. */
  panelCats?: number
  /** Kategorierna är en dropdown (inställningen), inte en chiprad. */
  guideDropdown?: boolean
  /** Raden för kanalen som spelas i guidens kategori All. */
  guidePlayingRow: number
  /** Programmen på guidens rad i fokus. */
  guideProgs: readonly Prog[]
  nowMs: number
  /** Ljudpanelens synkrad, null när den saknas. */
  avSyncRow: number | null
}

export type NavEffect =
  | { t: 'zap'; dir: 1 | -1 }
  | { t: 'zapCommit' }
  | { t: 'zapCancel' }
  | { t: 'seek'; delta: number }
  | { t: 'noSeek' }
  | { t: 'act'; id: ControlId }
  | { t: 'pickRow'; tab: PanelTab; row: number }
  | { t: 'markRow'; row: number }
  | { t: 'guideOk'; row: number }
  | { t: 'avPick'; row: number }
  | { t: 'avSync'; delta: number }
  | { t: 'avSyncReset' }
  | { t: 'morePick'; row: number }
  | { t: 'playHere' }
  | { t: 'close' }

export const NAV_INITIAL: NavState = { mode: 'off', focus: 'pause', tab: 'channels', row: 0, col: 0, focusTime: 0, category: 0, catMenu: -1, backRow: -1, panelCat: 0, panelMenu: -1 }

/** Guiden öppnar på kanalen som spelas, på programmet som sänds nu. */
export function openGuide(s: NavState, ctx: Pick<NavCtx, 'guidePlayingRow' | 'nowMs'>): NavState {
  return { ...s, mode: 'guide', row: Math.max(0, ctx.guidePlayingRow), focusTime: ctx.nowMs, category: 0, catMenu: -1, backRow: -1 }
}

/** Ljudsynkens steg (ms) per tryck — samma som `AUDIO_DELAY_STEP_MS`. */
const AV_SYNC_STEP_MS = 50

type Step = { state: NavState; effects: NavEffect[] }
const stay = (state: NavState, ...effects: NavEffect[]): Step => ({ state, effects })
const clamp = (n: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, n))

function openPanel(s: NavState, tab: PanelTab, row: number): NavState {
  return { ...s, mode: 'panel', tab, row: Math.max(0, row), col: 0, panelMenu: -1 }
}

function seekStep(s: NavState, key: 'left' | 'right', ctx: NavCtx, into: NavMode): Step {
  if (!ctx.seekable) return stay(s, { t: 'noSeek' })
  return stay({ ...s, mode: into }, { t: 'seek', delta: key === 'left' ? -SEEK_STEP_S : SEEK_STEP_S })
}

export function navReduce(s: NavState, key: NavKey, ctx: NavCtx): Step {
  // CH upp/ned zappar från alla lägen och stänger det som är öppet. CH+ går
  // till NÄSTA kanal (högre nummer), som i dagens spelare; pil upp går uppåt i
  // listan (föregående), som kortet ritar den.
  if (key === 'chUp' || key === 'chDown') return stay({ ...s, mode: 'zap' }, { t: 'zap', dir: key === 'chUp' ? 1 : -1 })

  switch (s.mode) {
    case 'off':
    case 'zap': {
      if (key === 'up' || key === 'down') return stay({ ...s, mode: 'zap' }, { t: 'zap', dir: key === 'up' ? -1 : 1 })
      if (key === 'left' || key === 'right') return seekStep(s, key, ctx, s.mode === 'zap' ? 'zap' : 'timeline')
      if (key === 'ok') return s.mode === 'zap' ? stay({ ...s, mode: 'off' }, { t: 'zapCommit' }) : stay({ ...s, mode: 'controls', focus: 'pause' })
      return s.mode === 'zap' ? stay({ ...s, mode: 'off' }, { t: 'zapCancel' }) : stay(s, { t: 'close' })
    }
    case 'controls': {
      const i = Math.max(0, ctx.controls.indexOf(s.focus))
      if (key === 'left') return stay({ ...s, focus: ctx.controls[Math.max(0, i - 1)] ?? 'pause' })
      if (key === 'right') return stay({ ...s, focus: ctx.controls[Math.min(ctx.controls.length - 1, i + 1)] ?? 'pause' })
      // Utan cache finns ingen prick att ställa fokus på: stanna i raden och säg varför.
      if (key === 'up') return ctx.seekable ? stay({ ...s, mode: 'timeline' }) : stay(s, { t: 'noSeek' })
      if (key === 'down') return stay(openPanel(s, 'channels', ctx.playingRow))
      if (key === 'back') return stay({ ...s, mode: 'off' })
      switch (s.focus) {
        case 'channels': return stay(openPanel(s, 'channels', ctx.playingRow))
        case 'matches': return stay(openPanel(s, 'matches', 0))
        case 'source': return stay(openPanel(s, 'sources', 0))
        case 'guide': return stay(openGuide(s, ctx))
        case 'av': return stay({ ...s, mode: 'av', row: 0 })
        case 'more': return stay({ ...s, mode: 'more', row: 0 })
        default: return stay(s, { t: 'act', id: s.focus })
      }
    }
    case 'timeline': {
      if (key === 'left' || key === 'right') return seekStep(s, key, ctx, 'timeline')
      if (key === 'down') return stay({ ...s, mode: 'controls', focus: ctx.behind && ctx.controls.includes('live') ? 'live' : 'pause' })
      if (key === 'ok') return stay({ ...s, mode: 'off' }, { t: 'playHere' })
      if (key === 'back') return stay({ ...s, mode: 'off' })
      return stay(s)
    }
    case 'panel': {
      const last = ctx.rowCount - 1
      const cats = ctx.panelCats ?? 0
      if (s.panelMenu >= 0) {
        // Kategorimenyn i kanallistan: upp/ner väljer, OK filtrerar listan, Back eller höger stänger.
        if (key === 'back' || key === 'right') return stay({ ...s, panelMenu: -1 })
        if (key === 'up') return stay({ ...s, panelMenu: Math.max(0, s.panelMenu - 1) })
        if (key === 'down') return stay({ ...s, panelMenu: Math.min(Math.max(0, cats - 1), s.panelMenu + 1) })
        if (key === 'ok') return stay({ ...s, panelCat: clamp(s.panelMenu, 0, Math.max(0, cats - 1)), panelMenu: -1, row: 0, col: 0 })
        return stay(s)
      }
      // Vänster i kanalfliken (den första, så det finns ingen flik dit) öppnar kategorierna:
      // 500 kanaler är för många att rulla igenom (Jerry på Mi Boxen 2026-12-28).
      if (key === 'left' && s.tab === 'channels' && s.col === 0 && cats > 1 && ctx.tabs.indexOf('channels') === 0) return stay({ ...s, panelMenu: clamp(s.panelCat, 0, cats - 1) })
      if (key === 'back') return stay({ ...s, mode: 'controls' })
      if (key === 'up') return stay({ ...s, row: Math.max(-1, s.row - 1), col: 0 })
      if (key === 'down') return stay({ ...s, row: Math.min(last, s.row + 1), col: 0 })
      if (key === 'ok') {
        if (s.row < 0) return stay({ ...s, row: Math.min(0, last) })
        if (s.col === 1) return stay(s, { t: 'markRow', row: s.row })
        return stay({ ...s, mode: 'off' }, { t: 'pickRow', tab: s.tab, row: s.row })
      }
      const d = key === 'left' ? -1 : 1
      if (s.row < 0) {
        const ti = Math.max(0, ctx.tabs.indexOf(s.tab))
        return stay({ ...s, tab: ctx.tabs[clamp(ti + d, 0, ctx.tabs.length - 1)] ?? s.tab })
      }
      // På en rad byter vänster/höger flik direkt — annars måste man rulla hela vägen upp till
      // flikraden (Jerry 2026-12-27). En matchrad har multiviewknappen emellan: höger når den
      // först, vänster lämnar den först.
      if (s.tab === 'matches' && s.row < ctx.multiRows) {
        if (d > 0 && s.col === 0) return stay({ ...s, col: 1 })
        if (d < 0 && s.col === 1) return stay({ ...s, col: 0 })
      }
      const ti = Math.max(0, ctx.tabs.indexOf(s.tab))
      const next = ctx.tabs[ti + d]
      if (!next) return stay(s)
      return stay({ ...s, tab: next, row: next === 'channels' ? Math.max(0, ctx.playingRow) : 0, col: 0 })
    }
    case 'guide': {
      const last = ctx.rowCount - 1
      if (s.row < 0 && ctx.guideDropdown) {
        // Kategorierna som dropdown: OK öppnar menyn, upp/ner väljer i den, OK byter kategori, Back stänger den.
        const max = Math.max(0, ctx.guideCategories - 1)
        if (s.catMenu >= 0) {
          if (key === 'back') return stay({ ...s, catMenu: -1 })
          if (key === 'up') return stay({ ...s, catMenu: Math.max(0, s.catMenu - 1) })
          if (key === 'down') return stay({ ...s, catMenu: Math.min(max, s.catMenu + 1) })
          if (key === 'ok') return stay({ ...s, category: clamp(s.catMenu, 0, max), catMenu: -1, backRow: s.catMenu === s.category ? s.backRow : -1 })
          return stay(s)
        }
        if (key === 'back') return stay({ ...s, mode: 'controls' })
        if (key === 'ok') return stay({ ...s, catMenu: clamp(s.category, 0, max) })
        if (key === 'down') return last < 0 ? stay(s) : stay({ ...s, row: s.backRow >= 0 ? Math.min(last, s.backRow) : 0, focusTime: s.backRow >= 0 ? s.focusTime : ctx.nowMs, backRow: -1 })
        return stay(s)
      }
      if (key === 'back') return stay({ ...s, mode: 'controls' })
      if (s.row < 0) {
        // Kategorierna: vänster/höger byter, ner eller OK går till första kanalen.
        if (key === 'left' || key === 'right') return stay({ ...s, category: clamp(s.category + (key === 'left' ? -1 : 1), 0, Math.max(0, ctx.guideCategories - 1)), backRow: -1 })
        if (key === 'down' || key === 'ok') return last < 0 ? stay(s) : stay({ ...s, row: s.backRow >= 0 ? Math.min(last, s.backRow) : 0, focusTime: s.backRow >= 0 ? s.focusTime : ctx.nowMs, backRow: -1 })
        return stay(s)
      }
      // Upp och ner byter kanal och behåller tiden.
      if (key === 'up') return stay({ ...s, row: s.row - 1, backRow: -1 })
      if (key === 'down') return stay({ ...s, row: Math.min(last, s.row + 1) })
      if (key === 'ok') return stay(s, { t: 'guideOk', row: s.row })
      if (key === 'left') {
        // Vid rutnätets vänsterkant går vänster till kategorierna, så att man slipper rulla
        // längst upp i listan (Jerry 2026-12-28). Ner därifrån går tillbaka till samma kanal.
        const i = programmeAt(ctx.guideProgs, s.focusTime)
        const current = ctx.guideProgs[i]
        const prev = ctx.guideProgs[i - 1]
        const from = windowStart(ctx.nowMs, current ? current.start : ctx.nowMs)
        if (!prev || prev.stop <= from) return stay({ ...s, row: -1, backRow: s.row })
      }
      return stay({ ...s, focusTime: stepProgramme(ctx.guideProgs, s.focusTime, key === 'left' ? -1 : 1, ctx.nowMs) })
    }
    case 'more': {
      // Det som saknar egen knapp (kanalinfo, favorit, multiview …): en enkel lista.
      const last = Math.max(0, ctx.rowCount - 1)
      if (key === 'back') return stay({ ...s, mode: 'controls' })
      if (key === 'up') return stay({ ...s, row: Math.max(0, s.row - 1) })
      if (key === 'down') return stay({ ...s, row: Math.min(last, s.row + 1) })
      if (key === 'ok') return stay({ ...s, mode: 'off' }, { t: 'morePick', row: s.row })
      return stay(s)
    }
    case 'av': {
      const last = ctx.rowCount - 1
      if (key === 'back') return stay({ ...s, mode: 'controls' })
      if (key === 'up') return stay({ ...s, row: Math.max(0, s.row - 1) })
      if (key === 'down') return stay({ ...s, row: Math.min(Math.max(0, last), s.row + 1) })
      const onSync = ctx.avSyncRow !== null && s.row === ctx.avSyncRow
      if (key === 'ok') return stay(s, onSync ? { t: 'avSyncReset' } : { t: 'avPick', row: s.row })
      return onSync ? stay(s, { t: 'avSync', delta: key === 'left' ? -AV_SYNC_STEP_MS : AV_SYNC_STEP_MS }) : stay(s)
    }
  }
}

/**
 * Jämkar tillståndet mot det som ritas nu: en knapp som försvunnit (Go live
 * när man kom ikapp) lämnar fokus till Paus, raden kläms när listan krymper
 * och en flik som inte längre finns byts mot den första. Samma objekt tillbaka
 * när inget ändras, så att en effekt kan köra den varje rendering.
 */
export function navReconcile(s: NavState, ctx: NavCtx): NavState {
  const focus = ctx.controls.includes(s.focus) ? s.focus : 'pause'
  const tab = ctx.tabs.includes(s.tab) ? s.tab : ctx.tabs[0] ?? 'channels'
  const listOpen = s.mode === 'panel' || s.mode === 'guide' || s.mode === 'av' || s.mode === 'more'
  const floor = s.mode === 'av' || s.mode === 'more' ? 0 : -1
  const row = listOpen ? clamp(s.row, floor, Math.max(floor, ctx.rowCount - 1)) : s.row
  const category = clamp(s.category, 0, Math.max(0, ctx.guideCategories - 1))
  const panelCat = ctx.panelCats === undefined ? s.panelCat : clamp(s.panelCat, 0, Math.max(0, ctx.panelCats - 1))
  if (focus === s.focus && tab === s.tab && row === s.row && category === s.category && panelCat === s.panelCat) return s
  return { ...s, focus, tab, row, category, panelCat }
}
