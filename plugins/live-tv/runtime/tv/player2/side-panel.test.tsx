import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { channelKey } from '../../live-tv-data'
import type { LiveTvPlayerTvProps, PlayerSportProps } from '../tv-player-types'
import { HOUR, MIN, fxMatch, fxSource } from '../../sport/__sport-fixture'
import { PANEL_WINDOW, SidePanel, panelModel, playerSources, sourceButtonLabel, PANEL_DIMS } from './side-panel'
import { P2 } from './tokens'

afterEach(cleanup)

const now = Date.now()
const ch = (name: string) => ({ name, logo: null, group: 'Sport', url: `http://x/${name}`, tvgId: null })
const channels = [ch('SVT 1'), ch('SVT2'), ch('V Sport Premium FHD SE'), ch('Viaplay Sport')]
const nowFor = (c: { name: string }) => (c.name === 'SVT2'
  ? { now: { title: 'Fanny och Alexander', start: now - 30 * MIN, stop: now + 28 * MIN }, next: null, later: null }
  : { now: null, next: null, later: null })

function tv(over: Partial<LiveTvPlayerTvProps> = {}): LiveTvPlayerTvProps {
  return { channelNumber: 2, quality: null, favourite: false, bannerHideMs: 0, neighbours: channels, pinnedKeys: [], nowFor, nowMs: now, locale: 'en-GB', gateOpen: false, phone: false, fullscreenOnRotate: true, keepAwake: true, onToggleFavourite: vi.fn(), onOpenChannelDetails: vi.fn(), onOpenMultiview: vi.fn(), onOpenGuide: vi.fn(), onAddToMultiview: vi.fn(), onSwitchChannel: vi.fn(), ...over }
}
const here = fxSource('B')
const other = { ...fxSource('C'), sourceId: 'src-a' }
const onHere = fxMatch({ id: 'here', home: 'Coventry', away: 'Chelsea', start: now - 30 * MIN, stop: now + HOUR, sources: [here, other] })
const elsewhere = fxMatch({ id: 'else', home: 'Arsenal', away: 'Bayern', start: now - 20 * MIN, stop: now + HOUR, sources: [fxSource('C')] })
const soon = fxMatch({ id: 'soon', home: 'AIK', away: 'Hammarby', start: now + HOUR, sources: [fxSource('A')] })
function sport(over: Partial<PlayerSportProps> = {}): PlayerSportProps {
  return { matches: [onHere, elsewhere, soon], overrides: {}, view: 'matchday', onSwitchMatch: vi.fn(), onSwitchSource: vi.fn(), onOpenMultiview: vi.fn(), isKnownChannel: () => true, playlistName: (id) => (id === 'src-a' ? 'Xtream' : 'Other'), ...over }
}
const channelB = { name: 'B', logo: null, group: 'Sport', url: 'http://x/B', tvgId: null }

describe('panelens modell', () => {
  it('Channels: favoriter först, och raden för kanalen som spelas', () => {
    const m = panelModel({ tab: 'channels', channel: channels[2], tv: tv({ pinnedKeys: [channelKey(channels[3])] }), sources: [], nowMs: now, picked: new Set() })
    expect(m.rows.map((r) => (r.kind === 'channel' ? r.channel.name : ''))).toEqual(['Viaplay Sport', 'SVT 1', 'SVT2', 'V Sport Premium FHD SE'])
    expect(m.playingRow).toBe(3)
    expect(m.multiRows).toBe(0)
  })
  it('Matches: live först, sedan kommande; Watch N together när två är markerade', () => {
    const a = panelModel({ tab: 'matches', channel: channelB, tv: tv({ sport: sport() }), sources: [], nowMs: now, picked: new Set() })
    expect(a.rows.map((r) => (r.kind === 'match' ? r.match.id : r.kind))).toEqual(['here', 'else', 'soon'])
    expect(a.multiRows).toBe(3)
    const b = panelModel({ tab: 'matches', channel: channelB, tv: tv({ sport: sport() }), sources: [], nowMs: now, picked: new Set(['here', 'else']) })
    expect(b.rows[b.rows.length - 1]).toMatchObject({ kind: 'together', count: 2 })
    expect(b.count).toBe(4)
    expect(b.multiRows).toBe(3)
  })
  it('inga matcher: en tom rad', () => {
    const m = panelModel({ tab: 'matches', channel: channelB, tv: tv({ sport: sport({ matches: [] }) }), sources: [], nowMs: now, picked: new Set() })
    expect(m.rows).toEqual([{ kind: 'empty' }])
    expect(m.multiRows).toBe(0)
  })
})

describe('källorna', () => {
  it('matchens källor, den som spelas markerad, etiketten säger vilken av hur många', () => {
    const t = tv({ sport: sport(), quality: 'FHD' })
    const sources = playerSources(channelB, t, now)
    expect(sources).toHaveLength(2)
    expect(sources.map((s) => s.current)).toEqual([true, false])
    expect(sourceButtonLabel(sources, 'FHD')).toBe('FHD 1/2')
    expect(sourceButtonLabel(sources, null)).toBe('1/2')
    sources[1].pick()
    expect(t.sport!.onSwitchSource).toHaveBeenCalledWith(other)
  })
  it('en enda källa: ingen lista', () => {
    expect(playerSources(channels[0], tv(), now)).toEqual([])
  })
  it('samma kanal i en annan kvalitet i listan räknas som källa', () => {
    const list = [ch('V Sport Premium FHD'), ch('V Sport Premium HD'), ch('SVT 1')]
    const t = tv({ neighbours: list })
    const sources = playerSources(list[0], t, now)
    expect(sources.map((s) => s.label)).toEqual(['V Sport Premium FHD', 'V Sport Premium HD'])
    sources[1].pick()
    expect(t.onSwitchChannel).toHaveBeenCalledWith(list[1])
  })
})

describe('SidePanel', () => {
  const draw = (over: Partial<Parameters<typeof SidePanel>[0]> = {}) => {
    const t = over.tv ?? tv()
    const channel = over.channel ?? channels[2]
    const model = over.model ?? panelModel({ tab: over.tab ?? 'channels', channel, tv: t, sources: [], nowMs: now, picked: new Set() })
    return render(<SidePanel tab="channels" tabs={['channels', 'matches', 'sources']} row={1} col={0} channel={channel} tv={t} model={model} picked={new Set()} nowMs={now} {...over} />)
  }
  it('fokusraden har korallram och raden som spelas korallton, samtidigt', () => {
    draw()
    const rows = screen.getAllByTestId('p2-row')
    expect(rows[1].style.background).toBe(P2.focusCard)
    // Accentfärgerna är appens variabel och går inte att läsa ur stilen i testmiljön: fokus och spelas läses ur attributen.
    expect(rows[1]).toHaveAttribute('data-p2-focused', '1')
    expect(rows[2]).toHaveAttribute('aria-current', 'true')
    expect(rows[2]).not.toHaveAttribute('data-p2-focused')
    // Raden i fokus är utfälld; de andra inte.
    expect(rows[1].querySelector('[data-p2-expanded]')).not.toBeNull()
    expect(rows[0].querySelector('[data-p2-expanded]')).toBeNull()
    expect(rows[1]).toHaveTextContent('Fanny och Alexander')
    expect(rows[1]).toHaveTextContent('28 min')
  })
  it('kanal utan tablå visar bara namnet, städat', () => {
    draw()
    const row = screen.getAllByTestId('p2-row')[2]
    expect(row).toHaveTextContent('V Sport Premium')
    expect(row).not.toHaveTextContent('FHD')
    expect(screen.getByTestId('p2-panel')).not.toHaveTextContent('No programme information')
  })
  it('20 000 kanaler: högst ett fönster av rader ritas och nowFor anropas bara för dem', () => {
    const many = Array.from({ length: 20_000 }, (_, i) => ch(`Kanal ${i}`))
    const counting = vi.fn(() => ({ now: null, next: null, later: null }))
    const t = tv({ neighbours: many, nowFor: counting })
    const model = panelModel({ tab: 'channels', channel: many[9000], tv: t, sources: [], nowMs: now, picked: new Set() })
    counting.mockClear()
    render(<SidePanel tab="channels" tabs={['channels']} row={model.playingRow} col={0} channel={many[9000]} tv={t} model={model} picked={new Set()} nowMs={now} />)
    // Ett fönster av rader, aldrig hela listan: det som ryms på höjden plus en som klipps.
    expect(screen.getAllByTestId('p2-row').length).toBeLessThanOrEqual(PANEL_WINDOW + 4)
    expect(counting.mock.calls.length).toBeLessThanOrEqual(PANEL_WINDOW + 5)
  })
  it('flikraden: fliken i fokus har korallram när raden är −1, annars bara markerad som vald', () => {
    draw({ row: -1 })
    expect(document.querySelector('[data-p2-tab="channels"]')).toHaveAttribute('data-p2-focused', '1')
    cleanup()
    draw({ row: 0 })
    expect(document.querySelector('[data-p2-tab="channels"]')).not.toHaveAttribute('data-p2-focused')
    expect(document.querySelector('[data-p2-tab="channels"]')).toHaveAttribute('aria-selected', 'true')
  })
  it('Matches: städad titel med tankstreck, multiviewknapp, markerad match', () => {
    const t = tv({ sport: sport() })
    const model = panelModel({ tab: 'matches', channel: channelB, tv: t, sources: [], nowMs: now, picked: new Set(['here', 'else']) })
    render(<SidePanel tab="matches" tabs={['channels', 'matches']} row={0} col={1} channel={channelB} tv={t} model={model} picked={new Set(['here', 'else'])} nowMs={now} />)
    const rows = screen.getAllByTestId('p2-row')
    expect(rows[0]).toHaveTextContent('Coventry – Chelsea')
    expect(rows[0]).toHaveTextContent('LIVE')
    const multi = screen.getAllByTestId('p2-multi')
    expect(multi[0].style.background).toBe(P2.focusCard)
    expect(multi[0]).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByTestId('p2-panel')).toHaveTextContent('Watch 2 together')
  })
  it('inga livematcher säger det', () => {
    const t = tv({ sport: sport({ matches: [] }) })
    const model = panelModel({ tab: 'matches', channel: channelB, tv: t, sources: [], nowMs: now, picked: new Set() })
    render(<SidePanel tab="matches" tabs={['channels', 'matches']} row={0} col={0} channel={channelB} tv={t} model={model} picked={new Set()} nowMs={now} />)
    expect(screen.getByTestId('p2-panel')).toHaveTextContent('No live matches right now')
  })
  it('Sources: bock på den aktiva, ingen adress i texten', () => {
    const t = tv({ sport: sport() })
    const sources = playerSources(channelB, t, now)
    const model = panelModel({ tab: 'sources', channel: channelB, tv: t, sources, nowMs: now, picked: new Set() })
    render(<SidePanel tab="sources" tabs={['channels', 'matches', 'sources']} row={1} col={0} channel={channelB} tv={t} model={model} picked={new Set()} nowMs={now} />)
    const rows = screen.getAllByTestId('p2-row')
    expect(rows).toHaveLength(2)
    expect(rows[0].querySelector('[data-p2-check]')).not.toBeNull()
    // Samma rad som i Channels: logotypplatta först, så man känner igen sig (Jerry 2026-12-27).
    for (const row of rows) expect(row.querySelector('[data-p2-logo]')).not.toBeNull()
    expect(rows[1].querySelector('[data-p2-check]')).toBeNull()
    expect(screen.getByTestId('p2-panel').textContent).not.toContain('http')
  })
  it('Sources: kvaliteten står först och bara en gång, vald källa har bock', () => {
    const src = (label: string, quality: string | null, current: boolean) => ({ key: label, label, origin: null, quality, current, channel: ch(label), pick: vi.fn() })
    const sources = [src('SVT 1 FHD', 'FHD', true), src('SVT 1 HD', 'HD', false), src('SVT 1', null, false)]
    const t = tv()
    const model = panelModel({ tab: 'sources', channel: channels[0], tv: t, sources, nowMs: now, picked: new Set() })
    render(<SidePanel tab="sources" tabs={['channels', 'sources']} row={1} col={0} channel={channels[0]} tv={t} model={model} picked={new Set()} nowMs={now} />)
    const rows = screen.getAllByTestId('p2-row')
    expect(rows[0]).toHaveTextContent(/FHD SVT 1$/)
    expect(rows[1]).toHaveTextContent(/HD SVT 1$/)
    expect(rows[1].textContent).not.toMatch(/HD.*HD/)
    expect(rows[2]).toHaveTextContent(/^.*SVT 1$/)
    expect(rows[0].querySelector('[data-p2-check]')).not.toBeNull()
    expect(rows[1].querySelector('[data-p2-check]')).toBeNull()
  })
  it('listan fyller panelen neråt: fler rader när raden i fokus inte är utfälld, och en extra som klipps i nederkanten', () => {
    // Fokus på en kanal med program (utfälld) ger färre rader än fokus på en utan.
    const list = Array.from({ length: 40 }, (_, i) => ch(`Kanal ${i}`))
    const t = tv({ neighbours: list, nowFor: (c) => (c.name === 'Kanal 1' ? { now: { title: 'Film', description: 'En lång beskrivning.', start: now - 600_000, stop: now + 600_000 }, next: { title: 'Nyheter', start: now + 600_000, stop: now + 1_200_000 }, later: null } : { now: null, next: null, later: null }) })
    const model = panelModel({ tab: 'channels', channel: t.neighbours[5], tv: t, sources: [], nowMs: now, picked: new Set(), all: true })
    render(<SidePanel tab="channels" tabs={['channels']} row={1} col={0} channel={t.neighbours[5]} tv={t} model={model} picked={new Set()} nowMs={now} />)
    const expanded = screen.getAllByTestId('p2-row').length
    cleanup()
    render(<SidePanel tab="channels" tabs={['channels']} row={2} col={0} channel={t.neighbours[5]} tv={t} model={model} picked={new Set()} nowMs={now} />)
    const plain = screen.getAllByTestId('p2-row').length
    expect(plain).toBeGreaterThan(expanded)
    // Utan utfälld rad: 78 px höga rader fyller de 926 px som finns, plus en som sticker ner.
    expect(plain).toBe(11)
    expect(document.querySelector<HTMLElement>('[data-p2-list]')!.style.overflow).toBe('hidden')
  })
  it('kategorifiltret: pillen visar vald kategori och menyn ritas när den är öppen', () => {
    const t = tv()
    const model = panelModel({ tab: 'channels', channel: channels[2], tv: t, sources: [], nowMs: now, picked: new Set() })
    const filter = { items: ['All', 'Sport', 'News'], selected: 1, menuRow: -1 }
    render(<SidePanel tab="channels" tabs={['channels']} row={0} col={0} channel={channels[2]} tv={t} model={model} picked={new Set()} nowMs={now} filter={filter} />)
    expect(screen.getByTestId('p2-panel-filter')).toHaveTextContent('Sport')
    // Pillen står före flikarna: vänster från Channels leder dit.
    const filterEl = screen.getByTestId('p2-panel-filter')
    expect(filterEl.compareDocumentPosition(document.querySelector('[role="tablist"]')!) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.queryByTestId('p2-panel-filter-menu')).toBeNull()
    cleanup()
    render(<SidePanel tab="channels" tabs={['channels']} row={0} col={0} channel={channels[2]} tv={t} model={model} picked={new Set()} nowMs={now} filter={{ ...filter, menuRow: 2 }} />)
    const options = [...screen.getByTestId('p2-panel-filter-menu').querySelectorAll('[role="option"]')]
    expect(options.map((o) => o.textContent)).toEqual(['All', 'Sport', 'News'])
    expect(options[2]).toHaveAttribute('data-p2-focused', '1')
    expect(options[1]).toHaveAttribute('aria-selected', 'true')
  })
  it('en riktig TV ritar större kort och text än TV-läget på en dator', () => {
    const t = tv()
    const model = panelModel({ tab: 'channels', channel: channels[2], tv: t, sources: [], nowMs: now, picked: new Set() })
    render(<SidePanel box tab="channels" tabs={['channels']} row={1} col={0} channel={channels[2]} tv={t} model={model} picked={new Set()} nowMs={now} />)
    expect(screen.getByTestId('p2-panel').style.width).toBe('980px')
    expect(screen.getAllByTestId('p2-row')[0].style.minHeight).toBe('96px')
    cleanup()
    render(<SidePanel tab="channels" tabs={['channels']} row={1} col={0} channel={channels[2]} tv={t} model={model} picked={new Set()} nowMs={now} />)
    expect(screen.getByTestId('p2-panel').style.width).toBe('860px')
    expect(screen.getAllByTestId('p2-row')[0].style.minHeight).toBe('78px')
  })
  it('TV når hela kanallistan: `all` ger alla kanaler i listans ordning, utan den 25 kanaler åt varje håll', () => {
    const many = Array.from({ length: 500 }, (_, i) => ch(`Kanal ${i}`))
    const t = tv({ neighbours: many })
    expect(panelModel({ tab: 'channels', channel: many[250], tv: t, sources: [], nowMs: now, picked: new Set() }).count).toBeLessThan(60)
    const all = panelModel({ tab: 'channels', channel: many[250], tv: t, sources: [], nowMs: now, picked: new Set(), all: true })
    expect(all.count).toBe(500)
    expect(all.playingRow).toBe(250)
    expect(all.rows[0]).toMatchObject({ kind: 'channel', channel: many[0] })
  })
})