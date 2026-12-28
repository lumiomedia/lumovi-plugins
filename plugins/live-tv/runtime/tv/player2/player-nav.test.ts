import { describe, expect, it } from 'vitest'
import { NAV_INITIAL, navReconcile, navReduce, type NavCtx, type NavState } from './player-nav'

const ctx: NavCtx = {
  controls: ['pause', 'channels', 'matches', 'guide', 'av', 'source', 'record', 'picture', 'sleep'],
  tabs: ['channels', 'matches', 'sources'],
  rowCount: 8, playingRow: 2, multiRows: 7, behind: false, seekable: true, guideCategories: 3, guidePlayingRow: 4, guideProgs: [{ start: 0, stop: 1000 }, { start: 1000, stop: 2000 }, { start: 2000, stop: 3000 }], nowMs: 1500, avSyncRow: 4,
}
const at = (over: Partial<NavState>): NavState => ({ ...NAV_INITIAL, ...over })

describe('spelarens fjärrnavigering', () => {
  it('CH upp/ned zappar från alla lägen och stänger en öppen panel', () => {
    expect(navReduce(at({ mode: 'panel' }), 'chDown', ctx)).toMatchObject({ state: { mode: 'zap' }, effects: [{ t: 'zap', dir: -1 }] })
    expect(navReduce(at({ mode: 'guide' }), 'chUp', ctx)).toMatchObject({ state: { mode: 'zap' }, effects: [{ t: 'zap', dir: 1 }] })
    expect(navReduce(at({ mode: 'controls' }), 'chDown', ctx).state.mode).toBe('zap')
  })
  it('off: upp/ned zappar, OK visar kontrollerna med Paus i fokus, Back stänger spelaren', () => {
    expect(navReduce(NAV_INITIAL, 'up', ctx)).toMatchObject({ state: { mode: 'zap' }, effects: [{ t: 'zap', dir: -1 }] })
    expect(navReduce(NAV_INITIAL, 'down', ctx)).toMatchObject({ state: { mode: 'zap' }, effects: [{ t: 'zap', dir: 1 }] })
    expect(navReduce(at({ focus: 'sleep' }), 'ok', ctx).state).toMatchObject({ mode: 'controls', focus: 'pause' })
    expect(navReduce(NAV_INITIAL, 'back', ctx).effects).toEqual([{ t: 'close' }])
  })
  it('off: vänster/höger hoppar 30 s och öppnar tidslinjen', () => {
    expect(navReduce(NAV_INITIAL, 'left', ctx)).toMatchObject({ state: { mode: 'timeline' }, effects: [{ t: 'seek', delta: -30 }] })
    expect(navReduce(NAV_INITIAL, 'right', ctx)).toMatchObject({ state: { mode: 'timeline' }, effects: [{ t: 'seek', delta: 30 }] })
  })
  it('utan cache: pilhopp i off ger noSeek och byter inte läge', () => {
    expect(navReduce(NAV_INITIAL, 'left', { ...ctx, seekable: false })).toEqual({ state: NAV_INITIAL, effects: [{ t: 'noSeek' }] })
    expect(navReduce(at({ mode: 'zap' }), 'right', { ...ctx, seekable: false })).toMatchObject({ state: { mode: 'zap' }, effects: [{ t: 'noSeek' }] })
  })
  it('zap: upp/ned stegar, OK byter direkt, Back avbryter', () => {
    expect(navReduce(at({ mode: 'zap' }), 'down', ctx)).toMatchObject({ state: { mode: 'zap' }, effects: [{ t: 'zap', dir: 1 }] })
    expect(navReduce(at({ mode: 'zap' }), 'ok', ctx)).toMatchObject({ state: { mode: 'off' }, effects: [{ t: 'zapCommit' }] })
    expect(navReduce(at({ mode: 'zap' }), 'back', ctx)).toMatchObject({ state: { mode: 'off' }, effects: [{ t: 'zapCancel' }] })
  })
  it('controls: vänster/höger flyttar utan att gå runt', () => {
    expect(navReduce(at({ mode: 'controls', focus: 'pause' }), 'left', ctx).state.focus).toBe('pause')
    expect(navReduce(at({ mode: 'controls', focus: 'pause' }), 'right', ctx).state.focus).toBe('channels')
    expect(navReduce(at({ mode: 'controls', focus: 'sleep' }), 'right', ctx).state.focus).toBe('sleep')
  })
  it('controls: upp = tidslinjen, ned = kanallistan på spelande rad, Back gömmer', () => {
    expect(navReduce(at({ mode: 'controls' }), 'up', ctx).state.mode).toBe('timeline')
    expect(navReduce(at({ mode: 'controls' }), 'down', ctx).state).toMatchObject({ mode: 'panel', tab: 'channels', row: 2, col: 0 })
    expect(navReduce(at({ mode: 'controls' }), 'back', ctx)).toMatchObject({ state: { mode: 'off' }, effects: [] })
  })
  it('controls: OK kör knappen; listknapparna öppnar sitt läge', () => {
    expect(navReduce(at({ mode: 'controls', focus: 'record' }), 'ok', ctx)).toMatchObject({ state: { mode: 'controls' }, effects: [{ t: 'act', id: 'record' }] })
    expect(navReduce(at({ mode: 'controls', focus: 'channels' }), 'ok', ctx).state).toMatchObject({ mode: 'panel', tab: 'channels', row: 2 })
    expect(navReduce(at({ mode: 'controls', focus: 'matches' }), 'ok', ctx).state).toMatchObject({ mode: 'panel', tab: 'matches', row: 0 })
    expect(navReduce(at({ mode: 'controls', focus: 'source' }), 'ok', ctx).state).toMatchObject({ mode: 'panel', tab: 'sources', row: 0 })
    expect(navReduce(at({ mode: 'controls', focus: 'guide' }), 'ok', ctx).state).toMatchObject({ mode: 'guide', row: 4, focusTime: 1500, category: 0 })
    expect(navReduce(at({ mode: 'controls', focus: 'av' }), 'ok', ctx).state).toMatchObject({ mode: 'av', row: 0 })
  })
  it('timeline: vänster/höger hoppar, ned går till Paus eller Go live, OK spelar härifrån', () => {
    expect(navReduce(at({ mode: 'timeline' }), 'left', ctx).effects).toEqual([{ t: 'seek', delta: -30 }])
    expect(navReduce(at({ mode: 'timeline' }), 'down', ctx).state).toMatchObject({ mode: 'controls', focus: 'pause' })
    const behind: NavCtx = { ...ctx, behind: true, controls: ['pause', 'live', 'channels'] }
    expect(navReduce(at({ mode: 'timeline' }), 'down', behind).state).toMatchObject({ mode: 'controls', focus: 'live' })
    expect(navReduce(at({ mode: 'timeline' }), 'ok', ctx)).toMatchObject({ state: { mode: 'off' }, effects: [{ t: 'playHere' }] })
    expect(navReduce(at({ mode: 'timeline' }), 'back', ctx).state.mode).toBe('off')
    expect(navReduce(at({ mode: 'timeline' }), 'up', ctx).state.mode).toBe('timeline')
  })
  it('panel: upp förbi första raden når flikarna, där vänster/höger byter flik', () => {
    const top = navReduce(at({ mode: 'panel', row: 0 }), 'up', ctx).state
    expect(top.row).toBe(-1)
    expect(navReduce(top, 'right', ctx).state).toMatchObject({ tab: 'matches', row: -1 })
    expect(navReduce(at({ mode: 'panel', row: -1, tab: 'sources' }), 'right', ctx).state.tab).toBe('sources')
    expect(navReduce(at({ mode: 'panel', row: -1 }), 'ok', ctx).state.row).toBe(0)
    expect(navReduce(at({ mode: 'panel', row: 7 }), 'down', ctx).state.row).toBe(7)
  })
  it('panel: OK byter och gömmer; Back går till kontrollerna', () => {
    expect(navReduce(at({ mode: 'panel', row: 3 }), 'ok', ctx)).toMatchObject({ state: { mode: 'off' }, effects: [{ t: 'pickRow', tab: 'channels', row: 3 }] })
    expect(navReduce(at({ mode: 'panel', row: 3 }), 'back', ctx).state.mode).toBe('controls')
  })
  it('matches: höger når multiviewknappen, OK där markerar utan att stänga', () => {
    const right = navReduce(at({ mode: 'panel', tab: 'matches', row: 1 }), 'right', ctx).state
    expect(right.col).toBe(1)
    expect(navReduce(right, 'ok', ctx)).toMatchObject({ state: { mode: 'panel' }, effects: [{ t: 'markRow', row: 1 }] })
    expect(navReduce(right, 'left', ctx).state.col).toBe(0)
    expect(navReduce(right, 'down', ctx).state).toMatchObject({ row: 2, col: 0 })
    // Sista raden (Watch N together) har ingen multiviewknapp.
    expect(navReduce(at({ mode: 'panel', tab: 'matches', row: 7 }), 'right', ctx).state.col).toBe(0)
  })
  it('guide: upp/ned byter kanal och behåller tiden, vänster/höger byter program, OK kör rutan', () => {
    expect(navReduce(at({ mode: 'guide', row: 2, focusTime: 1500 }), 'down', ctx).state).toMatchObject({ row: 3, focusTime: 1500 })
    expect(navReduce(at({ mode: 'guide', row: 2, focusTime: 1500 }), 'up', ctx).state).toMatchObject({ row: 1, focusTime: 1500 })
    expect(navReduce(at({ mode: 'guide', row: 7, focusTime: 1500 }), 'down', ctx).state.row).toBe(7)
    // Höger: nästa program. Vänster tillbaka till det som sänds nu ger tiden nu.
    expect(navReduce(at({ mode: 'guide', row: 2, focusTime: 1500 }), 'right', ctx).state).toMatchObject({ row: 2, focusTime: 2000 })
    expect(navReduce(at({ mode: 'guide', row: 2, focusTime: 2000 }), 'left', ctx).state.focusTime).toBe(1500)
    expect(navReduce(at({ mode: 'guide', row: 2, focusTime: 2000 }), 'right', ctx).state.focusTime).toBe(2000)
    expect(navReduce(at({ mode: 'guide', row: 2 }), 'ok', ctx)).toMatchObject({ state: { mode: 'guide' }, effects: [{ t: 'guideOk', row: 2 }] })
  })
  it('guide: upp från första raden går till kategorierna; där byter vänster/höger kategori och ner eller OK går till första kanalen', () => {
    expect(navReduce(at({ mode: 'guide', row: 0 }), 'up', ctx).state.row).toBe(-1)
    expect(navReduce(at({ mode: 'guide', row: -1, category: 0 }), 'right', ctx).state).toMatchObject({ category: 1, row: -1 })
    expect(navReduce(at({ mode: 'guide', row: -1, category: 0 }), 'left', ctx).state.category).toBe(0)
    expect(navReduce(at({ mode: 'guide', row: -1, category: 2 }), 'right', ctx).state.category).toBe(2)
    expect(navReduce(at({ mode: 'guide', row: -1 }), 'down', ctx).state).toMatchObject({ row: 0, focusTime: 1500 })
    expect(navReduce(at({ mode: 'guide', row: -1 }), 'ok', ctx).state.row).toBe(0)
    expect(navReduce(at({ mode: 'guide' }), 'back', ctx).state.mode).toBe('controls')
  })
  it('av: synkraden tar vänster/höger ±50 ms och OK nollställer', () => {
    expect(navReduce(at({ mode: 'av', row: 4 }), 'left', ctx).effects).toEqual([{ t: 'avSync', delta: -50 }])
    expect(navReduce(at({ mode: 'av', row: 4 }), 'right', ctx).effects).toEqual([{ t: 'avSync', delta: 50 }])
    expect(navReduce(at({ mode: 'av', row: 4 }), 'ok', ctx).effects).toEqual([{ t: 'avSyncReset' }])
    expect(navReduce(at({ mode: 'av', row: 1 }), 'ok', ctx).effects).toEqual([{ t: 'avPick', row: 1 }])
    expect(navReduce(at({ mode: 'av', row: 0 }), 'up', ctx).state.row).toBe(0)
    expect(navReduce(at({ mode: 'av', row: 1 }), 'left', ctx).effects).toEqual([])
    expect(navReduce(at({ mode: 'av' }), 'back', ctx).state.mode).toBe('controls')
  })
  it('Go live läggs in: fokus står kvar på samma knapp', () => {
    expect(navReconcile(at({ mode: 'controls', focus: 'guide' }), { ...ctx, controls: ['pause', 'live', 'channels', 'matches', 'guide'] }).focus).toBe('guide')
  })
  it('Go live försvinner medan den har fokus: fokus går till Paus', () => {
    expect(navReconcile(at({ mode: 'controls', focus: 'live' }), ctx).focus).toBe('pause')
  })
  it('raden kläms när listan krymper, och en försvunnen flik byts mot den första', () => {
    expect(navReconcile(at({ mode: 'panel', row: 9 }), { ...ctx, rowCount: 3 }).row).toBe(2)
    expect(navReconcile(at({ mode: 'panel', tab: 'sources' }), { ...ctx, tabs: ['channels', 'matches'] }).tab).toBe('channels')
    const same = at({ mode: 'panel', row: 1 })
    expect(navReconcile(same, ctx)).toBe(same)
  })
})

describe('sidbyte från raderna (Jerry 2026-12-27: annars måste man rulla hela vägen upp till flikarna)', () => {
  it('Channels: höger på en rad går till Matches, vänster stannar', () => {
    expect(navReduce(at({ mode: 'panel', tab: 'channels', row: 5 }), 'right', ctx).state).toMatchObject({ mode: 'panel', tab: 'matches', row: 0, col: 0 })
    expect(navReduce(at({ mode: 'panel', tab: 'channels', row: 5 }), 'left', ctx).state).toMatchObject({ tab: 'channels', row: 5 })
  })
  it('Matches: höger når först multiviewknappen, sedan Sources; vänster går tillbaka samma väg till Channels på raden som spelas', () => {
    const onButton = navReduce(at({ mode: 'panel', tab: 'matches', row: 1 }), 'right', ctx).state
    expect(onButton).toMatchObject({ tab: 'matches', row: 1, col: 1 })
    expect(navReduce(onButton, 'right', ctx).state).toMatchObject({ tab: 'sources', row: 0, col: 0 })
    expect(navReduce(onButton, 'left', ctx).state).toMatchObject({ tab: 'matches', row: 1, col: 0 })
    expect(navReduce(at({ mode: 'panel', tab: 'matches', row: 1, col: 0 }), 'left', ctx).state).toMatchObject({ tab: 'channels', row: 2, col: 0 })
  })
  it('Sources: vänster går till Matches, höger stannar', () => {
    expect(navReduce(at({ mode: 'panel', tab: 'sources', row: 1 }), 'left', ctx).state).toMatchObject({ tab: 'matches', row: 0 })
    expect(navReduce(at({ mode: 'panel', tab: 'sources', row: 1 }), 'right', ctx).state).toMatchObject({ tab: 'sources', row: 1 })
  })
})

describe('Mer-panelen', () => {
  it('OK på Mer öppnar listan; upp/ned väljer, OK kör och gömmer, Back går till kontrollerna', () => {
    const opened = navReduce(at({ mode: 'controls', focus: 'more' }), 'ok', { ...ctx, controls: [...ctx.controls, 'more'] })
    expect(opened).toMatchObject({ state: { mode: 'more', row: 0 }, effects: [] })
    const list = { ...ctx, rowCount: 4 }
    expect(navReduce(at({ mode: 'more', row: 0 }), 'up', list).state.row).toBe(0)
    expect(navReduce(at({ mode: 'more', row: 3 }), 'down', list).state.row).toBe(3)
    expect(navReduce(at({ mode: 'more', row: 1 }), 'down', list).state.row).toBe(2)
    expect(navReduce(at({ mode: 'more', row: 2 }), 'ok', list)).toMatchObject({ state: { mode: 'off' }, effects: [{ t: 'morePick', row: 2 }] })
    expect(navReduce(at({ mode: 'more', row: 2 }), 'back', list).state.mode).toBe('controls')
    expect(navReduce(at({ mode: 'more', row: 2 }), 'left', list).state).toMatchObject({ mode: 'more', row: 2 })
  })
  it('guide med dropdown: OK på knappen öppnar menyn, upp/ner väljer, OK byter kategori, Back stänger bara menyn', () => {
    const drop = { ...ctx, guideDropdown: true }
    const closed = at({ mode: 'guide', row: -1, category: 1 })
    // Vänster/höger byter inte kategori direkt när det är en dropdown.
    expect(navReduce(closed, 'right', drop).state.category).toBe(1)
    const open = navReduce(closed, 'ok', drop).state
    expect(open.catMenu).toBe(1)
    expect(navReduce(open, 'down', drop).state.catMenu).toBe(2)
    expect(navReduce({ ...open, catMenu: 2 }, 'down', drop).state.catMenu).toBe(2)
    expect(navReduce({ ...open, catMenu: 2 }, 'ok', drop).state).toMatchObject({ category: 2, catMenu: -1, row: -1 })
    expect(navReduce(open, 'back', drop).state).toMatchObject({ mode: 'guide', catMenu: -1 })
    expect(navReduce(closed, 'back', drop).state.mode).toBe('controls')
    expect(navReduce(closed, 'down', drop).state.row).toBe(0)
  })
  it('guide: vänster vid rutnätets kant går till kategorierna, och ner går tillbaka till samma kanal', () => {
    // Fokus på det första programmet (0–1000): inget till vänster om det.
    const edge = navReduce(at({ mode: 'guide', row: 5, focusTime: 500 }), 'left', ctx).state
    expect(edge).toMatchObject({ row: -1, backRow: 5, focusTime: 500 })
    expect(navReduce(edge, 'down', ctx).state).toMatchObject({ row: 5, focusTime: 500, backRow: -1 })
    // Byter man kategori finns raden inte kvar: då börjar man överst.
    const other = navReduce(edge, 'right', ctx).state
    expect(navReduce(other, 'down', ctx).state).toMatchObject({ row: 0, backRow: -1 })
    // Föregående program finns men ligger före fönstret: också kanten.
    const M = 60_000
    const now = 100 * 30 * M + 5 * M
    const far = { ...ctx, nowMs: now, guideProgs: [{ start: now - 200 * M, stop: now - 60 * M }, { start: now - 60 * M, stop: now + 30 * M }] }
    expect(navReduce(at({ mode: 'guide', row: 3, focusTime: now }), 'left', far).state.row).toBe(-1)
    // Kanal utan tablå: vänster går också dit.
    expect(navReduce(at({ mode: 'guide', row: 3, focusTime: now }), 'left', { ...far, guideProgs: [] }).state.row).toBe(-1)
  })
  it('kanalpanelen: vänster öppnar kategorimenyn, OK filtrerar och börjar överst, Back stänger bara menyn', () => {
    const c = { ...ctx, tabs: ['channels', 'matches'] as const, panelCats: 4 }
    const open = navReduce(at({ mode: 'panel', tab: 'channels', row: 5, panelCat: 1 }), 'left', c).state
    expect(open).toMatchObject({ mode: 'panel', panelMenu: 1, row: 5 })
    expect(navReduce(open, 'down', c).state.panelMenu).toBe(2)
    expect(navReduce({ ...open, panelMenu: 3 }, 'down', c).state.panelMenu).toBe(3)
    expect(navReduce({ ...open, panelMenu: 3 }, 'ok', c).state).toMatchObject({ panelCat: 3, panelMenu: -1, row: 0 })
    expect(navReduce(open, 'back', c).state).toMatchObject({ mode: 'panel', panelMenu: -1, panelCat: 1 })
    // Höger byter flik som förut; utan kategorier att välja gör vänster inget.
    expect(navReduce(at({ mode: 'panel', tab: 'channels', row: 5 }), 'right', c).state.tab).toBe('matches')
    expect(navReduce(at({ mode: 'panel', tab: 'channels', row: 5 }), 'left', { ...c, panelCats: 1 }).state.panelMenu).toBe(-1)
    // I matchfliken går vänster tillbaka till kanalerna, inte till menyn.
    expect(navReduce(at({ mode: 'panel', tab: 'matches', row: 9 }), 'left', c).state).toMatchObject({ tab: 'channels', panelMenu: -1 })
  })
})